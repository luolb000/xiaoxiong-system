const express = require('express');
const { randomUUID } = require('crypto');
const { transaction, get, all } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');
const { checkAchievements } = require('./achievements');
const { analyzeAssignmentBook, gradeWrittenHomework } = require('../services/aiHomework');

const router = express.Router();
const HOMEWORK_SYNC_USERNAMES = ['xiaoxiong', 'richard'];

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseNonNegativeInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function ensureParent(req, res) {
  if (req.user.role !== 'parent' && req.user.role !== 'admin') {
    res.status(403).json({ success: false, error: '鏉冮檺涓嶈冻' });
    return false;
  }
  return true;
}

function canAccessStudentData(req, userId) {
  if (req.user.role === 'parent' || req.user.role === 'admin') return true;
  return req.user.role === 'student' && req.user.id === userId;
}

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

function safeJsonParse(value, fallback = null) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch (_) {
    return fallback;
  }
}

function toMediaUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return raw;
  if (/^(https?:)?\/\//i.test(raw) || raw.startsWith('data:') || raw.startsWith('/api/')) {
    return raw;
  }
  return `/api/media?path=${encodeURIComponent(raw)}`;
}

function normalizeImageUrls(value) {
  return (Array.isArray(value) ? value : []).map(toMediaUrl).filter(Boolean);
}

function formatSubjectLabel(subject) {
  return {
    chinese: '语文',
    math: '数学',
    english: '英语',
    general: '综合'
  }[String(subject || '').trim().toLowerCase()] || String(subject || '综合');
}

const ALLOWED_PLAN_SUBJECTS = new Set(['chinese', 'math', 'english', 'general']);

function normalizePlanSubject(value, fallback = 'general') {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return fallback;
  return ALLOWED_PLAN_SUBJECTS.has(normalized) ? normalized : fallback;
}

function normalizeHomeworkGroupToken(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\u3000]+/g, ' ')
    .replace(/[~`!@#$%^&*()_+\-=[\]{};:'",.<>/?\\|]/g, '');
}

function buildPlanGroupKey(plan = {}) {
  const date = String(plan.date || '').trim() || 'unknown-date';
  const subject = normalizeHomeworkGroupToken(plan.subject || 'general') || 'general';
  const title = normalizeHomeworkGroupToken(plan.title || '') || 'untitled';
  const content = normalizeHomeworkGroupToken(plan.content || '') || 'no-content';
  return [date, subject, title, content.slice(0, 40)].join('|');
}

function safeParseArray(value) {
  const parsed = safeJsonParse(value, []);
  return Array.isArray(parsed) ? parsed : [];
}

function normalizeImageItemUrl(value) {
  return toMediaUrl(value);
}

function formatSubmissionImageRow(row) {
  return {
    id: row.id,
    submission_id: row.submission_id,
    image_index: row.image_index,
    image_url: normalizeImageItemUrl(row.image_url),
    plan_id: row.plan_id || null,
    created_at: row.created_at
  };
}

function statusPriority(status) {
  return {
    completed: 3,
    graded: 4,
    reviewed: 5,
    pending: 1,
    rejected: 2
  }[status] || 0;
}

function groupSubmissionsByPlan({ plans = [], submissions = [], submissionImages = [] }) {
  const planMap = new Map();
  const groupMap = new Map();
  const submissionImageMap = new Map();

  for (const image of submissionImages) {
    if (!submissionImageMap.has(image.submission_id)) {
      submissionImageMap.set(image.submission_id, []);
    }
    submissionImageMap.get(image.submission_id).push(image);
  }

  for (const plan of plans) {
    const groupKey = plan.group_key || buildPlanGroupKey(plan);
    planMap.set(plan.id, { ...plan, group_key: groupKey });
    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, {
        group_key: groupKey,
        date: plan.date || null,
        user_id: plan.user_id || null,
        subject: plan.subject || 'general',
        title: plan.title || null,
        content: plan.content || null,
        assignment_type: plan.assignment_type || 'written',
        status: plan.status || 'pending',
        manual_completed_at: plan.manual_completed_at || null,
        manual_completed_by: plan.manual_completed_by || null,
        manual_completed_note: plan.manual_completed_note || null,
        plan_ids: [],
        plans: [],
        submission_ids: [],
        submissions: [],
        image_items: []
      });
    }

    const group = groupMap.get(groupKey);
    group.plan_ids.push(plan.id);
    group.plans.push(plan);
    if (statusPriority(plan.status) > statusPriority(group.status)) {
      group.status = plan.status;
      group.manual_completed_at = plan.manual_completed_at || group.manual_completed_at;
      group.manual_completed_by = plan.manual_completed_by || group.manual_completed_by;
      group.manual_completed_note = plan.manual_completed_note || group.manual_completed_note;
    }
  }

  for (const submission of submissions) {
    const linkedPlan = submission.plan_id ? planMap.get(submission.plan_id) : null;
    const fallbackGroupKey = linkedPlan?.group_key || submission.plan_group_key || buildPlanGroupKey({
      date: submission.date || submission.created_at,
      subject: submission.subject,
      title: submission.plan_title || submission.subject || '',
      content: submission.plan_content || ''
    });
    if (!groupMap.has(fallbackGroupKey)) {
      groupMap.set(fallbackGroupKey, {
        group_key: fallbackGroupKey,
        date: submission.date || null,
        user_id: submission.user_id || null,
        subject: submission.subject || 'general',
        title: submission.plan_title || submission.subject || null,
        content: submission.plan_content || null,
        assignment_type: 'written',
        status: submission.plan_status || submission.completion_status || 'pending',
        manual_completed_at: null,
        manual_completed_by: null,
        manual_completed_note: null,
        plan_ids: [],
        plans: [],
        submission_ids: [],
        submissions: [],
        image_items: []
      });
    }

    const images = submissionImageMap.get(submission.id) || [];
    if (images.length) {
      for (const image of images) {
        const imagePlan = image.plan_id ? planMap.get(image.plan_id) : null;
        const imageGroupKey = imagePlan?.group_key || fallbackGroupKey;
        if (!groupMap.has(imageGroupKey)) {
          groupMap.set(imageGroupKey, {
            group_key: imageGroupKey,
            date: imagePlan?.date || submission.date || null,
            user_id: submission.user_id || null,
            subject: imagePlan?.subject || submission.subject || 'general',
            title: imagePlan?.title || submission.plan_title || submission.subject || null,
            content: imagePlan?.content || submission.plan_content || null,
            assignment_type: imagePlan?.assignment_type || 'written',
            status: imagePlan?.status || submission.plan_status || submission.completion_status || 'pending',
            manual_completed_at: imagePlan?.manual_completed_at || null,
            manual_completed_by: imagePlan?.manual_completed_by || null,
            manual_completed_note: imagePlan?.manual_completed_note || null,
            plan_ids: imagePlan ? [imagePlan.id] : [],
            plans: imagePlan ? [imagePlan] : [],
            submission_ids: [],
            submissions: [],
            image_items: []
          });
        }

        const imageGroup = groupMap.get(imageGroupKey);
        if (!imageGroup.submission_ids.includes(submission.id)) {
          imageGroup.submission_ids.push(submission.id);
          imageGroup.submissions.push(submission);
        }
        if (imagePlan && !imageGroup.plan_ids.includes(imagePlan.id)) {
          imageGroup.plan_ids.push(imagePlan.id);
          imageGroup.plans.push(imagePlan);
        }
        imageGroup.image_items.push({
          ...image,
          plan_group_key: imageGroup.group_key,
          submission_id: submission.id
        });
      }
    } else {
      const group = groupMap.get(fallbackGroupKey);
      if (!group.submission_ids.includes(submission.id)) {
        group.submission_ids.push(submission.id);
        group.submissions.push(submission);
      }
      if (linkedPlan && !group.plan_ids.includes(linkedPlan.id)) {
        group.plan_ids.push(linkedPlan.id);
        group.plans.push(linkedPlan);
      }
      const rawImages = Array.isArray(submission.image_urls) ? submission.image_urls : [];
      rawImages.forEach((imageUrl, index) => {
        group.image_items.push({
          id: null,
          submission_id: submission.id,
          image_index: index,
          image_url: imageUrl,
          plan_id: submission.plan_id || linkedPlan?.id || null,
          plan_group_key: group.group_key,
          created_at: submission.created_at
        });
      });
    }
  }

  return Array.from(groupMap.values()).map(group => {
    const imageUrls = group.image_items.map(item => item.image_url).filter(Boolean);
    return {
      ...group,
      image_urls: imageUrls,
      image_count: imageUrls.length,
      submission_count: group.submissions.length,
      plan_count: group.plans.length
    };
  }).sort((a, b) => {
    if ((a.subject || '') !== (b.subject || '')) {
      return String(a.subject || '').localeCompare(String(b.subject || ''));
    }
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}

async function syncPlanGroupsStatus({ all, run }, userId, date, groupKeys = []) {
  const normalizedGroupKeys = [...new Set((Array.isArray(groupKeys) ? groupKeys : []).filter(Boolean))];
  if (!userId || !date) return [];

  const plans = await all(
    `SELECT *
     FROM daily_assignment_plans
     WHERE user_id = ? AND date = ?
       ${normalizedGroupKeys.length ? `AND group_key IN (${normalizedGroupKeys.map(() => '?').join(',')})` : ''}
     ORDER BY id`,
    normalizedGroupKeys.length ? [userId, date, ...normalizedGroupKeys] : [userId, date]
  );

  const groups = new Map();
  for (const plan of plans) {
    const key = plan.group_key || buildPlanGroupKey(plan);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(plan);
  }

  const syncedKeys = [];
  for (const [groupKey, groupPlans] of groups.entries()) {
    const planIds = groupPlans.map(item => item.id);
    if (!planIds.length) continue;

    const manualCompleted = groupPlans.some(item => item.completion_mode === 'manual' && item.status === 'completed');
    const linkedSubmission = await all(
      `SELECT hs.id
       FROM homework_submissions hs
       LEFT JOIN homework_submission_images hsi ON hsi.submission_id = hs.id
       WHERE hs.user_id = ?
         AND hs.submission_type = 'written_homework'
         AND hs.completion_status = 'completed'
         AND (
           hs.plan_id IN (${planIds.map(() => '?').join(',')})
           OR json_extract(hs.parsed_result, '$.matched_plan_id') IN (${planIds.map(() => '?').join(',')})
           OR hsi.plan_id IN (${planIds.map(() => '?').join(',')})
         )
       LIMIT 1`,
      [userId, ...planIds, ...planIds, ...planIds]
    );

    const nextStatus = manualCompleted || linkedSubmission.length ? 'completed' : 'confirmed';
    const nextCompletionMode = manualCompleted ? 'manual' : (linkedSubmission.length ? 'auto' : 'confirmed');

    for (const plan of groupPlans) {
      await run(
        `UPDATE daily_assignment_plans
         SET status = ?,
             completion_mode = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [nextStatus, nextCompletionMode, plan.id]
      );
    }
    syncedKeys.push(groupKey);
  }

  return syncedKeys;
}

