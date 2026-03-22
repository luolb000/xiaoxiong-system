const fs = require('fs/promises');
const { resolveImageInputs } = require('../src/services/imageInput');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, options);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, ok: res.ok, body };
}

function assert(condition, message, detail) {
  if (!condition) {
    const error = new Error(message);
    error.detail = detail;
    throw error;
  }
}

async function login(username, password) {
  const res = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  assert(res.ok && res.body?.success, `登录失败: ${username}`, res.body);
  return res.body.data.token;
}

async function ensureUser(username, password, role) {
  const loginRes = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });

  if (loginRes.ok && loginRes.body?.success) {
    return loginRes.body.data.token;
  }

  const registerRes = await request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, role, nickname: username })
  });

  assert(registerRes.ok && registerRes.body?.success, `创建测试用户失败: ${username}`, registerRes.body);
  return registerRes.body.data.token;
}

async function authed(path, token, options = {}) {
  return request(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
}

async function main() {
  console.log(`Smoke test base: ${BASE}`);

  const health = await request('/api/health');
  assert(health.ok && health.body?.status === 'ok', '健康检查失败', health.body);
  console.log('✓ health');

  const student = await ensureUser('xiaoxiong_test', '123456', 'student');
  const parent = await ensureUser('parent_test', '123456', 'parent');
  console.log('✓ login');

  const me = await authed('/api/auth/me', student);
  assert(me.ok && me.body?.data?.id, '获取学生信息失败', me.body);
  const studentId = me.body.data.id;

  const pointsBefore = await authed('/api/points/balance', student);
  assert(pointsBefore.ok, '获取初始积分失败', pointsBefore.body);
  const beforeCurrent = pointsBefore.body.data.current_points;
  const beforeTotal = pointsBefore.body.data.total_points;
  console.log('✓ points balance');

  const rewards = await authed('/api/rewards', student);
  assert(rewards.ok && Array.isArray(rewards.body?.data), '奖励列表失败', rewards.body);
  console.log('✓ rewards');

  const mysteryBoxes = await authed('/api/mystery-box', student);
  assert(mysteryBoxes.ok && Array.isArray(mysteryBoxes.body?.data) && mysteryBoxes.body.data.length >= 1, '盲盒列表失败', mysteryBoxes.body);
  const mysteryBoxId = mysteryBoxes.body.data[0].id;
  console.log('✓ mystery boxes');

  const invalidAdmin = await request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: `admin_probe_${Date.now()}`, password: '123456', role: 'admin' })
  });
  assert(invalidAdmin.status === 400, 'admin 注册未被拒绝', invalidAdmin.body);
  console.log('✓ auth guard');

  const wrongQuestion = await authed('/api/wrong-questions', student, {
    method: 'POST',
    body: JSON.stringify({
      subject: 'math',
      grade_level: 3,
      question_text: `smoke-question-${Date.now()}`,
      wrong_answer: '1',
      answer: '2',
      error_type: 'calculation',
      difficulty: 'medium'
    })
  });
  assert(wrongQuestion.ok && wrongQuestion.body?.data?.id, '创建错题失败', wrongQuestion.body);
  const wrongId = wrongQuestion.body.data.id;
  console.log('✓ create wrong question');

  const wrongReview = await authed(`/api/wrong-questions/${wrongId}/review`, student, {
    method: 'POST',
    body: JSON.stringify({ correct: true })
  });
  assert(wrongReview.ok && wrongReview.body?.data?.points_earned === 2, '错题复习失败', wrongReview.body);
  console.log('✓ review wrong question');

  const createHomework = await authed('/api/homework', parent, {
    method: 'POST',
    body: JSON.stringify({
      title: `smoke-${Date.now()}`,
      subject: 'math',
      content: '测试作业',
      student_id: studentId,
      expected_duration: 10
    })
  });
  assert(createHomework.ok && createHomework.body?.data?.id, '创建作业失败', createHomework.body);
  const homeworkId = createHomework.body.data.id;
  console.log('✓ create homework');

  const submitHomework = await authed(`/api/homework/${homeworkId}/submit`, student, {
    method: 'POST',
    body: JSON.stringify({ content: '已完成 smoke' })
  });
  assert(submitHomework.ok, '提交作业失败', submitHomework.body);
  console.log('✓ submit homework');

  const checkHomework = await authed(`/api/homework/${homeworkId}/check`, parent, {
    method: 'POST',
    body: JSON.stringify({ score: 100, parent_feedback: 'ok' })
  });
  assert(checkHomework.ok, '批改作业失败', checkHomework.body);
  console.log('✓ check homework');

  const drawMystery = await authed(`/api/mystery-box/${mysteryBoxId}/draw`, student, {
    method: 'POST'
  });
  if (drawMystery.ok && drawMystery.body?.data?.prize_value >= 0) {
    console.log('✓ mystery draw');
  } else {
    console.log(`- mystery draw skipped: ${drawMystery.body?.error || 'unknown error'}`);
  }

  const randomTask = await authed('/api/mystery-box/random', student);
  assert(randomTask.ok && [true, false].includes(randomTask.body?.data?.triggered), '获取随机任务失败', randomTask.body);
  if (randomTask.body?.data?.triggered) {
    const randomTaskId = randomTask.body.data.task?.id;
    const completeRandomTask = await authed(`/api/mystery-box/random/${randomTaskId}/complete`, student, {
      method: 'POST'
    });
    assert(completeRandomTask.ok && completeRandomTask.body?.data?.points_earned >= 0, '完成随机任务失败', completeRandomTask.body);
  }
  console.log('✓ random task');

  const achievements = await authed('/api/achievements', student);
  assert(achievements.ok && Array.isArray(achievements.body?.data?.achievements), '获取成就列表失败', achievements.body);
  console.log('✓ achievements');

  const pointsAfter = await authed('/api/points/balance', student);
  assert(pointsAfter.ok, '获取最终积分失败', pointsAfter.body);
  const afterCurrent = pointsAfter.body.data.current_points;
  const afterTotal = pointsAfter.body.data.total_points;
  assert(afterCurrent >= beforeCurrent - 20, 'current_points 变动异常', pointsAfter.body);
  assert(afterTotal >= beforeTotal + 17, 'total_points 未按预期增长', pointsAfter.body);
  console.log('✓ points growth');

  const feishuClassify = await request('/api/feishu-homework/classify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      student_id: studentId,
      image_urls: ['assignment-book-smoke.jpg'],
      recent_messages: ['小熊发来一张图片']
    })
  });
  assert(feishuClassify.ok && feishuClassify.body?.data?.result?.flow_type === 'today_assignment', '飞书作业分类失败', feishuClassify.body);
  console.log('✓ feishu classify');

  const feishuIngest = await request('/api/feishu-homework/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      student_id: studentId,
      image_urls: ['assignment-book-smoke.jpg'],
      recent_messages: ['小熊发来一张图片'],
      chat_id: 'chat-smoke'
    })
  });
  assert(feishuIngest.ok && feishuIngest.body?.data?.next_step === 'analyze_assignment_book', '飞书作业 ingest 失败', feishuIngest.body);
  console.log('✓ feishu ingest');

  const feishuClarification = await request('/api/feishu-homework/clarification', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke',
      student_id: studentId,
      question_type: 'task_match_uncertain',
      question_text: '这张是哪项作业？',
      context: {
        today_plans: [{ id: 999, subject: 'math', title: '口算练习', content: '完成 10 题' }]
      }
    })
  });
  assert(feishuClarification.ok && feishuClarification.body?.data?.session?.id, '创建追问失败', feishuClarification.body);
  const clarificationSessionId = feishuClarification.body.data.session.id;
  console.log('✓ feishu clarification');

  const feishuClarificationReply = await request(`/api/feishu-homework/clarification/${clarificationSessionId}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reply_text: '这是口算练习', reply_type: 'text' })
  });
  assert(feishuClarificationReply.ok && feishuClarificationReply.body?.data?.resolved_action === 'submit_and_grade', '处理追问回复失败', feishuClarificationReply.body);
  assert(feishuClarificationReply.body?.data?.reply_envelope?.reply_type === 'text', '追问回复未生成回包', feishuClarificationReply.body);
  console.log('✓ feishu clarification reply');

  const feishuEventImage = await request('/api/feishu-homework/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke',
      student_id: studentId,
      message_type: 'image',
      image_urls: ['assignment-book-smoke.jpg'],
      recent_messages: ['小熊发来一张图片']
    })
  });
  assert(feishuEventImage.ok && feishuEventImage.body?.data?.mode === 'event_ingest' && feishuEventImage.body?.data?.reply_envelope?.reply_type === 'text', '飞书事件图片入口失败', feishuEventImage.body);
  console.log('✓ feishu event image');

  const pendingClarification = await request('/api/feishu-homework/clarification', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke',
      student_id: studentId,
      question_type: 'task_match_uncertain',
      question_text: '这是哪项作业？',
      context: {
        today_plans: [{ id: 888, subject: 'math', title: '口算练习', content: '完成 10 题' }]
      }
    })
  });
  assert(pendingClarification.ok && pendingClarification.body?.data?.session?.id, '创建待处理澄清会话失败', pendingClarification.body);

  const feishuEventVoice = await request('/api/feishu-homework/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke',
      student_id: studentId,
      message_type: 'audio',
      clarification_session_id: pendingClarification.body.data.session.id,
      voice_text: '这是口算练习'
    })
  });
  assert(feishuEventVoice.ok && feishuEventVoice.body?.data?.mode === 'clarification_reply' && feishuEventVoice.body?.data?.reply_envelope?.reply_type === 'text', '飞书事件语音澄清入口失败', feishuEventVoice.body);
  console.log('✓ feishu event clarification');

  const pendingClarificationAuto = await request('/api/feishu-homework/clarification', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke-auto',
      student_id: studentId,
      question_type: 'task_match_uncertain',
      question_text: '这是哪项作业？',
      context: {
        image_urls: ['math-homework-finished.jpg'],
        today_plans: [{ id: 777, subject: 'math', title: '口算练习', content: '完成 10 题' }]
      }
    })
  });
  assert(pendingClarificationAuto.ok && pendingClarificationAuto.body?.data?.session?.id, '创建自动匹配澄清会话失败', pendingClarificationAuto.body);

  const feishuEventAutoClarification = await request('/api/feishu-homework/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke-auto',
      student_id: studentId,
      message_type: 'text',
      text: '这是口算练习'
    })
  });
  assert(
    feishuEventAutoClarification.ok &&
      feishuEventAutoClarification.body?.data?.mode === 'clarification_reply' &&
      feishuEventAutoClarification.body?.data?.resolved_action === 'submit_and_grade',
    '飞书事件自动关联澄清入口失败',
    feishuEventAutoClarification.body
  );
  console.log('✓ feishu event auto clarification');

  const feishuEventFallback = await request('/api/feishu-homework/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke',
      student_id: studentId,
      message_type: 'text',
      text: '我补充一句'
    })
  });
  assert(feishuEventFallback.ok && feishuEventFallback.body?.data?.mode === 'event_fallback' && feishuEventFallback.body?.data?.reply_envelope?.reply_type === 'text', '飞书事件异常兜底失败', feishuEventFallback.body);
  console.log('✓ feishu event fallback');

  const assignmentAnalyze = await authed('/api/homework-ai/assignment-book/analyze', parent, {
    method: 'POST',
    body: JSON.stringify({
      user_id: studentId,
      image_urls: ['/tmp/assignment-book-smoke.jpg'],
      note: 'smoke'
    })
  });
  assert(assignmentAnalyze.ok && assignmentAnalyze.body?.data?.submission_id, '作业本识别失败', assignmentAnalyze.body);
  const assignmentSubmissionId = assignmentAnalyze.body.data.submission_id;
  console.log('✓ assignment analyze');

  const assignmentConfirm = await authed('/api/homework-ai/assignment-book/confirm', parent, {
    method: 'POST',
    body: JSON.stringify({
      submission_id: assignmentSubmissionId,
      user_id: studentId,
      date: new Date().toISOString().split('T')[0],
      subjects: [
        { subject: 'math', items: [{ title: '口算练习', content: '完成 10 题', assignment_type: 'written' }] }
      ]
    })
  });
  assert(assignmentConfirm.ok && assignmentConfirm.body?.data?.plans?.length === 1, '确认今日作业失败', assignmentConfirm.body);
  const planId = assignmentConfirm.body.data.plans[0].id;
  console.log('✓ assignment confirm');

  const assignmentSubmit = await authed(`/api/homework-ai/${planId}/submit-images`, student, {
    method: 'POST',
    body: JSON.stringify({ image_urls: ['/tmp/homework-finish-smoke.jpg'] })
  });
  assert(assignmentSubmit.ok && assignmentSubmit.body?.data?.submission_id, '提交作业图片失败', assignmentSubmit.body);
  const writtenSubmissionId = assignmentSubmit.body.data.submission_id;
  console.log('✓ assignment submit images');

  const submissionList = await authed(`/api/homework-ai/submissions?user_id=${studentId}`, parent);
  assert(submissionList.ok && Array.isArray(submissionList.body?.data?.submissions) && submissionList.body.data.submissions.some(item => item.id === writtenSubmissionId), '获取作业提交记录失败', submissionList.body);
  console.log('✓ assignment submissions');

  const feishuEventMixed = await request('/api/feishu-homework/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke',
      student_id: studentId,
      message_type: 'mixed',
      image_urls: ['/tmp/homework-finish-smoke.jpg'],
      text: '数学口算已经写完了',
      recent_messages: ['小熊发了图片又补了一句']
    })
  });
  assert(feishuEventMixed.ok && feishuEventMixed.body?.data?.mode === 'event_ingest', '飞书图文混发入口失败', feishuEventMixed.body);
  assert(feishuEventMixed.body?.data?.next_step === 'submit_and_grade', '飞书图文混发未直接进入批改', feishuEventMixed.body);
  assert(feishuEventMixed.body?.data?.reply_envelope?.reply_type === 'text', '飞书图文混发未生成回包', feishuEventMixed.body);
  console.log('✓ feishu event mixed');

  const nonTodaySubmissionsBefore = await authed(`/api/homework-ai/submissions?user_id=${studentId}`, parent);
  assert(nonTodaySubmissionsBefore.ok, '获取历史图测试前提交记录失败', nonTodaySubmissionsBefore.body);
  const nonTodayBeforeCount = nonTodaySubmissionsBefore.body?.data?.submissions?.length || 0;

  const feishuEventNonToday = await request('/api/feishu-homework/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: 'chat-smoke',
      student_id: studentId,
      message_type: 'mixed',
      image_urls: ['/tmp/history-test-smoke.jpg'],
      text: '这是以前的图，拿来测试，不是今天的',
      recent_messages: ['家长说先拿旧图测一下']
    })
  });
  assert(feishuEventNonToday.ok && feishuEventNonToday.body?.data?.mode === 'event_ingest', '飞书历史图测试入口失败', feishuEventNonToday.body);
  assert(feishuEventNonToday.body?.data?.result?.flow_type === 'non_today_reference', '飞书历史图未识别为非当天场景', feishuEventNonToday.body);
  assert(feishuEventNonToday.body?.data?.next_step === 'ignore_non_today', '飞书历史图误入今天作业链路', feishuEventNonToday.body);
  assert(!feishuEventNonToday.body?.data?.clarification_session_id, '飞书历史图不应创建追问会话', feishuEventNonToday.body);
  assert(!feishuEventNonToday.body?.data?.execution_result, '飞书历史图不应触发执行链路', feishuEventNonToday.body);
  assert(String(feishuEventNonToday.body?.data?.reply_envelope?.text || '').includes('不按今天作业入库'), '飞书历史图回复话术不符合预期', feishuEventNonToday.body);
  console.log('✓ feishu event non-today');

  const nonTodaySubmissionsAfter = await authed(`/api/homework-ai/submissions?user_id=${studentId}`, parent);
  assert(nonTodaySubmissionsAfter.ok, '获取历史图测试后提交记录失败', nonTodaySubmissionsAfter.body);
  const nonTodayAfterCount = nonTodaySubmissionsAfter.body?.data?.submissions?.length || 0;
  assert(nonTodayAfterCount === nonTodayBeforeCount, '飞书历史图误产生新的作业提交', {
    before: nonTodayBeforeCount,
    after: nonTodayAfterCount,
    body: nonTodaySubmissionsAfter.body
  });

  const wrongQuestionsBeforeGrade = await authed('/api/wrong-questions', student);
  assert(wrongQuestionsBeforeGrade.ok, '获取批改前错题失败', wrongQuestionsBeforeGrade.body);
  const beforeWrongCount = wrongQuestionsBeforeGrade.body?.data?.questions?.length || 0;

  const submissionGrade = await authed(`/api/homework-ai/submissions/${writtenSubmissionId}/grade`, parent, {
    method: 'POST',
    body: JSON.stringify({ note: 'smoke grade' })
  });
  assert(submissionGrade.ok && submissionGrade.body?.data?.grading_result?.grading?.score >= 0, 'AI 批改失败', submissionGrade.body);
  assert(Array.isArray(submissionGrade.body?.data?.generated_wrong_question_ids), 'AI 批改未返回错题草稿信息', submissionGrade.body);
  assert((submissionGrade.body?.data?.reward_granted_points || 0) >= 0, 'AI 批改未返回奖励信息', submissionGrade.body);
  console.log('✓ assignment grade');

  const wrongQuestionsAfterGrade = await authed('/api/wrong-questions', student);
  assert(wrongQuestionsAfterGrade.ok, '获取批改后错题失败', wrongQuestionsAfterGrade.body);
  const afterWrongCount = wrongQuestionsAfterGrade.body?.data?.questions?.length || 0;
  assert(afterWrongCount >= beforeWrongCount + 1, 'AI 批改未自动入库错题', wrongQuestionsAfterGrade.body);
  console.log('✓ assignment wrong questions');

  const generatedWrongIds = submissionGrade.body?.data?.generated_wrong_question_ids || [];

  const submissionReview = await authed(`/api/homework-ai/submissions/${writtenSubmissionId}/review`, parent, {
    method: 'POST',
    body: JSON.stringify({ score: 95, feedback: '完成不错', grading_status: 'graded' })
  });
  assert(submissionReview.ok && submissionReview.body?.data?.score === 95, '更新作业提交记录失败', submissionReview.body);
  console.log('✓ assignment review');

  const submissionReport = await authed(`/api/homework-ai/submissions/${writtenSubmissionId}/report`, student);
  assert(submissionReport.ok && submissionReport.body?.data?.grading_status === 'graded' && submissionReport.body?.data?.parsed_result?.grading_result, '获取作业提交报告失败', submissionReport.body);
  console.log('✓ assignment report');

  const history = await authed('/api/points/history?limit=abc&page=-1', student);
  assert(history.ok && history.body?.data?.pagination?.page === 1, '积分历史分页兜底失败', history.body);
  console.log('✓ history fallback');

  const tempLocalImagePath = '/tmp/image-input-smoke.jpg';
  await fs.writeFile(tempLocalImagePath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const resolvedLocalImage = await resolveImageInputs([tempLocalImagePath]);
  assert(resolvedLocalImage.resolvedInputs[0]?.startsWith('data:image/'), '本地图片转 data url 失败', resolvedLocalImage);

  const resolvedMissingLocalImage = await resolveImageInputs(['/tmp/not-exists-smoke.jpg']);
  assert(resolvedMissingLocalImage.resolvedInputs[0] === '/tmp/not-exists-smoke.jpg', '本地图片失败兜底未回退原路径', resolvedMissingLocalImage);
  assert((resolvedMissingLocalImage.warnings || []).length >= 1, '本地图片失败兜底未记录 warning', resolvedMissingLocalImage);
  console.log('✓ image input fallback');

  for (const generatedWrongId of generatedWrongIds) {
    const deleteGeneratedWrong = await authed(`/api/wrong-questions/${generatedWrongId}`, student, { method: 'DELETE' });
    assert(deleteGeneratedWrong.ok, '清理 AI 生成错题失败', deleteGeneratedWrong.body);
  }

  const deleteWrong = await authed(`/api/wrong-questions/${wrongId}`, student, { method: 'DELETE' });
  assert(deleteWrong.ok, '清理错题失败', deleteWrong.body);
  console.log('✓ cleanup wrong question');

  const deleteHomework = await authed(`/api/homework/${homeworkId}`, parent, { method: 'DELETE' });
  assert(deleteHomework.ok, '清理作业失败', deleteHomework.body);
  console.log('✓ cleanup homework');

  console.log('ALL SMOKE TESTS PASSED');
}

main().catch((error) => {
  console.error('SMOKE TEST FAILED');
  console.error(error.message);
  if (error.detail) console.error(JSON.stringify(error.detail, null, 2));
  process.exit(1);
});
