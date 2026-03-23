const express = require('express');
const fs = require('fs/promises');
const jwt = require('jsonwebtoken');
const config = require('../../config');
const { get, all, transaction, run } = require('../models/db');
const { classifyFeishuHomeworkFlow } = require('../services/feishuHomeworkFlow');
const {
  buildReplyEnvelope,
  buildClarificationResolvedReply,
  buildClarificationQuestionRecordText,
  buildEventFallbackReply
} = require('../services/feishuHomeworkReply');
const {
  buildClarificationQuestion,
  resolveClarificationReply
} = require('../services/feishuHomeworkIntent');

const router = express.Router();
const LATENCY_LOG_PATH = '/home/luolb/.openclaw/logs/xiaoxiong-homework-latency.jsonl';

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function logFeishuEvent(label, payload) {
  console.error(`[xiaoxiong-feishu-event] ${label}`, safeJson(payload));
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    source: 'backend',
    label,
    ...payload
  });
  void fs.appendFile(LATENCY_LOG_PATH, `${line}\n`).catch(() => {});
}

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

async function getStudent(studentId) {
  if (!studentId) return null;
  return get("SELECT id, username, nickname FROM users WHERE id = ? AND role = 'student'", [studentId]);
}

async function getTodayPlans(studentId, date) {
  if (!studentId) return [];
  return all(
    `SELECT id, user_id, date, subject, title, content, assignment_type, status
     FROM daily_assignment_plans
     WHERE user_id = ? AND date = ?
     ORDER BY subject, id`,
    [studentId, date]
  );
}

async function getClarificationSession(sessionId) {
  const id = parsePositiveInt(sessionId);
  if (!id) return null;
  return get('SELECT * FROM message_homework_sessions WHERE id = ?', [id]);
}

async function getLatestPendingClarificationSession(chatId, studentId) {
  if (!chatId || !studentId) return null;
  return get(
    `SELECT * FROM message_homework_sessions
     WHERE chat_id = ? AND student_id = ? AND status = 'pending'
     ORDER BY updated_at DESC, id DESC
     LIMIT 1`,
    [chatId, studentId]
  );
}

function buildInternalAuthToken() {
  return jwt.sign(
    { id: 0, username: 'feishu-homework-system', role: 'admin' },
    config.jwtSecret,
    { expiresIn: '10m' }
  );
}

function mergeRecentMessages(recentMessages = [], text = '') {
  const messages = Array.isArray(recentMessages) ? [...recentMessages] : [];
  const trimmed = String(text || '').trim();
  if (trimmed) messages.push(trimmed);
  return messages;
}

function buildActionNote(source, text = '') {
  const trimmed = String(text || '').trim();
  return trimmed ? `${source}; text=${trimmed}` : source;
}