async function loadSubmissionImageRows(submissionIds = []) {
  const ids = Array.isArray(submissionIds)
    ? submissionIds.map(id => parsePositiveInt(id)).filter(Boolean)
    : [];
  if (!ids.length) return [];

  const rows = await all(
    `SELECT id, submission_id, image_index, image_url, plan_id, created_at
     FROM homework_submission_images
     WHERE submission_id IN (${ids.map(() => '?').join(',')})
     ORDER BY submission_id, image_index, id`,
    ids
  );

  return rows.map(formatSubmissionImageRow);
}

async function hydrateSubmissionsWithImages(submissions = []) {
  const imageRows = await loadSubmissionImageRows(submissions.map(item => item.id));
  const imageMap = new Map();
  for (const image of imageRows) {
    if (!imageMap.has(image.submission_id)) {
      imageMap.set(image.submission_id, []);
    }
    imageMap.get(image.submission_id).push(image);
  }

  return submissions.map(item => {
    const images = imageMap.get(item.id) || [];
    const imageUrls = images.length
      ? images.map(image => image.image_url)
      : normalizeImageUrls(item.image_urls || item.images || item.source_images || []);
    return {
      ...item,
      image_items: images.length
        ? images
        : imageUrls.map((imageUrl, index) => ({
            id: null,
            submission_id: item.id,
            image_index: index,
            image_url: imageUrl,
            plan_id: item.plan_id || null,
            created_at: item.created_at
          })),
      image_urls: imageUrls
    };
  });
}

function buildRewardFromScore(score) {
  if (!Number.isInteger(score)) return null;
  if (score >= 100) return { points: 10, reason: '浣滀笟 AI 鎵规敼婊″垎濂栧姳' };
  if (score >= 90) return { points: 5, reason: '浣滀笟 AI 鎵规敼楂樺垎濂栧姳' };
  return null;
}

function normalizeWrongQuestion(subject, item = {}, fallbackIndex = 0) {
  const errorType = ['calculation', 'concept', 'reading', 'other'].includes(item.error_type) ? item.error_type : 'other';
  const difficulty = ['easy', 'medium', 'hard'].includes(item.difficulty) ? item.difficulty : 'medium';
  return {
    subject: ['chinese', 'math', 'english'].includes(subject) ? subject : 'math',
    question_number: item.question_number || `第${fallbackIndex + 1}题`,
    question_text: item.question_text || `AI识别错题 ${fallbackIndex + 1}`,
    answer: item.correct_answer || '',
    wrong_answer: item.student_answer || '',
    error_type: errorType,
    analysis: `AI批改待家长确认。${item.analysis || '识别到该题可能有误'}`,
    difficulty,
    knowledge_point: item.knowledge_point || ''
  };
}

function formatSubmissionRow(row) {
  return {
    id: row.id,
    submission_id: row.id,
    homework_id: row.homework_id,
    user_id: row.user_id,
    subject: row.subject,
    submission_type: row.submission_type,
    image_urls: normalizeImageUrls(safeJsonParse(row.image_urls, [])),
    raw_ai_result: safeJsonParse(row.raw_ai_result, null),
    parsed_result: safeJsonParse(row.parsed_result, null),
    completion_status: row.completion_status,
    grading_status: row.grading_status,
    score: row.score,
    feedback: row.feedback,
    created_at: row.created_at,
    plan_id: row.plan_id || null,
    plan_group_key: row.plan_group_key || null,
    plan_title: row.plan_title || null,
    plan_content: row.plan_content || null,
    plan_status: row.plan_status || null,
    student_name: row.student_name || null
  };
}

function normalizeViewDate(value) {
  return value || new Date().toISOString().split('T')[0];
}

function formatPendingConfirmationRow(row) {
  const analysisResult = safeJsonParse(row.parsed_result, null);
  const recognizedSubjects = Array.isArray(analysisResult?.subjects)
    ? analysisResult.subjects.map(item => ({
        subject: item?.subject || 'general',
        subject_label: formatSubjectLabel(item?.subject || 'general'),
        items: Array.isArray(item?.items) ? item.items.filter(Boolean) : []
      }))
    : [];

  return {
    submission_id: row.id,
    user_id: row.user_id,
    student_name: row.student_name || null,
    created_at: row.created_at,
    image_urls: normalizeImageUrls(safeJsonParse(row.image_urls, [])),
    analysis_result: analysisResult,
    raw_ai_result: safeJsonParse(row.raw_ai_result, null),
    title: recognizedSubjects.length
      ? recognizedSubjects.map(item => `${item.subject_label}${item.items.length ? ` · ${item.items.length} 项` : ''}`).join(' / ')
      : '待确认作业图片',
    reason: recognizedSubjects.length ? '识别出了作业内容，等待家长确认并入今日作业清单' : 'AI 识别后等待家长确认',
    recognized_subjects: recognizedSubjects,
    source_type: 'assignment_book',
    source_label: 'assignment_book_unconfirmed'
  };
}

function formatAssignmentBookRow(row, linkedPlans = []) {
  const analysisResult = safeJsonParse(row.parsed_result, null);
  const recognizedSubjects = Array.isArray(analysisResult?.subjects)
    ? analysisResult.subjects.map(item => ({
        subject: item?.subject || 'general',
        subject_label: formatSubjectLabel(item?.subject || 'general'),
        items: Array.isArray(item?.items)
          ? item.items
              .filter(Boolean)
              .map(value => {
                if (typeof value === 'string') {
                  const text = String(value).trim();
                  return text ? { title: text, content: '', assignment_type: 'written' } : null;
                }
                return {
                  title: String(value?.title || '').trim(),
                  content: String(value?.content || '').trim(),
                  assignment_type: String(value?.assignment_type || 'written').trim() || 'written'
                };
              })
              .filter(item => item && (item.title || item.content))
            : []
      }))
    : [];

  return {
    submission_id: row.id,
    user_id: row.user_id,
    student_name: row.student_name || null,
    created_at: row.created_at,
    image_urls: normalizeImageUrls(safeJsonParse(row.image_urls, [])),
    analysis_result: analysisResult,
    raw_ai_result: safeJsonParse(row.raw_ai_result, null),
    confirmed: linkedPlans.length > 0,
    confirmed_plan_count: linkedPlans.length,
    linked_plans: linkedPlans.map(plan => ({
      id: plan.id,
      subject: plan.subject || 'general',
      subject_label: formatSubjectLabel(plan.subject || 'general'),
      title: plan.title || '',
      content: plan.content || '',
      status: plan.status || 'pending'
      })),
      recognized_subjects: recognizedSubjects,
      status_label: linkedPlans.length ? '已入今日作业' : '待确认',
      title: recognizedSubjects.length
        ? recognizedSubjects.map(item => `${item.subject_label}${item.items.length ? ` · ${item.items.length} 项` : ''}`).join(' / ')
        : '今日作业图片'
    };
  }

function buildAssignmentBookCollections(rows = [], plans = []) {
  const assignmentRows = Array.isArray(rows) ? rows : [];
  const planRows = Array.isArray(plans) ? plans : [];
  const confirmedSubmissionIds = new Set(
    planRows
      .map(plan => parsePositiveInt(plan.source_submission_id))
      .filter(Boolean)
  );
  const linkedPlanMap = new Map();
  for (const plan of planRows) {
    const submissionId = parsePositiveInt(plan.source_submission_id);
    if (!submissionId) continue;
    if (!linkedPlanMap.has(submissionId)) {
      linkedPlanMap.set(submissionId, []);
    }
    linkedPlanMap.get(submissionId).push(plan);
  }

  const confirmedRows = assignmentRows.filter(row => confirmedSubmissionIds.has(row.id));
  const latestConfirmedTs = confirmedRows.reduce((max, row) => {
    const ts = Date.parse(row.created_at || '') || 0;
    return ts > max ? ts : max;
  }, 0);

  const pendingRows = assignmentRows.filter(row => {
    if (confirmedSubmissionIds.has(row.id)) return false;
    if (!latestConfirmedTs) return true;
    const rowTs = Date.parse(row.created_at || '') || 0;
    return rowTs > latestConfirmedTs;
  });

  const visibleAssignmentRows = confirmedRows.length ? confirmedRows : pendingRows;

  return {
    assignmentBooks: visibleAssignmentRows.map(row => formatAssignmentBookRow(row, linkedPlanMap.get(row.id) || [])),
    pendingConfirmations: pendingRows.map(formatPendingConfirmationRow)
  };
}

function annotateSubmissionSources(submissions = []) {
  return submissions.map(item => ({
    ...item,
    source_type: item.submission_type === 'written_homework' ? 'uploaded_homework' : item.submission_type,
    source_label: item.submission_type === 'written_homework' ? '来自上传作业' : '来自作业识别'
  }));
}

function buildManagementSummary({ pendingConfirmations = [], plans = [], submissions = [], wrongQuestions = [], assignmentBooks = [] }) {
  const approvedPlans = plans.filter(item => item.status === 'completed').length;
  const gradedSubmissions = submissions.filter(item => item.grading_status === 'graded').length;

  return {
    assignment_book_count: assignmentBooks.length,
    pending_confirmation_count: pendingConfirmations.length,
    plan_count: plans.length,
    completed_plan_count: approvedPlans,
    submission_count: submissions.length,
    graded_submission_count: gradedSubmissions,
    wrong_question_count: wrongQuestions.length
  };
}

function extractSubmissionDate(row) {
  const parsed = safeJsonParse(row?.parsed_result, {}) || {};
  const parsedDate = String(parsed.date || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(parsedDate)) {
    return parsedDate;
  }
  const createdAt = String(row?.created_at || '').trim();
  return createdAt ? createdAt.slice(0, 10) : normalizeViewDate();
}

async function getHomeworkSyncStudents(methods, userId) {
  const student = await methods.get(
    "SELECT id, username, nickname FROM users WHERE id = ? AND role = 'student'",
    [userId]
  );

  if (!student || !HOMEWORK_SYNC_USERNAMES.includes(normalizeUsername(student.username))) {
    return student ? [student] : [];
  }

  const placeholders = HOMEWORK_SYNC_USERNAMES.map(() => '?').join(', ');
  const students = await methods.all(
    `SELECT id, username, nickname
     FROM users
     WHERE role = 'student' AND lower(username) IN (${placeholders})
     ORDER BY id`,
    HOMEWORK_SYNC_USERNAMES
  );

  return students.length ? students : [student];
}

async function loadHomeworkDaySnapshot(methods, userId, date) {
  const targetDate = normalizeViewDate(date);
  const plans = await methods.all(
    `SELECT *
     FROM daily_assignment_plans
     WHERE user_id = ? AND date = ?
     ORDER BY id`,
    [userId, targetDate]
  );

  const submissions = await methods.all(
    `SELECT *
     FROM homework_submissions
     WHERE user_id = ?
       AND submission_type IN ('assignment_book', 'written_homework')
       AND date(COALESCE(json_extract(parsed_result, '$.date'), created_at)) = date(?)
     ORDER BY created_at, id`,
    [userId, targetDate]
  );

  const submissionIds = submissions.map(item => item.id).filter(Boolean);
  const submissionImages = submissionIds.length
    ? await methods.all(
        `SELECT *
         FROM homework_submission_images
         WHERE submission_id IN (${submissionIds.map(() => '?').join(',')})
         ORDER BY submission_id, image_index, id`,
        submissionIds
      )
    : [];

  const wrongQuestionIds = [...new Set(
    submissions.flatMap(item => {
      const parsed = safeJsonParse(item.parsed_result, {}) || {};
      return Array.isArray(parsed.generated_wrong_question_ids) ? parsed.generated_wrong_question_ids : [];
    }).map(value => parsePositiveInt(value)).filter(Boolean)
  )];

  const wrongQuestions = wrongQuestionIds.length
    ? await methods.all(
        `SELECT *
         FROM wrong_questions
         WHERE user_id = ?
           AND id IN (${wrongQuestionIds.map(() => '?').join(',')})
         ORDER BY id`,
        [userId, ...wrongQuestionIds]
      )
    : [];

  const rewardTransactions = submissionIds.length
    ? await methods.all(
        `SELECT *
         FROM point_transactions
         WHERE user_id = ?
           AND transaction_type = 'bonus'
           AND related_id IN (${submissionIds.map(() => '?').join(',')})
         ORDER BY created_at, id`,
        [userId, ...submissionIds]
      )
    : [];

  return {
    date: targetDate,
    plans,
    submissions,
    submissionImages,
    wrongQuestions,
    rewardTransactions
  };
}

async function syncHomeworkDayToMirrorUsers(sourceUserId, date) {
  const targetDate = normalizeViewDate(date);
  const syncStudents = await getHomeworkSyncStudents({ get, all }, sourceUserId);
  if (syncStudents.length < 2) {
    return;
  }

  const snapshot = await loadHomeworkDaySnapshot({ all }, sourceUserId, targetDate);
  const targetStudents = syncStudents.filter(student => student.id !== sourceUserId);
  if (!targetStudents.length) {
    return;
  }

  for (const student of targetStudents) {
    await transaction(async ({ all, run }) => {
      const targetSubmissions = await all(
        `SELECT *
         FROM homework_submissions
         WHERE user_id = ?
           AND submission_type IN ('assignment_book', 'written_homework')
           AND date(COALESCE(json_extract(parsed_result, '$.date'), created_at)) = date(?)
         ORDER BY created_at, id`,
        [student.id, targetDate]
      );

      const targetSubmissionIds = targetSubmissions.map(item => item.id).filter(Boolean);
      const targetWrongIds = [...new Set(
        targetSubmissions.flatMap(item => {
          const parsed = safeJsonParse(item.parsed_result, {}) || {};
          return Array.isArray(parsed.generated_wrong_question_ids) ? parsed.generated_wrong_question_ids : [];
        }).map(value => parsePositiveInt(value)).filter(Boolean)
      )];

      await run('DELETE FROM daily_assignment_plans WHERE user_id = ? AND date = ?', [student.id, targetDate]);

      if (targetWrongIds.length) {
        await run(
          `DELETE FROM wrong_questions
           WHERE user_id = ?
             AND id IN (${targetWrongIds.map(() => '?').join(',')})`,
          [student.id, ...targetWrongIds]
        );
      }

      if (targetSubmissionIds.length) {
        await run(
          `DELETE FROM homework_submission_images
           WHERE submission_id IN (${targetSubmissionIds.map(() => '?').join(',')})`,
          targetSubmissionIds
        );

        await run(
          `DELETE FROM point_transactions
           WHERE user_id = ?
             AND transaction_type = 'bonus'
             AND related_id IN (${targetSubmissionIds.map(() => '?').join(',')})`,
          [student.id, ...targetSubmissionIds]
        );

        await run(
          `DELETE FROM homework_submissions
           WHERE id IN (${targetSubmissionIds.map(() => '?').join(',')})`,
          targetSubmissionIds
        );
      }

      const assignmentSubmissions = snapshot.submissions.filter(item => item.submission_type === 'assignment_book');
      const writtenSubmissions = snapshot.submissions.filter(item => item.submission_type === 'written_homework');
      const assignmentSubmissionIdMap = new Map();
      const planIdMap = new Map();
      const wrongIdMap = new Map();
      const writtenSubmissionIdMap = new Map();
      const allSubmissionIdMap = new Map();

      for (const submission of assignmentSubmissions) {
        const parsedResult = safeJsonParse(submission.parsed_result, {}) || {};
        const mirroredParsedResult = {
          ...parsedResult,
          user_id: student.id
        };
        const insert = await run(
          `INSERT INTO homework_submissions (
             homework_id, user_id, plan_id, subject, submission_type, image_urls,
             raw_ai_result, parsed_result, completion_status, grading_status, score,
             feedback, created_at, updated_at, sync_key
           ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            submission.homework_id || null,
            student.id,
            submission.subject || 'general',
            submission.submission_type,
            submission.image_urls,
            submission.raw_ai_result,
            JSON.stringify(mirroredParsedResult),
            submission.completion_status || 'pending',
            submission.grading_status || 'pending',
            submission.score ?? null,
            submission.feedback || '',
            submission.created_at || null,
            submission.updated_at || submission.created_at || null,
            submission.sync_key || null
          ]
        );
        assignmentSubmissionIdMap.set(submission.id, insert.lastID);
        allSubmissionIdMap.set(submission.id, insert.lastID);
      }

      for (const plan of snapshot.plans) {
        const insert = await run(
          `INSERT INTO daily_assignment_plans (
             user_id, date, source_submission_id, subject, title, content, assignment_type,
             status, created_at, group_key, sync_key, completion_mode, manual_completed_at,
             manual_completed_by, manual_completed_note, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            student.id,
            plan.date,
            plan.source_submission_id ? (assignmentSubmissionIdMap.get(plan.source_submission_id) || null) : null,
            plan.subject || 'general',
            plan.title || '',
            plan.content || '',
            plan.assignment_type || 'written',
            plan.status || 'pending',
            plan.created_at || null,
            plan.group_key || buildPlanGroupKey(plan),
            plan.sync_key || null,
            plan.completion_mode || null,
            plan.manual_completed_at || null,
            plan.manual_completed_by || null,
            plan.manual_completed_note || null,
            plan.updated_at || plan.created_at || null
          ]
        );
        planIdMap.set(plan.id, insert.lastID);
      }

      for (const wrong of snapshot.wrongQuestions) {
        const insert = await run(
          `INSERT INTO wrong_questions (
             user_id, subject, grade_level, question_text, question_image, answer,
             wrong_answer, error_type, analysis, difficulty, mastery, review_count,
             correct_count, next_review_date, review_schedule, created_at, mastered_at, sync_key
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            student.id,
            wrong.subject || 'general',
            wrong.grade_level || null,
            wrong.question_text || '',
            wrong.question_image || null,
            wrong.answer || '',
            wrong.wrong_answer || '',
            wrong.error_type || 'other',
            wrong.analysis || '',
            wrong.difficulty || 'medium',
            wrong.mastery || 'new',
            wrong.review_count || 0,
            wrong.correct_count || 0,
            wrong.next_review_date || null,
            wrong.review_schedule || null,
            wrong.created_at || null,
            wrong.mastered_at || null,
            wrong.sync_key || null
          ]
        );
        wrongIdMap.set(wrong.id, insert.lastID);
      }

      for (const submission of writtenSubmissions) {
        const parsedResult = safeJsonParse(submission.parsed_result, {}) || {};
        const remappedParsedResult = {
          ...parsedResult,
          user_id: student.id,
          matched_plan_id: parsePositiveInt(parsedResult.matched_plan_id)
            ? (planIdMap.get(parsePositiveInt(parsedResult.matched_plan_id)) || null)
            : null,
          generated_wrong_question_ids: Array.isArray(parsedResult.generated_wrong_question_ids)
            ? parsedResult.generated_wrong_question_ids
                .map(value => wrongIdMap.get(parsePositiveInt(value)))
                .filter(Boolean)
            : []
        };

        const insert = await run(
          `INSERT INTO homework_submissions (
             homework_id, user_id, plan_id, subject, submission_type, image_urls,
             raw_ai_result, parsed_result, completion_status, grading_status, score,
             feedback, created_at, updated_at, sync_key
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            submission.homework_id || null,
            student.id,
            submission.plan_id ? (planIdMap.get(submission.plan_id) || null) : null,
            submission.subject || 'general',
            submission.submission_type,
            submission.image_urls,
            submission.raw_ai_result,
            JSON.stringify(remappedParsedResult),
            submission.completion_status || 'pending',
            submission.grading_status || 'pending',
            submission.score ?? null,
            submission.feedback || '',
            submission.created_at || null,
            submission.updated_at || submission.created_at || null,
            submission.sync_key || null
          ]
        );
        writtenSubmissionIdMap.set(submission.id, insert.lastID);
        allSubmissionIdMap.set(submission.id, insert.lastID);
      }

      for (const image of snapshot.submissionImages) {
        const nextSubmissionId = allSubmissionIdMap.get(image.submission_id);
        if (!nextSubmissionId) continue;

        await run(
          `INSERT INTO homework_submission_images (
             submission_id, image_index, image_url, plan_id, created_at
           ) VALUES (?, ?, ?, ?, ?)`,
          [
            nextSubmissionId,
            image.image_index,
            image.image_url,
            image.plan_id ? (planIdMap.get(image.plan_id) || null) : null,
            image.created_at || null
          ]
        );
      }

      for (const row of snapshot.rewardTransactions) {
        const nextRelatedId = writtenSubmissionIdMap.get(row.related_id);
        if (!nextRelatedId) continue;
        await run(
          `INSERT INTO point_transactions (
             user_id, amount, transaction_type, description, related_id, reference_type, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            student.id,
            row.amount,
            row.transaction_type,
            row.description,
            nextRelatedId,
            row.reference_type || null,
            row.created_at || null
          ]
        );
      }

      await run(
        `UPDATE users
         SET current_points = COALESCE((
               SELECT SUM(amount) FROM point_transactions WHERE user_id = users.id
             ), 0),
             total_points = COALESCE((
               SELECT SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END)
               FROM point_transactions
               WHERE user_id = users.id
             ), 0),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [student.id]
      );
    });
  }
}