async function callInternalApi(path, body) {
  const startedAt = Date.now();
  const baseUrl = `http://127.0.0.1:${config.port}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buildInternalAuthToken()}`
      },
      body: JSON.stringify(body || {}),
      signal: controller.signal
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.success === false) {
      const error = new Error(payload.error || `internal api failed: ${response.status}`);
      error.status = response.status;
      error.payload = payload;
      error.internalPath = path;
      throw error;
    }

    logFeishuEvent('internal_api_completed', {
      path,
      elapsed_ms: Date.now() - startedAt,
      success: true
    });

    return payload.data;
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error(`internal api timeout: ${path}`);
      timeoutError.status = 504;
      timeoutError.payload = null;
      timeoutError.internalPath = path;
      throw timeoutError;
    }
    if (error && !error.internalPath) {
      error.internalPath = path;
    }
    logFeishuEvent('internal_api_failed', {
      path,
      elapsed_ms: Date.now() - startedAt,
      status: error?.status || 500,
      error: error?.message || String(error)
    });
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function parseUpstreamTriage(recentMessages = [], todayPlans = []) {
  const lines = Array.isArray(recentMessages) ? recentMessages.map(item => String(item || '')) : [];
  const joined = lines.join('\n');
  if (!joined.includes('AI预判:')) return null;

  const flowTypeMatch = joined.match(/AI预判\s*:\s*(today_assignment|completed_homework|unclear)/i);
  const subjectMatch = joined.match(/学科\s*[:：]\s*([^;；\n]+)/i);
  const infoMatch = joined.match(/关键信息\s*[:：]\s*([^\n]+)/i);
  const lowered = joined.toLowerCase();
  let matched_plan_ids = [];

  for (const plan of todayPlans) {
    const haystack = `${plan.subject || ''} ${plan.title || ''} ${plan.content || ''}`.toLowerCase();
    if (!haystack) continue;
    if ((plan.title && lowered.includes(String(plan.title).toLowerCase())) || (plan.subject && lowered.includes(String(plan.subject).toLowerCase()))) {
      matched_plan_ids.push(plan.id);
    }
  }

  const flow_type = (flowTypeMatch?.[1] || 'unclear').toLowerCase();
  const isCompleted = flow_type === 'completed_homework';
  const canDirectGrade = isCompleted && matched_plan_ids.length === 1;

  return {
    mode: 'openclaw_upstream',
    result: {
      flow_type,
      confidence: 0.91,
      reason: infoMatch?.[1]?.trim() || '采用 OpenClaw 上游图像预判结果',
      needs_clarification: flow_type === 'unclear' || (isCompleted && matched_plan_ids.length !== 1),
      clarification_question: flow_type === 'unclear'
        ? buildClarificationQuestion()
        : (isCompleted && matched_plan_ids.length !== 1 ? '这是哪一项作业？直接说科目也行。' : ''),
      matched_plan_ids,
      extracted_keywords: [subjectMatch?.[1]?.trim(), infoMatch?.[1]?.trim()].filter(Boolean),
      suggested_action: flow_type === 'today_assignment' ? 'analyze_assignment_book' : (canDirectGrade ? 'submit_and_grade' : 'ask_student')
    }
  };
}

function buildAnalyzeThenConfirmPayload(studentId, imageUrls, note, date) {
  return {
    endpoint: '/api/homework-ai/assignment-book/analyze',
    method: 'POST',
    body: {
      user_id: studentId,
      image_urls: imageUrls,
      note,
      date
    },
    confirm: {
      endpoint: '/api/homework-ai/assignment-book/confirm',
      method: 'POST',
      body: { date }
    }
  };
}

function normalizeResultWithTodayPlans(rawResult, todayPlans = []) {
  const result = rawResult ? { ...rawResult } : {};
  const matchedPlanIds = Array.isArray(result.matched_plan_ids) ? [...result.matched_plan_ids] : [];
  const singlePlanId = todayPlans.length === 1 ? todayPlans[0].id : null;

  if (singlePlanId && !matchedPlanIds.length && result.flow_type === 'completed_homework') {
    matchedPlanIds.push(singlePlanId);
  }

  if (singlePlanId && matchedPlanIds.length === 1 && result.flow_type === 'completed_homework') {
    result.flow_type = 'completed_homework';
    result.needs_clarification = false;
    result.clarification_question = '';
    result.suggested_action = 'submit_and_grade';
    result.reason = result.reason
      ? `${result.reason}；当天仅 1 项已登记作业，自动归属该作业`
      : '当天仅 1 项已登记作业，自动归属该作业';
  }

  result.matched_plan_ids = matchedPlanIds;
  return result;
}

function normalizeSubjects(subjects = []) {
  return (Array.isArray(subjects) ? subjects : [])
    .map(group => ({
      subject: group?.subject || 'general',
      items: (Array.isArray(group?.items) ? group.items : [])
        .map(item => ({
          title: String(item?.title || '').trim(),
          content: String(item?.content || '').trim(),
          assignment_type: item?.assignment_type || 'written'
        }))
        .filter(item => item.title || item.content)
    }))
    .filter(group => group.items.length > 0);
}