async function syncHomeworkDayToMirrorUsersSafely(sourceUserId, date) {
  if (!sourceUserId || !date) return;
  try {
    await syncHomeworkDayToMirrorUsers(sourceUserId, date);
  } catch (error) {
    console.error('sync homework day to mirror users failed:', {
      sourceUserId,
      date,
      error: error?.message || String(error)
    });
  }
}

router.post('/assignment-book/analyze', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const { user_id, image_urls = [], note, date } = req.body || {};
  const userId = parsePositiveInt(user_id);
  if (!userId) {
    return res.status(400).json({ success: false, error: 'user_id 鏃犳晥' });
  }
  if (!Array.isArray(image_urls) || image_urls.length === 0) {
    return res.status(400).json({ success: false, error: 'image_urls 涓嶈兘涓虹┖' });
  }

  const targetUser = await get("SELECT id, username, nickname FROM users WHERE id = ? AND role = 'student'", [userId]);
  if (!targetUser) {
    return res.status(404).json({ success: false, error: '目标学生不存在' });
  }

  const targetDate = String(date || '').trim() || new Date().toISOString().split('T')[0];

  try {
    const ai = await analyzeAssignmentBook({ userId, imageUrls: image_urls, note, date: targetDate });
    const isRealAiMode = ai.mode === 'ai' || ai.mode === 'openclaw';
    const normalizedAnalysisResult = {
      ...(ai.result || {}),
      detected_date: ai?.result?.date || null,
      date: targetDate
    };

    const submission = await transaction(async ({ run }) => {
      const result = await run(
        `INSERT INTO homework_submissions (homework_id, user_id, subject, submission_type, image_urls, raw_ai_result, parsed_result, completion_status, grading_status, feedback)
         VALUES (NULL, ?, 'general', 'assignment_book', ?, ?, ?, 'pending', 'pending', ?)`,
        [
          userId,
          JSON.stringify(image_urls),
          JSON.stringify(ai.raw),
          JSON.stringify(normalizedAnalysisResult),
          isRealAiMode ? 'AI 宸插畬鎴愪綔涓氭湰璇嗗埆锛岃瀹堕暱纭浠婃棩浣滀笟娓呭崟' : '褰撳墠鏈厤缃湡瀹炴ā鍨嬶紝宸蹭娇鐢?mock 璇嗗埆缁撴灉锛岃瀹堕暱纭浠婃棩浣滀笟娓呭崟'
        ]
      );
      return result.lastID;
    });

    await syncHomeworkDayToMirrorUsersSafely(userId, targetDate);

    res.json({
      success: true,
      data: {
        submission_id: submission,
        student: targetUser,
        analysis_mode: ai.mode,
        analysis_result: normalizedAnalysisResult,
        message: isRealAiMode ? 'AI 璇嗗埆瀹屾垚锛岃纭浠婃棩浣滀笟娓呭崟' : '褰撳墠浣跨敤 mock 璇嗗埆缁撴灉锛岃纭浠婃棩浣滀笟娓呭崟'
      }
    });
  } catch (error) {
    console.error('assignment-book analyze failed:', error);
    res.status(500).json({ success: false, error: '作业本识别失败' });
  }
});

router.post('/assignment-book/confirm', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const { submission_id, user_id, date, subjects = [] } = req.body || {};
  const submissionId = parsePositiveInt(submission_id);
  const userId = parsePositiveInt(user_id);
  const targetDate = date || new Date().toISOString().split('T')[0];

  if (!submissionId || !userId) {
    return res.status(400).json({ success: false, error: 'submission_id 鎴?user_id 鏃犳晥' });
  }
  if (!Array.isArray(subjects) || subjects.length === 0) {
    return res.status(400).json({ success: false, error: 'subjects 涓嶈兘涓虹┖' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const submission = await get('SELECT * FROM homework_submissions WHERE id = ? AND user_id = ?', [submissionId, userId]);
      if (!submission) {
        const error = new Error('识别记录不存在');
        error.status = 404;
        throw error;
      }

      await run('DELETE FROM daily_assignment_plans WHERE user_id = ? AND date = ?', [userId, targetDate]);

      const createdPlans = [];
      for (const subjectGroup of subjects) {
        const items = Array.isArray(subjectGroup.items) ? subjectGroup.items : [];
        for (const item of items) {
          const groupKey = buildPlanGroupKey({
            date: targetDate,
            subject: subjectGroup.subject || 'general',
            title: item.title || '未命名作业',
            content: item.content || ''
          });
          const insert = await run(
            `INSERT INTO daily_assignment_plans (user_id, date, source_submission_id, subject, title, content, assignment_type, status, group_key, completion_mode, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, 'confirmed', CURRENT_TIMESTAMP)`,
            [
              userId,
              targetDate,
              submissionId,
              subjectGroup.subject || 'general',
              item.title || '未命名作业',
              item.content || '',
              item.assignment_type || 'written',
              groupKey
            ]
          );
          createdPlans.push({
            id: insert.lastID,
            subject: subjectGroup.subject || 'general',
            title: item.title || '未命名作业',
            content: item.content || '',
            assignment_type: item.assignment_type || 'written',
            status: 'confirmed',
            group_key: groupKey
          });
        }
      }

      await run('UPDATE homework_submissions SET parsed_result = ?, feedback = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [JSON.stringify({ date: targetDate, subjects }), '家长已确认今日作业清单', submissionId]);

      return createdPlans;
    });

    await syncHomeworkDayToMirrorUsersSafely(userId, targetDate);

    res.json({
      success: true,
      data: {
        count: result.length,
        plans: result,
          message: '今日作业清单已确认',
      }
    });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '纭澶辫触' });
  }
});