async function materializeDailyPlans({ submissionId, userId, date, subjects = [] }) {
  const normalizedSubjects = normalizeSubjects(subjects);
  if (!submissionId || !userId || !normalizedSubjects.length) {
    return null;
  }

  return transaction(async ({ get, run }) => {
    const submission = await get('SELECT * FROM homework_submissions WHERE id = ? AND user_id = ?', [submissionId, userId]);
    if (!submission) {
      const error = new Error('识别记录不存在');
      error.status = 404;
      throw error;
    }

    await run('DELETE FROM daily_assignment_plans WHERE user_id = ? AND date = ?', [userId, date]);

    const createdPlans = [];
    for (const subjectGroup of normalizedSubjects) {
      for (const item of subjectGroup.items) {
        const insert = await run(
          `INSERT INTO daily_assignment_plans (user_id, date, source_submission_id, subject, title, content, assignment_type, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed')`,
          [userId, date, submissionId, subjectGroup.subject, item.title || '未命名作业', item.content || '', item.assignment_type || 'written']
        );
        createdPlans.push({
          id: insert.lastID,
          subject: subjectGroup.subject,
          title: item.title || '未命名作业',
          content: item.content || '',
          assignment_type: item.assignment_type || 'written',
          status: 'confirmed'
        });
      }
    }

    const existingParsed = submission.parsed_result ? JSON.parse(submission.parsed_result) : {};
    await run(
      'UPDATE homework_submissions SET parsed_result = ?, feedback = ? WHERE id = ?',
      [
        JSON.stringify({ ...existingParsed, date, subjects: normalizedSubjects }),
        '系统已确认今日作业清单',
        submissionId
      ]
    );

    return {
      count: createdPlans.length,
      plans: createdPlans,
      message: '今日作业清单已确认'
    };
  });
}

async function closePendingSessions(chatId, studentId, excludeSessionId = null) {
  if (!chatId || !studentId) return;
  if (excludeSessionId) {
    await run(
      `UPDATE message_homework_sessions
       SET status = 'closed', updated_at = CURRENT_TIMESTAMP
       WHERE chat_id = ? AND student_id = ? AND status = 'pending' AND id <> ?`,
      [chatId, studentId, excludeSessionId]
    );
    return;
  }

  await run(
    `UPDATE message_homework_sessions
     SET status = 'closed', updated_at = CURRENT_TIMESTAMP
     WHERE chat_id = ? AND student_id = ? AND status = 'pending'`,
    [chatId, studentId]
  );
}

async function createClarificationSession({
  chatId = '',
  studentId,
  questionType,
  questionText,
  context = {}
}) {
  if (!studentId) return null;

  await closePendingSessions(chatId, studentId);
  const insert = await run(
    `INSERT INTO message_homework_sessions (chat_id, student_id, status, question_type, question_text, context_json, updated_at)
     VALUES (?, ?, 'pending', ?, ?, ?, CURRENT_TIMESTAMP)`,
    [chatId || '', studentId, questionType, questionText, JSON.stringify(context || {})]
  );
  return insert.lastID;
}