router.get('/plans', authMiddleware, async (req, res) => {
  const requestedUserId = parsePositiveInt(req.query.user_id);
  const targetUserId = (requestedUserId && (req.user.role === 'parent' || req.user.role === 'admin')) ? requestedUserId : req.user.id;
  const date = normalizeViewDate(req.query.date);

  try {
    const [plans, assignmentRows] = await Promise.all([
      all(
        `SELECT * FROM daily_assignment_plans WHERE user_id = ? AND date = ? ORDER BY subject, id`,
        [targetUserId, date]
      ),
      all(
        `SELECT hs.*, COALESCE(u.nickname, u.username) AS student_name
         FROM homework_submissions hs
         LEFT JOIN users u ON u.id = hs.user_id
         WHERE hs.user_id = ?
           AND hs.submission_type = 'assignment_book'
           AND date(COALESCE(json_extract(hs.parsed_result, '$.date'), hs.created_at)) = date(?)
         ORDER BY hs.created_at DESC, hs.id DESC`,
        [targetUserId, date]
      )
    ]);
    const { assignmentBooks } = buildAssignmentBookCollections(assignmentRows, plans);
    const groups = groupSubmissionsByPlan({ plans, submissions: [] });

    res.json({
      success: true,
      data: {
        date,
        count: plans.length,
        plans,
        assignment_books: assignmentBooks,
        groups
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: '鑾峰彇浠婃棩浣滀笟娓呭崟澶辫触' });
  }
});

router.post('/plans', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const userId = parsePositiveInt(req.body?.user_id);
  const targetDate = normalizeViewDate(req.body?.date);
  const singleSubject = typeof req.body?.subject === 'string' ? req.body.subject : '';
  const singleTitle = typeof req.body?.title === 'string' ? req.body.title : '';
  const singleContent = typeof req.body?.content === 'string' ? req.body.content : '';
  const singleAssignmentType = typeof req.body?.assignment_type === 'string' ? req.body.assignment_type : 'written';

  const subjectGroups = Array.isArray(req.body?.subjects) && req.body.subjects.length
    ? req.body.subjects
    : [{
        subject: singleSubject,
        items: [{
          title: singleTitle,
          content: singleContent,
          assignment_type: singleAssignmentType
        }]
      }];

  const normalizedSubjects = subjectGroups
    .map(subjectGroup => ({
      subject: normalizePlanSubject(subjectGroup?.subject, 'general'),
      items: (Array.isArray(subjectGroup?.items) ? subjectGroup.items : [])
        .map(item => ({
          title: String(item?.title || '').trim(),
          content: String(item?.content || '').trim(),
          assignment_type: String(item?.assignment_type || 'written').trim() || 'written'
        }))
        .filter(item => item.title || item.content)
    }))
    .filter(subjectGroup => subjectGroup.items.length);

  if (!userId) {
    return res.status(400).json({ success: false, error: '用户无效' });
  }

  if (!normalizedSubjects.length) {
    return res.status(400).json({ success: false, error: '请至少添加一条作业' });
  }

  try {
    const result = await transaction(async ({ get, all, run }) => {
      const student = await get(
        "SELECT id FROM users WHERE id = ? AND role = 'student'",
        [userId]
      );
      if (!student) {
        const error = new Error('学生账号不存在');
        error.status = 404;
        throw error;
      }

      const createdIds = [];
      for (const subjectGroup of normalizedSubjects) {
        for (const item of subjectGroup.items) {
          const groupKey = buildPlanGroupKey({
            date: targetDate,
            subject: subjectGroup.subject,
            title: item.title,
            content: item.content
          });
          const insert = await run(
            `INSERT INTO daily_assignment_plans (
               user_id, date, source_submission_id, subject, title, content,
               assignment_type, status, group_key, sync_key, completion_mode, updated_at
             )
             VALUES (?, ?, NULL, ?, ?, ?, ?, 'confirmed', ?, ?, 'confirmed', CURRENT_TIMESTAMP)`,
            [
              userId,
              targetDate,
              subjectGroup.subject,
              item.title,
              item.content,
              item.assignment_type,
              groupKey,
              randomUUID()
            ]
          );
          createdIds.push(insert.lastID);
        }
      }

      return all(
        `SELECT *
         FROM daily_assignment_plans
         WHERE id IN (${createdIds.map(() => '?').join(',')})
         ORDER BY subject, id`,
        createdIds
      );
    });

    await syncHomeworkDayToMirrorUsersSafely(userId, targetDate);

    res.json({
      success: true,
      data: {
        count: result.length,
        plans: result,
        message: '作业已添加'
      }
    });
  } catch (error) {
    console.error('create homework plan failed:', error);
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '添加作业失败' });
  }
});

router.patch('/plans/:planId', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const planId = parsePositiveInt(req.params.planId);
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : null;
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : null;
  const status = typeof req.body?.status === 'string' ? req.body.status.trim() : null;
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : null;
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : null;

  if (!planId) {
    return res.status(400).json({ success: false, error: 'planId 鏃犳晥' });
  }

  if (subject !== null && !normalizePlanSubject(subject, null)) {
    return res.status(400).json({ success: false, error: '学科无效' });
  }

  try {
    let sourceUserId = null;
    let targetDate = null;
    const result = await transaction(async ({ get, all, run }) => {
      const plan = await get('SELECT * FROM daily_assignment_plans WHERE id = ?', [planId]);
      if (!plan) {
        const error = new Error('作业计划不存在');
        error.status = 404;
        throw error;
      }

      const currentGroupKey = plan.group_key || buildPlanGroupKey(plan);
      sourceUserId = plan.user_id;
      targetDate = plan.date;
      const updatedTitle = title || plan.title || '';
      const updatedContent = content !== null ? content : (plan.content || '');
      const updatedSubject = subject !== null ? normalizePlanSubject(subject, plan.subject || 'general') : (plan.subject || 'general');
      const updatedStatus = ['pending', 'confirmed', 'completed'].includes(status) ? status : plan.status || 'pending';
      const nextGroupKey = buildPlanGroupKey({
        date: plan.date,
        subject: updatedSubject,
        title: updatedTitle,
        content: updatedContent
      });
      const updateTargets = await all(
        `SELECT id
         FROM daily_assignment_plans
         WHERE user_id = ? AND date = ? AND group_key = ?`,
        [plan.user_id, plan.date, currentGroupKey]
      );
      const targetIds = updateTargets.length ? updateTargets.map(row => row.id) : [plan.id];
      for (const targetId of targetIds) {
        await run(
          `UPDATE daily_assignment_plans
           SET subject = ?, title = ?, content = ?, status = ?, group_key = ?, completion_mode = CASE WHEN ? = 'completed' AND completion_mode = 'manual' THEN 'manual' ELSE completion_mode END,
               manual_completed_note = CASE WHEN ? = 'completed' THEN COALESCE(?, manual_completed_note) ELSE manual_completed_note END,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [updatedSubject, updatedTitle, updatedContent, updatedStatus, nextGroupKey, updatedStatus, updatedStatus, note, targetId]
        );

        if (updatedStatus === 'completed') {
          await run(
            `UPDATE daily_assignment_plans
             SET manual_completed_at = COALESCE(manual_completed_at, CURRENT_TIMESTAMP),
                 manual_completed_by = COALESCE(manual_completed_by, ?),
                 manual_completed_note = COALESCE(?, manual_completed_note),
                 completion_mode = 'manual',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            [req.user.id, note, targetId]
          );
        }
      }

      return all(
        `SELECT *
         FROM daily_assignment_plans
         WHERE user_id = ? AND date = ? AND group_key = ?
         ORDER BY id`,
        [plan.user_id, plan.date, nextGroupKey]
      );
    });

    await syncHomeworkDayToMirrorUsersSafely(sourceUserId, targetDate);

    res.json({
      success: true,
      data: {
        count: result.length,
        plans: result,
        message: '作业信息已更新'
      }
    });
  } catch (error) {
    console.error('update homework plan failed:', error);
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '鏇存柊浣滀笟澶辫触' });
  }
});

router.delete('/plans/:planId', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const planId = parsePositiveInt(req.params.planId);
  if (!planId) {
    return res.status(400).json({ success: false, error: 'planId 无效' });
  }

  try {
    let sourceUserId = null;
    let targetDate = null;
    let deletedCount = 0;
    await transaction(async ({ get, all, run }) => {
      const plan = await get('SELECT * FROM daily_assignment_plans WHERE id = ?', [planId]);
      if (!plan) {
        const error = new Error('作业计划不存在');
        error.status = 404;
        throw error;
      }

      const groupKey = plan.group_key || buildPlanGroupKey(plan);
      sourceUserId = plan.user_id;
      targetDate = plan.date;

      const targets = await all(
        `SELECT id
         FROM daily_assignment_plans
         WHERE user_id = ? AND date = ? AND group_key = ?`,
        [plan.user_id, plan.date, groupKey]
      );
      const targetIds = targets.length ? targets.map(row => row.id) : [plan.id];
      const placeholders = targetIds.map(() => '?').join(',');

      const linkedSubmission = await get(
        `SELECT hs.id
         FROM homework_submissions hs
         LEFT JOIN homework_submission_images hsi ON hsi.submission_id = hs.id
         WHERE hs.user_id = ?
           AND hs.submission_type = 'written_homework'
           AND (
             hs.plan_id IN (${placeholders})
             OR hsi.plan_id IN (${placeholders})
           )
         LIMIT 1`,
        [plan.user_id, ...targetIds, ...targetIds]
      );

      if (linkedSubmission) {
        const error = new Error('这项作业已有完成记录，请先删除相关完成作业图片');
        error.status = 409;
        throw error;
      }

      const result = await run(
        `DELETE FROM daily_assignment_plans
         WHERE id IN (${placeholders})`,
        targetIds
      );
      deletedCount = result.changes || targetIds.length;
    });

    await syncHomeworkDayToMirrorUsersSafely(sourceUserId, targetDate);

    res.json({
      success: true,
      data: {
        count: deletedCount,
        message: '作业已删除'
      }
    });
  } catch (error) {
    console.error('delete homework plan failed:', error);
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '删除作业失败' });
  }
});