async function executeActionPayload(nextStep, actionPayload = {}) {
  try {
    if (!nextStep || !actionPayload || typeof actionPayload !== 'object') {
      return null;
    }

    if ((nextStep === 'analyze_assignment_book' || nextStep === 'analyze_then_confirm') && actionPayload.endpoint) {
      if (!Array.isArray(actionPayload.body?.image_urls) || actionPayload.body.image_urls.length === 0) {
        return {
          executed: false,
          next_step: nextStep,
          skipped_reason: 'missing_image_urls'
        };
      }

      let data;
      try {
        data = await callInternalApi(actionPayload.endpoint, actionPayload.body || {});
      } catch (error) {
        error.failedStage = 'analyze';
        throw error;
      }
      let confirmData = null;

      if (nextStep === 'analyze_then_confirm') {
        const subjects = Array.isArray(data?.analysis_result?.subjects) ? data.analysis_result.subjects : [];
        if (data?.submission_id && subjects.length) {
          const confirmedDate =
            actionPayload.confirm?.body?.date ||
            actionPayload.body?.date ||
            data?.analysis_result?.date;
          try {
            confirmData = await materializeDailyPlans({
              submissionId: data.submission_id,
              userId: actionPayload.body?.user_id,
              date: confirmedDate,
              subjects
            });
          } catch (error) {
            error.failedStage = 'confirm';
            throw error;
          }
        }
      }

      return {
        executed: true,
        next_step: nextStep,
        action: nextStep === 'analyze_then_confirm' ? 'assignment_book_analyze_then_confirm' : 'assignment_book_analyze',
        submission_id: data?.submission_id || null,
        result: {
          analyze: data,
          confirm: confirmData
        }
      };
    }

    if (nextStep === 'submit_and_grade' && actionPayload.submit?.endpoint) {
      if (!Array.isArray(actionPayload.submit.body?.image_urls) || actionPayload.submit.body.image_urls.length === 0) {
        return {
          executed: false,
          next_step: nextStep,
          skipped_reason: 'missing_image_urls'
        };
      }

      let submitData;
      try {
        submitData = await callInternalApi(actionPayload.submit.endpoint, actionPayload.submit.body || {});
      } catch (error) {
        error.failedStage = 'submit';
        throw error;
      }
      let gradeData = null;
      const submissionId = submitData?.submission_id || null;

      if (submissionId && actionPayload.grade_hint?.endpoint) {
        const gradeEndpoint = actionPayload.grade_hint.endpoint.replace(':submissionId', String(submissionId));
        try {
          gradeData = await callInternalApi(gradeEndpoint, actionPayload.grade_hint.body || {});
        } catch (error) {
          error.failedStage = 'grade';
          throw error;
        }
      }

      return {
        executed: true,
        next_step: nextStep,
        action: gradeData ? 'submit_and_grade' : 'submit_homework',
        submission_id: submissionId,
        result: {
          submit: submitData,
          grade: gradeData
        }
      };
    }

    return null;
  } catch (error) {
    return {
      executed: false,
      next_step: nextStep,
      error: error.message,
      failed_stage: error.failedStage || 'unknown',
      internal_api_path: error.internalPath || null,
      status: error.status || 500,
      payload: error.payload || null
    };
  }
}

router.post('/classify', async (req, res) => {
  const { student_id, image_urls = [], recent_messages = [], date } = req.body || {};
  const studentId = parsePositiveInt(student_id);
  const targetDate = date || new Date().toISOString().split('T')[0];

  if (!studentId) {
    return res.status(400).json({ success: false, error: 'student_id 无效' });
  }
  if (!Array.isArray(image_urls) || image_urls.length === 0) {
    return res.status(400).json({ success: false, error: 'image_urls 不能为空' });
  }

  try {
    const student = await getStudent(studentId);
    if (!student) {
      return res.status(404).json({ success: false, error: '学生不存在' });
    }

    const todayPlans = await getTodayPlans(studentId, targetDate);
    const mergedRecentMessages = mergeRecentMessages(recent_messages);
    const classified = await classifyFeishuHomeworkFlow({
      config,
      imageUrls: image_urls,
      todayPlans,
      recentMessages: mergedRecentMessages
    });

    res.json({
      success: true,
      data: {
        student,
        date: targetDate,
        today_plans_count: todayPlans.length,
        today_plans: todayPlans,
        classify_mode: classified.mode,
        result: classified.result,
        summary_message: null
      }
    });
  } catch (error) {
    console.error('feishu homework classify failed:', error);
    res.status(500).json({ success: false, error: '分类失败' });
  }
});