router.post('/plans/:planId/complete', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const planId = parsePositiveInt(req.params.planId);
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

  if (!planId) {
    return res.status(400).json({ success: false, error: 'planId 鏃犳晥' });
  }

  try {
    let sourceUserId = null;
    let targetDate = null;
    const result = await transaction(async ({ get, all, run }) => {
      const plan = await get('SELECT * FROM daily_assignment_plans WHERE id = ?', [planId]);
      if (!plan) {
        const error = new Error('作业计划不存在');
        error.status = 404;
        throw error;
      }

      const groupKey = plan.group_key || buildPlanGroupKey(plan);
      sourceUserId = plan.user_id;
      targetDate = plan.date;
      const targets = await all(
        `SELECT id
         FROM daily_assignment_plans
         WHERE user_id = ? AND date = ? AND group_key = ?`,
        [plan.user_id, plan.date, groupKey]
      );
      const targetIds = targets.length ? targets.map(row => row.id) : [plan.id];

      for (const targetId of targetIds) {
        await run(
          `UPDATE daily_assignment_plans
           SET status = 'completed',
               completion_mode = 'manual',
               manual_completed_at = CURRENT_TIMESTAMP,
               manual_completed_by = ?,
               manual_completed_note = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [req.user.id, note || null, targetId]
        );
      }

      return all(
        `SELECT *
         FROM daily_assignment_plans
         WHERE user_id = ? AND date = ? AND group_key = ?
         ORDER BY id`,
        [plan.user_id, plan.date, groupKey]
      );
    });

    await syncHomeworkDayToMirrorUsersSafely(sourceUserId, targetDate);

    res.json({
      success: true,
      data: {
        count: result.length,
        plans: result,
        message: '作业已手动标记完成'
      }
    });
  } catch (error) {
    console.error('manual complete homework plan failed:', error);
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '鏍囪瀹屾垚澶辫触' });
  }
});

router.get('/management', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const requestedUserId = parsePositiveInt(req.query.user_id);
  if (!requestedUserId) {
    return res.status(400).json({ success: false, error: 'user_id 鏃犳晥' });
  }

  const targetDate = normalizeViewDate(req.query.date);

  try {
    const student = await get(
      "SELECT id, username, nickname FROM users WHERE id = ? AND role = 'student'",
      [requestedUserId]
    );
    if (!student) {
      return res.status(404).json({ success: false, error: '目标学生不存在' });
    }

    const [plans, submissionRows, assignmentRows] = await Promise.all([
      all(
        `SELECT *
         FROM daily_assignment_plans
         WHERE user_id = ? AND date = ?
         ORDER BY subject, id`,
        [requestedUserId, targetDate]
      ),
      all(
        `SELECT hs.*, dap.id AS plan_id, dap.group_key AS plan_group_key, dap.title AS plan_title, dap.content AS plan_content, dap.status AS plan_status,
                COALESCE(u.nickname, u.username) AS student_name
         FROM homework_submissions hs
         LEFT JOIN daily_assignment_plans dap
           ON COALESCE(hs.plan_id, json_extract(hs.parsed_result, '$.matched_plan_id')) = dap.id
         LEFT JOIN users u ON u.id = hs.user_id
         WHERE hs.user_id = ?
           AND hs.submission_type = 'written_homework'
           AND date(COALESCE(json_extract(hs.parsed_result, '$.date'), hs.created_at)) = date(?)
         ORDER BY hs.created_at DESC, hs.id DESC`,
        [requestedUserId, targetDate]
      ),
      all(
        `SELECT hs.*, COALESCE(u.nickname, u.username) AS student_name
         FROM homework_submissions hs
         LEFT JOIN users u ON u.id = hs.user_id
         WHERE hs.user_id = ?
           AND hs.submission_type = 'assignment_book'
           AND date(COALESCE(json_extract(hs.parsed_result, '$.date'), hs.created_at)) = date(?)
         ORDER BY hs.created_at DESC, hs.id DESC`,
        [requestedUserId, targetDate]
      )
    ]);
    const { assignmentBooks, pendingConfirmations } = buildAssignmentBookCollections(assignmentRows, plans);
    const submissions = annotateSubmissionSources(await hydrateSubmissionsWithImages(submissionRows.map(formatSubmissionRow)));
    const submissionImages = submissions.flatMap(item => item.image_items || []);
    const groups = groupSubmissionsByPlan({ plans, submissions, submissionImages });

    const wrongQuestionIdMap = new Map();
    for (const submission of submissions) {
      const parsed = submission.parsed_result || {};
      const generatedIds = Array.isArray(parsed.generated_wrong_question_ids) ? parsed.generated_wrong_question_ids : [];
      for (const wrongId of generatedIds) {
        if (!wrongQuestionIdMap.has(wrongId)) {
          wrongQuestionIdMap.set(wrongId, []);
        }
        wrongQuestionIdMap.get(wrongId).push({
          submission_id: submission.id,
          plan_id: submission.plan_id,
          plan_title: submission.plan_title,
          source_type: submission.source_type,
          source_label: submission.source_label
        });
      }
    }

    const wrongQuestionIds = Array.from(wrongQuestionIdMap.keys());
    const wrongQuestions = wrongQuestionIds.length
      ? await all(
          `SELECT *
           FROM wrong_questions
           WHERE user_id = ?
             AND id IN (${wrongQuestionIds.map(() => '?').join(',')})
           ORDER BY created_at DESC, id DESC`,
          [requestedUserId, ...wrongQuestionIds]
        )
      : [];

    const formattedWrongQuestions = wrongQuestions.map(item => ({
      id: item.id,
      user_id: item.user_id,
      subject: item.subject,
      question_text: item.question_text,
      answer: item.answer,
      wrong_answer: item.wrong_answer,
      error_type: item.error_type,
      analysis: item.analysis,
      difficulty: item.difficulty,
      mastery: item.mastery,
      review_count: item.review_count,
      correct_count: item.correct_count,
      next_review_date: item.next_review_date,
      created_at: item.created_at,
      source_type: 'uploaded_homework',
      source_label: '鏉ヨ嚜涓婁紶浣滀笟',
      source_submissions: wrongQuestionIdMap.get(item.id) || []
    }));

    res.json({
      success: true,
      data: {
        user_id: requestedUserId,
        date: targetDate,
        student,
        summary: buildManagementSummary({
          assignmentBooks,
          pendingConfirmations,
          plans,
          submissions,
          wrongQuestions: formattedWrongQuestions
        }),
        assignment_books: assignmentBooks,
        pending_confirmations: pendingConfirmations,
        plans,
        submissions,
        groups,
        wrong_questions: formattedWrongQuestions
      }
    });
  } catch (error) {
    console.error('get homework ai management failed:', error);
    res.status(500).json({ success: false, error: '鑾峰彇浣滀笟绠＄悊鏁版嵁澶辫触' });
  }
});

router.post('/:planId/submit-images', authMiddleware, async (req, res) => {
  const planId = parsePositiveInt(req.params.planId);
  const { image_urls = [], note, submitted_date } = req.body || {};

  if (!planId) {
    return res.status(400).json({ success: false, error: 'planId 鏃犳晥' });
  }
  if (!Array.isArray(image_urls) || image_urls.length === 0) {
    return res.status(400).json({ success: false, error: 'image_urls 涓嶈兘涓虹┖' });
  }

  try {
    let sourceUserId = null;
    let targetDate = null;
    const result = await transaction(async ({ get, run }) => {
      const plan = await get('SELECT * FROM daily_assignment_plans WHERE id = ?', [planId]);
      if (!plan) {
        const error = new Error('作业计划不存在');
        error.status = 404;
        throw error;
      }

      if (req.user.role === 'student' && plan.user_id !== req.user.id) {
        const error = new Error('鏉冮檺涓嶈冻');
        error.status = 403;
        throw error;
      }

      const groupKey = plan.group_key || buildPlanGroupKey(plan);
      const submissionDate = /^\d{4}-\d{2}-\d{2}$/.test(String(submitted_date || '').trim())
        ? String(submitted_date).trim()
        : new Date().toISOString().split('T')[0];
      sourceUserId = plan.user_id;
      targetDate = submissionDate;
      const insert = await run(
        `INSERT INTO homework_submissions (homework_id, user_id, plan_id, subject, submission_type, image_urls, raw_ai_result, parsed_result, completion_status, grading_status, feedback, updated_at)
         VALUES (NULL, ?, ?, ?, 'written_homework', ?, ?, ?, 'completed', 'pending', ?, CURRENT_TIMESTAMP)`,
        [
          plan.user_id,
          plan.id,
          plan.subject,
          JSON.stringify(image_urls),
          JSON.stringify({ provider: 'mock-vision', mode: 'written-homework-submit', note: note || null }),
          JSON.stringify({ completion_status: 'completed', matched_plan_id: plan.id, confidence: 0.82, date: submissionDate }),
          '系统判断作业图片已覆盖当前作业要求',
        ]
      );

      await run(`UPDATE daily_assignment_plans SET status = 'completed', completion_mode = 'auto', group_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [groupKey, planId]);

      for (const [index, imageUrl] of image_urls.entries()) {
        await run(
          `INSERT INTO homework_submission_images (submission_id, image_index, image_url, plan_id)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(submission_id, image_index) DO UPDATE SET image_url = excluded.image_url, plan_id = excluded.plan_id`,
          [insert.lastID, index, imageUrl, plan.id]
        );
      }

      return {
        submission_id: insert.lastID,
        plan_id: plan.id,
        subject: plan.subject || 'general',
        plan_title: plan.title || null,
        completion_status: 'completed',
        confidence: 0.82,
        message: '\u4f5c\u4e1a\u56fe\u7247\u5df2\u6536\u5230\uff0c\u5df2\u6807\u8bb0\u4e3a\u5b8c\u6210'
      };
    });

    await syncHomeworkDayToMirrorUsersSafely(sourceUserId, targetDate);

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('submit homework images failed:', error);
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '鎻愪氦澶辫触' });
  }
});