router.post('/ingest', async (req, res) => {
  const { student_id, image_urls = [], recent_messages = [], date, auto_confirm = false, chat_id = '' } = req.body || {};
  const studentId = parsePositiveInt(student_id);
  const targetDate = date || new Date().toISOString().split('T')[0];

  if (!studentId) {
    return res.status(400).json({ success: false, error: 'student_id 无效' });
  }
  if (!Array.isArray(image_urls) || image_urls.length === 0) {
    return res.status(400).json({ success: false, error: 'image_urls 不能为空' });
  }

  try {
    const student = await getStudent(studentId);
    if (!student) {
      return res.status(404).json({ success: false, error: '学生不存在' });
    }

    const todayPlans = await getTodayPlans(studentId, targetDate);
    const mergedRecentMessages = mergeRecentMessages(recent_messages);
    const classified = await classifyFeishuHomeworkFlow({
      config,
      imageUrls: image_urls,
      todayPlans,
      recentMessages: mergedRecentMessages
    });

    const result = normalizeResultWithTodayPlans(classified.result, todayPlans);
    let next_step = 'ask_student';
    let action_payload = {};
    let clarification_session_id = null;

    if (result.flow_type === 'non_today_reference') {
      next_step = 'ignore_non_today';
    } else if (result.flow_type === 'today_assignment') {
      next_step = auto_confirm ? 'analyze_then_confirm' : 'analyze_assignment_book';
      action_payload = auto_confirm
        ? buildAnalyzeThenConfirmPayload(studentId, image_urls, buildActionNote('from feishu ingest'), targetDate)
        : {
            endpoint: '/api/homework-ai/assignment-book/analyze',
            method: 'POST',
            body: {
              user_id: studentId,
              image_urls,
              note: buildActionNote('from feishu ingest')
            }
          };
    } else if (result.flow_type === 'completed_homework') {
      const matchedPlanId = Array.isArray(result.matched_plan_ids) && result.matched_plan_ids.length
        ? result.matched_plan_ids[0]
        : (todayPlans.length === 1 ? todayPlans[0].id : null);
      if (matchedPlanId) {
        next_step = 'submit_and_grade';
        action_payload = {
          submit: {
            endpoint: `/api/homework-ai/${matchedPlanId}/submit-images`,
            method: 'POST',
            body: { image_urls, note: buildActionNote('from feishu ingest') }
          }
        };
      } else {
        next_step = 'ask_student';
      }
    }

    if (result.needs_clarification || next_step === 'ask_student') {
      clarification_session_id = await createClarificationSession({
        chatId: chat_id,
        studentId,
        questionType: result.flow_type === 'unclear' ? 'flow_type_uncertain' : 'task_match_uncertain',
        questionText: buildClarificationQuestionRecordText(),
        context: { date: targetDate, image_urls, recent_messages: mergedRecentMessages, classify_result: result, today_plans: todayPlans }
      });
    }

    const execution_result = (!result.needs_clarification && next_step !== 'ask_student')
      ? await executeActionPayload(next_step, action_payload)
      : null;

    if (execution_result?.executed && chat_id) {
      await closePendingSessions(chat_id, studentId);
    }

    const reply_envelope = buildReplyEnvelope({
      nextStep: next_step,
      clarificationSessionId: clarification_session_id,
      studentName: student.nickname || student.username,
      executionResult: execution_result,
      clarificationQuestion: result.clarification_question || ''
    });

    res.json({
      success: true,
      data: {
        student,
        date: targetDate,
        classify_mode: classified.mode,
        result,
        next_step,
        action_payload,
        execution_result,
        clarification_session_id,
        summary_message: null,
        reply_envelope
      }
    });
  } catch (error) {
    console.error('feishu homework ingest failed:', error);
    res.status(500).json({ success: false, error: 'ingest 失败' });
  }
});