router.post('/submissions/:submissionId/attach-images', authMiddleware, async (req, res) => {
  const submissionId = parsePositiveInt(req.params.submissionId);
  const planId = parsePositiveInt(req.body?.plan_id);
  const imageIndicesRaw = req.body?.image_indices;
  const imageIndex = parseNonNegativeInt(req.body?.image_index);

  if (!submissionId || !planId) {
    return res.status(400).json({ success: false, error: 'submissionId 鎴?plan_id 鏃犳晥' });
  }

  const imageIndices = Array.isArray(imageIndicesRaw)
    ? imageIndicesRaw.map(value => parseNonNegativeInt(value)).filter(value => value !== null)
    : (imageIndex !== null ? [imageIndex] : []);

  try {
    let sourceUserId = null;
    let targetDate = null;
    const result = await transaction(async ({ get, all, run }) => {
      const submission = await get('SELECT * FROM homework_submissions WHERE id = ?', [submissionId]);
      if (!submission) {
        const error = new Error('提交记录不存在');
        error.status = 404;
        throw error;
      }

      if (!canAccessStudentData(req, submission.user_id)) {
        const error = new Error('鏉冮檺涓嶈冻');
        error.status = 403;
        throw error;
      }

      const plan = await get('SELECT * FROM daily_assignment_plans WHERE id = ?', [planId]);
      if (!plan) {
        const error = new Error('作业计划不存在');
        error.status = 404;
        throw error;
      }
      if (plan.user_id !== submission.user_id) {
        const error = new Error('浣滀笟涓庢彁浜や笉灞炰簬鍚屼竴瀛︾敓');
        error.status = 400;
        throw error;
      }

      sourceUserId = submission.user_id;
      targetDate = plan.date;

      const imageUrls = safeParseArray(submission.image_urls);
      const targetIndices = imageIndices.length ? imageIndices : imageUrls.map((_, index) => index);
      const existingImageRows = await all(
        `SELECT image_index, plan_id
         FROM homework_submission_images
         WHERE submission_id = ?`,
        [submissionId]
      );
      const previousPlanIds = new Set(
        existingImageRows
          .filter(row => targetIndices.includes(row.image_index))
          .map(row => parsePositiveInt(row.plan_id))
          .filter(Boolean)
      );
      for (const index of targetIndices) {
        const url = imageUrls[index];
        if (!url) continue;
        await run(
          `INSERT INTO homework_submission_images (submission_id, image_index, image_url, plan_id)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(submission_id, image_index) DO UPDATE SET image_url = excluded.image_url, plan_id = excluded.plan_id`,
          [submissionId, index, url, planId]
        );
      }

      const updatedImageRows = await all(
        `SELECT image_index, plan_id
         FROM homework_submission_images
         WHERE submission_id = ?
         ORDER BY image_index, id`,
        [submissionId]
      );
      const distinctPlanIds = [...new Set(updatedImageRows.map(row => parsePositiveInt(row.plan_id)).filter(Boolean))];
      const nextPlanId = distinctPlanIds.length === 1 ? distinctPlanIds[0] : null;
      const previousParsedResult = safeJsonParse(submission.parsed_result, {}) || {};
      const nextParsedResult = {
        ...previousParsedResult,
        matched_plan_id: nextPlanId
      };

      await run(
        'UPDATE homework_submissions SET plan_id = ?, parsed_result = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [nextPlanId, JSON.stringify(nextParsedResult), submissionId]
      );

      const affectedPlanIds = [...new Set([...previousPlanIds, planId])];
      const affectedPlans = affectedPlanIds.length
        ? await all(
            `SELECT id, group_key, date, subject, title, content
             FROM daily_assignment_plans
             WHERE id IN (${affectedPlanIds.map(() => '?').join(',')})`,
            affectedPlanIds
          )
        : [];
      const affectedGroupKeys = [...new Set(
        affectedPlans
          .map(item => item.group_key || buildPlanGroupKey(item))
          .filter(Boolean)
      )];
      await syncPlanGroupsStatus({ all, run }, submission.user_id, plan.date, affectedGroupKeys);

      return {
        submission_id: submissionId,
        plan_id: nextPlanId,
        image_indices: targetIndices,
        affected_group_keys: affectedGroupKeys
      };
    });

    await syncHomeworkDayToMirrorUsersSafely(sourceUserId, targetDate);

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('attach homework submission images failed:', error);
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '鍏宠仈鍥剧墖澶辫触' });
  }
});

router.delete('/submissions/:submissionId/images/:imageIndex', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const submissionId = parsePositiveInt(req.params.submissionId);
  const imageIndex = parseNonNegativeInt(req.params.imageIndex);

  if (!submissionId || imageIndex === null) {
    return res.status(400).json({ success: false, error: 'submissionId 鎴?imageIndex 鏃犳晥' });
  }

  try {
    let sourceUserId = null;
    let targetDate = null;
    const result = await transaction(async ({ get, all, run }) => {
      const submission = await get('SELECT * FROM homework_submissions WHERE id = ?', [submissionId]);
      if (!submission) {
        const error = new Error('提交记录不存在');
        error.status = 404;
        throw error;
      }

      sourceUserId = submission.user_id;
      targetDate = extractSubmissionDate(submission);
      const parsedSubmissionImages = safeJsonParse(submission.image_urls, []);
      const submissionImageUrls = Array.isArray(parsedSubmissionImages) ? parsedSubmissionImages : [];

      const imageRow = await get(
        `SELECT id, submission_id, image_index, image_url, plan_id
         FROM homework_submission_images
         WHERE submission_id = ? AND image_index = ?`,
        [submissionId, imageIndex]
      );
      const fallbackImageUrl = submissionImageUrls[imageIndex] || null;

      if (!imageRow && !fallbackImageUrl) {
          const error = new Error('要删除的图片不存在');
        error.status = 404;
        throw error;
      }

      if (imageRow) {
        await run(
          'DELETE FROM homework_submission_images WHERE submission_id = ? AND image_index = ?',
          [submissionId, imageIndex]
        );
      }

      const remainingImageRows = await all(
        `SELECT image_index, image_url, plan_id
         FROM homework_submission_images
         WHERE submission_id = ?
         ORDER BY image_index, id`,
        [submissionId]
      );
      const remainingSubmissionImageUrls = submissionImageUrls.filter((_, index) => index !== imageIndex);
      if (remainingImageRows.length) {
        for (let nextIndex = 0; nextIndex < remainingImageRows.length; nextIndex += 1) {
          const row = remainingImageRows[nextIndex];
          if (row.image_index !== nextIndex) {
            await run(
              'UPDATE homework_submission_images SET image_index = ? WHERE submission_id = ? AND image_index = ?',
              [nextIndex, submissionId, row.image_index]
            );
            row.image_index = nextIndex;
          }
        }
      }

      const previousParsedResult = safeJsonParse(submission.parsed_result, {}) || {};
      const affectedPlanIds = new Set(
        [
          parsePositiveInt(submission.plan_id),
          parsePositiveInt(previousParsedResult.matched_plan_id),
          parsePositiveInt(imageRow?.plan_id)
        ].filter(Boolean)
      );

      const remainingImageUrls = remainingImageRows.length
        ? remainingImageRows.map(row => row.image_url).filter(Boolean)
        : remainingSubmissionImageUrls;

      if (!remainingImageUrls.length) {
        await run('DELETE FROM point_transactions WHERE related_id = ?', [submissionId]);
        await run('DELETE FROM homework_submissions WHERE id = ?', [submissionId]);
      } else {
        const distinctPlanIds = [...new Set(remainingImageRows.map(row => parsePositiveInt(row.plan_id)).filter(Boolean))];
        const nextPlanId = distinctPlanIds.length === 1 ? distinctPlanIds[0] : null;
        if (nextPlanId) {
          affectedPlanIds.add(nextPlanId);
        }
        await run(
          'UPDATE homework_submissions SET image_urls = ?, plan_id = ?, parsed_result = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [
            JSON.stringify(remainingImageUrls),
            nextPlanId,
            JSON.stringify({
              ...previousParsedResult,
              matched_plan_id: nextPlanId
            }),
            submissionId
          ]
        );
      }

      const affectedPlans = affectedPlanIds.size
        ? await all(
            `SELECT id, group_key, date, subject, title, content
             FROM daily_assignment_plans
             WHERE id IN (${[...affectedPlanIds].map(() => '?').join(',')})`,
            [...affectedPlanIds]
          )
        : [];
      const affectedGroupKeys = [...new Set(
        affectedPlans
          .map(item => item.group_key || buildPlanGroupKey(item))
          .filter(Boolean)
      )];

      if (affectedGroupKeys.length) {
        await syncPlanGroupsStatus({ all, run }, submission.user_id, targetDate, affectedGroupKeys);
      }

      return {
        submission_id: submissionId,
        removed_image_index: imageIndex,
        removed_image_url: imageRow?.image_url || fallbackImageUrl,
        removed_submission: remainingImageUrls.length === 0,
        remaining_image_count: remainingImageUrls.length,
        affected_group_keys: affectedGroupKeys
      };
    });

    await syncHomeworkDayToMirrorUsersSafely(sourceUserId, targetDate);

    res.json({ success: true, data: result });
  } catch (error) {
    console.error('delete homework submission image failed:', error);
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '鍒犻櫎鍥剧墖澶辫触' });
  }
});

router.get('/submissions', authMiddleware, async (req, res) => {
  const requestedUserId = parsePositiveInt(req.query.user_id);
  const targetUserId = (requestedUserId && (req.user.role === 'parent' || req.user.role === 'admin')) ? requestedUserId : req.user.id;
  const date = normalizeViewDate(req.query.date);

  try {
    const [plans, rows] = await Promise.all([
      all(
        `SELECT *
         FROM daily_assignment_plans
         WHERE user_id = ? AND date = ?
         ORDER BY subject, id`,
        [targetUserId, date]
      ),
      all(
        `SELECT hs.*, dap.id AS plan_id, dap.group_key AS plan_group_key, dap.title AS plan_title, dap.content AS plan_content, dap.status AS plan_status,
                COALESCE(u.nickname, u.username) AS student_name
         FROM homework_submissions hs
         LEFT JOIN daily_assignment_plans dap
           ON COALESCE(hs.plan_id, json_extract(hs.parsed_result, '$.matched_plan_id')) = dap.id
         LEFT JOIN users u ON u.id = hs.user_id
         WHERE hs.user_id = ?
           AND date(COALESCE(json_extract(hs.parsed_result, '$.date'), hs.created_at)) = date(?)
           AND hs.submission_type = 'written_homework'
         ORDER BY hs.created_at DESC, hs.id DESC`,
        [targetUserId, date]
      )
    ]);

    const submissions = await hydrateSubmissionsWithImages(rows.map(formatSubmissionRow));
    const groups = groupSubmissionsByPlan({ plans, submissions, submissionImages: submissions.flatMap(item => item.image_items || []) });
    res.json({ success: true, data: { date, count: submissions.length, plans, submissions, groups } });
  } catch (error) {
    console.error('list homework ai submissions failed:', error);
    res.status(500).json({ success: false, error: '鑾峰彇鎻愪氦璁板綍澶辫触' });
  }
});