router.post('/clarification', async (req, res) => {
  const { chat_id = '', student_id, question_type = 'task_match_uncertain', question_text = '', context = {} } = req.body || {};
  const studentId = parsePositiveInt(student_id);

  if (!studentId) {
    return res.status(400).json({ success: false, error: 'student_id 无效' });
  }
  if (!question_text) {
    return res.status(400).json({ success: false, error: 'question_text 不能为空' });
  }

  try {
    const student = await getStudent(studentId);
    if (!student) {
      return res.status(404).json({ success: false, error: '学生不存在' });
    }

    const sessionId = await createClarificationSession({
      chatId: chat_id,
      studentId,
      questionType: question_type,
      questionText: question_text,
      context
    });
    const session = await getClarificationSession(sessionId);
    res.json({ success: true, data: { session } });
  } catch (error) {
    console.error('create clarification failed:', error);
    res.status(500).json({ success: false, error: '创建追问失败' });
  }
});

router.post('/clarification/:sessionId/reply', async (req, res) => {
  const { sessionId } = req.params;
  const { reply_text = '', reply_type = 'text' } = req.body || {};

  if (!reply_text) {
    return res.status(400).json({ success: false, error: 'reply_text 不能为空' });
  }

  try {
    const session = await getClarificationSession(sessionId);
    if (!session) {
      return res.status(404).json({ success: false, error: '追问会话不存在' });
    }
    if (session.status !== 'pending') {
      return res.status(400).json({ success: false, error: '当前追问会话已结束' });
    }

    const context = session.context_json ? JSON.parse(session.context_json) : {};
    const todayPlans = Array.isArray(context.today_plans) ? context.today_plans : [];
    const clarificationRecentMessages = mergeRecentMessages(context.recent_messages || [], reply_text);
    const refinedClassification = await classifyFeishuHomeworkFlow({
      config,
      imageUrls: Array.isArray(context.image_urls) ? context.image_urls : [],
      todayPlans,
      recentMessages: clarificationRecentMessages
    });
    const refinedResult = normalizeResultWithTodayPlans(refinedClassification.result, todayPlans);
    const { matched_plan_ids, resolved_action } = resolveClarificationReply({
      replyText: reply_text,
      todayPlans,
      classifyResult: refinedResult
    });

    await require('../models/db').run(
      `UPDATE message_homework_sessions
       SET status = 'clarified', resolution_text = ?, resolved_action = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [reply_text, resolved_action, session.id]
    );

    const updated = await getClarificationSession(session.id);
    const execution_result = resolved_action === 'submit_and_grade'
      ? await executeActionPayload('submit_and_grade', {
          submit: {
            endpoint: `/api/homework-ai/${matched_plan_ids[0]}/submit-images`,
            body: { image_urls: Array.isArray(context.image_urls) ? context.image_urls : [], note: buildActionNote('from feishu clarification', reply_text) }
          }
        })
      : resolved_action === 'ignore_non_today'
        ? null
      : resolved_action === 'analyze_assignment_book'
        ? await executeActionPayload('analyze_then_confirm', buildAnalyzeThenConfirmPayload(
            session.student_id,
            Array.isArray(context.image_urls) ? context.image_urls : [],
            buildActionNote('from feishu clarification', reply_text),
            context.date
          ))
        : null;

    if (execution_result?.executed && session.chat_id) {
      await closePendingSessions(session.chat_id, session.student_id);
    }

    res.json({
      success: true,
      data: {
        session: updated,
        reply_type,
        matched_plan_ids,
        resolved_action,
        next_step: resolved_action,
        execution_result,
        summary_message: null,
        reply_envelope: buildClarificationResolvedReply({
          resolvedAction: resolved_action,
          matchedPlanIds: matched_plan_ids,
          studentName: null,
          executionResult: execution_result
        })
      }
    });
  } catch (error) {
    console.error('resolve clarification failed:', error);
    res.status(500).json({ success: false, error: '处理澄清回复失败' });
  }
});

router.post('/event', async (req, res) => {
  const {
    chat_id = '',
    student_id,
    message_type = 'image',
    image_urls = [],
    text = '',
    voice_text = '',
    recent_messages = [],
    clarification_session_id = null,
    request_id = '',
    date
  } = req.body || {};

  const studentId = parsePositiveInt(student_id);
  if (!studentId) {
    return res.status(400).json({ success: false, error: 'student_id 无效' });
  }

  try {
    const student = await getStudent(studentId);
    if (!student) {
      return res.status(404).json({ success: false, error: '学生不存在' });
    }

    const requestStartedAt = Date.now();
    const replyText = String(voice_text || text || '').trim();
    const activeClarificationSession = clarification_session_id
      ? await getClarificationSession(clarification_session_id)
      : await getLatestPendingClarificationSession(chat_id, studentId);

    if (clarification_session_id && !activeClarificationSession) {
      return res.status(404).json({ success: false, error: '追问会话不存在' });
    }

    if (activeClarificationSession && !replyText && message_type !== 'image') {
      return res.json({
        success: true,
        data: {
          mode: 'clarification_empty',
          clarification_session_id: activeClarificationSession.id,
          reply_envelope: buildEventFallbackReply({
            studentName: student.nickname || student.username,
            needsClarification: true
          })
        }
      });
    }

    if (activeClarificationSession && replyText) {
      const session = activeClarificationSession;
      if (session.status !== 'pending') {
        return res.status(400).json({ success: false, error: '当前追问会话已结束' });
      }

    const context = session.context_json ? JSON.parse(session.context_json) : {};
    const todayPlans = Array.isArray(context.today_plans) ? context.today_plans : [];
      const clarificationRecentMessages = mergeRecentMessages(context.recent_messages || [], replyText);
      const refinedClassification = await classifyFeishuHomeworkFlow({
        config,
        imageUrls: Array.isArray(context.image_urls) ? context.image_urls : [],
        todayPlans,
        recentMessages: clarificationRecentMessages
      });
      const refinedResult = normalizeResultWithTodayPlans(refinedClassification.result, todayPlans);
      const { matched_plan_ids, resolved_action } = resolveClarificationReply({
        replyText,
        todayPlans,
        classifyResult: refinedResult
      });

      await require('../models/db').run(
        `UPDATE message_homework_sessions
         SET status = 'clarified', resolution_text = ?, resolved_action = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [replyText, resolved_action, session.id]
      );

      const execution_result = resolved_action === 'submit_and_grade'
        ? await executeActionPayload('submit_and_grade', {
            submit: {
            endpoint: `/api/homework-ai/${matched_plan_ids[0]}/submit-images`,
            body: { image_urls: Array.isArray(context.image_urls) ? context.image_urls : [], note: buildActionNote('from feishu event clarification', replyText) }
          }
        })
        : resolved_action === 'ignore_non_today'
          ? null
        : resolved_action === 'analyze_assignment_book'
          ? await executeActionPayload('analyze_then_confirm', buildAnalyzeThenConfirmPayload(
              session.student_id,
              Array.isArray(context.image_urls) ? context.image_urls : [],
              buildActionNote('from feishu event clarification', replyText),
              context.date
            ))
          : null;

      if (execution_result?.executed && session.chat_id) {
        await closePendingSessions(session.chat_id, session.student_id);
      }

      return res.json({
        success: true,
        data: {
          mode: 'clarification_reply',
          clarification_session_id: session.id,
          matched_plan_ids,
          resolved_action,
          execution_result,
          reply_envelope: buildClarificationResolvedReply({
            resolvedAction: resolved_action,
            matchedPlanIds: matched_plan_ids,
            studentName: student.nickname || student.username,
            executionResult: execution_result
          })
        }
      });
    }

    if (!Array.isArray(image_urls) || image_urls.length === 0) {
      return res.json({
        success: true,
        data: {
          mode: 'event_fallback',
          student,
          reply_envelope: buildEventFallbackReply({
            studentName: student.nickname || student.username,
            hasImages: false
          })
        }
      });
    }

    const targetDate = date || new Date().toISOString().split('T')[0];
    const todayPlans = await getTodayPlans(studentId, targetDate);
    const mergedRecentMessages = mergeRecentMessages(recent_messages, text);
    const upstream = parseUpstreamTriage(mergedRecentMessages, todayPlans);
    const classified = upstream || await classifyFeishuHomeworkFlow({
      config,
      imageUrls: image_urls,
      todayPlans,
      recentMessages: mergedRecentMessages
    });

    const result = normalizeResultWithTodayPlans(classified.result, todayPlans);
    logFeishuEvent('event_classified', {
      request_id,
      chat_id,
      message_type,
      classify_mode: classified.mode,
      flow_type: result.flow_type,
      needs_clarification: result.needs_clarification,
      matched_plan_ids: result.matched_plan_ids,
      elapsed_ms: Date.now() - requestStartedAt
    });

    let next_step = 'ask_student';
    let action_payload = {};
    let clarification_session_id_created = null;

    if (result.flow_type === 'non_today_reference') {
      next_step = 'ignore_non_today';
    } else if (result.flow_type === 'today_assignment') {
      next_step = 'analyze_then_confirm';
      action_payload = buildAnalyzeThenConfirmPayload(studentId, image_urls, buildActionNote('from feishu event', text), targetDate);
    } else if (result.flow_type === 'completed_homework') {
      const matchedPlanId = Array.isArray(result.matched_plan_ids) && result.matched_plan_ids.length
        ? result.matched_plan_ids[0]
        : (todayPlans.length === 1 ? todayPlans[0].id : null);
      if (matchedPlanId) {
        next_step = 'submit_and_grade';
        action_payload = {
          submit: {
            endpoint: `/api/homework-ai/${matchedPlanId}/submit-images`,
            method: 'POST',
            body: { image_urls, note: buildActionNote('from feishu event', text) }
          }
        };
      }
    }

    if (result.needs_clarification || next_step === 'ask_student') {
      clarification_session_id_created = await createClarificationSession({
        chatId: chat_id,
        studentId,
        questionType: result.flow_type === 'unclear' ? 'flow_type_uncertain' : 'task_match_uncertain',
        questionText: buildClarificationQuestionRecordText(),
        context: { date: targetDate, image_urls, recent_messages: mergedRecentMessages, classify_result: result, today_plans: todayPlans }
      });
    }

    const execution_result = (!result.needs_clarification && next_step !== 'ask_student')
      ? await executeActionPayload(next_step, action_payload)
      : null;

    if (execution_result?.executed && chat_id) {
      await closePendingSessions(chat_id, studentId);
    }

    logFeishuEvent('event_completed', {
      request_id,
      chat_id,
      message_type,
      classify_mode: classified.mode,
      flow_type: result.flow_type,
      next_step,
      needs_clarification: result.needs_clarification,
      execution_action: execution_result?.action || null,
      total_elapsed_ms: Date.now() - requestStartedAt
    });

    return res.json({
      success: true,
      data: {
        mode: 'event_ingest',
        student,
        date: targetDate,
        classify_mode: classified.mode,
        result,
        next_step,
        action_payload,
        execution_result,
        clarification_session_id: clarification_session_id_created,
        summary_message: null,
        reply_envelope: buildReplyEnvelope({
          nextStep: next_step,
          clarificationSessionId: clarification_session_id_created,
          studentName: student.nickname || student.username,
          executionResult: execution_result,
          clarificationQuestion: result.clarification_question || ''
        })
      }
    });
  } catch (error) {
    console.error('feishu homework event failed:', error);
    res.status(500).json({ success: false, error: 'event 处理失败' });
  }
});

module.exports = router;