router.get('/submissions/:submissionId/report', authMiddleware, async (req, res) => {
  const submissionId = parsePositiveInt(req.params.submissionId);
  if (!submissionId) {
    return res.status(400).json({ success: false, error: 'submissionId 鏃犳晥' });
  }

  try {
    const row = await get(
      `SELECT hs.*, dap.id AS plan_id, dap.group_key AS plan_group_key, dap.title AS plan_title, dap.content AS plan_content, dap.status AS plan_status,
              COALESCE(u.nickname, u.username) AS student_name
       FROM homework_submissions hs
       LEFT JOIN daily_assignment_plans dap
         ON COALESCE(hs.plan_id, json_extract(hs.parsed_result, '$.matched_plan_id')) = dap.id
       LEFT JOIN users u ON u.id = hs.user_id
       WHERE hs.id = ?`,
      [submissionId]
    );

    if (!row) {
      return res.status(404).json({ success: false, error: '提交记录不存在' });
    }
    if (req.user.role === 'student' && row.user_id !== req.user.id) {
      return res.status(403).json({ success: false, error: '鏉冮檺涓嶈冻' });
    }

    const hydrated = await hydrateSubmissionsWithImages([formatSubmissionRow(row)]);
    res.json({ success: true, data: hydrated[0] });
  } catch (error) {
    console.error('get homework ai report failed:', error);
    res.status(500).json({ success: false, error: '鑾峰彇鎻愪氦鎶ュ憡澶辫触' });
  }
});

router.post('/submissions/:submissionId/grade', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const submissionId = parsePositiveInt(req.params.submissionId);
  const { note, grant_reward = true } = req.body || {};
  if (!submissionId) {
    return res.status(400).json({ success: false, error: 'submissionId 鏃犳晥' });
  }

  try {
    const submission = await get(
      `SELECT hs.*, dap.id AS plan_id, dap.title AS plan_title, dap.content AS plan_content, dap.status AS plan_status
       FROM homework_submissions hs
       LEFT JOIN daily_assignment_plans dap
         ON COALESCE(hs.plan_id, json_extract(hs.parsed_result, '$.matched_plan_id')) = dap.id
       WHERE hs.id = ?`,
      [submissionId]
    );

    if (!submission) {
      return res.status(404).json({ success: false, error: '提交记录不存在' });
    }
    if (submission.submission_type !== 'written_homework') {
      return res.status(400).json({ success: false, error: '当前仅支持书面作业批改' });
    }

    const imageUrls = safeJsonParse(submission.image_urls, []);
    const ai = await gradeWrittenHomework({
      subject: submission.subject || 'general',
      imageUrls,
      planTitle: submission.plan_title,
      planContent: submission.plan_content,
      note
    });
    const isRealAiMode = ai.mode === 'ai' || ai.mode === 'openclaw';

    const gradeScore = Math.round(ai.result.grading?.score ?? 0);
    const reward = buildRewardFromScore(gradeScore);
    const shouldGrantReward = grant_reward !== false;

    const data = await transaction(async ({ get, run }) => {
      const previousParsed = safeJsonParse(submission.parsed_result, {}) || {};
      const previousGrading = previousParsed.grading_result || null;
      const previousRewardGranted = Boolean(previousParsed.reward_granted);
      const previousWrongIds = Array.isArray(previousParsed.generated_wrong_question_ids) ? previousParsed.generated_wrong_question_ids : [];

      const generatedWrongQuestionIds = [];
      if ((!previousGrading || previousWrongIds.length === 0) && Array.isArray(ai.result.wrong_questions)) {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        for (const [index, wrong] of ai.result.wrong_questions.entries()) {
          const normalized = normalizeWrongQuestion(submission.subject, wrong, index);
          const insert = await run(
            `INSERT INTO wrong_questions (user_id, subject, question_text, answer, wrong_answer, error_type, analysis, difficulty, next_review_date, review_schedule)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              submission.user_id,
              normalized.subject,
              normalized.question_number ? `${normalized.question_number}锝?{normalized.question_text}` : normalized.question_text,
              normalized.answer,
              normalized.wrong_answer,
              normalized.error_type,
              `${normalized.analysis}${normalized.knowledge_point ? `锝滅煡璇嗙偣锛?{normalized.knowledge_point}` : ''}`,
              normalized.difficulty,
              tomorrow.toISOString().split('T')[0],
              JSON.stringify([
                { date: tomorrow.toISOString().split('T')[0], interval: 1 },
                { date: tomorrow.toISOString().split('T')[0], interval: 3 }
              ])
            ]
          );
          generatedWrongQuestionIds.push(insert.lastID);
        }
      }

      let rewardGranted = previousRewardGranted;
      let rewardGrantedPoints = previousParsed.reward_granted_points || 0;
      if (reward && !previousRewardGranted && shouldGrantReward) {
        await run(
          'UPDATE users SET current_points = current_points + ?, total_points = total_points + ? WHERE id = ?',
          [reward.points, reward.points, submission.user_id]
        );
        await run(
          'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id) VALUES (?, ?, ?, ?, ?)',
          [submission.user_id, reward.points, 'bonus', reward.reason, submissionId]
        );
        rewardGranted = true;
        rewardGrantedPoints = reward.points;
      }

      await run(
        'UPDATE homework_submissions SET raw_ai_result = ?, parsed_result = ?, completion_status = ?, grading_status = ?, score = ?, feedback = ? WHERE id = ?',
        [
          JSON.stringify({ ...(safeJsonParse(submission.raw_ai_result, {}) || {}), grading: ai.raw }),
          JSON.stringify({
            ...previousParsed,
            grading_result: ai.result,
            generated_wrong_question_ids: previousWrongIds.length ? previousWrongIds : generatedWrongQuestionIds,
            reward_granted: rewardGranted,
            reward_granted_points: rewardGrantedPoints,
            reward_snapshot: reward || null
          }),
          ai.result.completion_status || submission.completion_status || 'completed',
          'graded',
          gradeScore,
          ai.result.feedback || submission.feedback || '',
          submissionId
        ]
      );

      const updated = await get('SELECT * FROM homework_submissions WHERE id = ?', [submissionId]);
      return {
        submission: formatSubmissionRow(updated),
        generated_wrong_question_ids: previousWrongIds.length ? previousWrongIds : generatedWrongQuestionIds,
        reward_granted: rewardGranted,
        reward_granted_points: rewardGrantedPoints,
        reward_snapshot: reward || null
      };
    });

    await syncHomeworkDayToMirrorUsersSafely(submission.user_id, extractSubmissionDate(submission));

    const newAchievements = await checkAchievements(submission.user_id);

    res.json({
      success: true,
      data: {
        ...data.submission,
        grading_mode: ai.mode,
        grading_result: ai.result,
        generated_wrong_question_ids: data.generated_wrong_question_ids,
        reward_granted: data.reward_granted,
        reward_granted_points: data.reward_granted_points,
        reward_snapshot: data.reward_snapshot,
        new_achievements: newAchievements,
          message: isRealAiMode ? 'AI 批改完成' : '已使用 mock 批改结果生成结构化报告'
      }
    });
  } catch (error) {
    console.error('grade written homework failed:', error);
    res.status(500).json({ success: false, error: 'AI 鎵规敼澶辫触' });
  }
});

router.post('/submissions/:submissionId/review', authMiddleware, async (req, res) => {
  if (!ensureParent(req, res)) return;

  const submissionId = parsePositiveInt(req.params.submissionId);
  const { score = null, feedback = '', grading_status = 'reviewed' } = req.body || {};
  const normalizedStatus = ['pending', 'reviewed', 'graded'].includes(grading_status) ? grading_status : null;
  const normalizedScore = score === null || score === '' ? null : parseInt(score, 10);

  if (!submissionId) {
    return res.status(400).json({ success: false, error: 'submissionId 鏃犳晥' });
  }
  if (!normalizedStatus) {
    return res.status(400).json({ success: false, error: 'grading_status 鏃犳晥' });
  }
  if (normalizedScore !== null && (!Number.isInteger(normalizedScore) || normalizedScore < 0 || normalizedScore > 100)) {
    return res.status(400).json({ success: false, error: 'score 必须是 0-100 的整数' });
  }

  try {
    let sourceUserId = null;
    let targetDate = null;
    const data = await transaction(async ({ get, run }) => {
      const existing = await get('SELECT * FROM homework_submissions WHERE id = ?', [submissionId]);
      if (!existing) {
        const error = new Error('提交记录不存在');
        error.status = 404;
        throw error;
      }

      sourceUserId = existing.user_id;
      targetDate = extractSubmissionDate(existing);

      const parsedResult = safeJsonParse(existing.parsed_result, {}) || {};
      if (parsedResult.grading_result && normalizedScore !== null) {
        parsedResult.grading_result = {
          ...parsedResult.grading_result,
          grading: {
            ...(parsedResult.grading_result.grading || {}),
            score: normalizedScore
          },
          feedback: feedback || parsedResult.grading_result.feedback || ''
        };
      }

      await run(
        'UPDATE homework_submissions SET score = ?, feedback = ?, grading_status = ?, parsed_result = ? WHERE id = ?',
        [normalizedScore, feedback || existing.feedback || '', normalizedStatus, JSON.stringify(parsedResult), submissionId]
      );

      const updated = await get('SELECT * FROM homework_submissions WHERE id = ?', [submissionId]);
      return formatSubmissionRow(updated);
    });

    await syncHomeworkDayToMirrorUsersSafely(sourceUserId, targetDate);

    res.json({ success: true, data: { ...data, message: '提交记录已更新' } });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.status ? error.message : '鏇存柊澶辫触' });
  }
});

module.exports = router;
