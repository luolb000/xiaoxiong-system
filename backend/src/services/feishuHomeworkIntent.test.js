const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildClarificationQuestion,
  inferFlowHeuristically,
  resolveClarificationReply
} = require('./feishuHomeworkIntent');

test('assignment record hints prefer today_assignment', () => {
  const result = inferFlowHeuristically({
    imageUrls: ['teacher-assignment-board.jpg'],
    recentMessages: ['这是今天老师布置的作业']
  });

  assert.equal(result.flow_type, 'today_assignment');
  assert.equal(result.needs_clarification, false);
  assert.equal(result.suggested_action, 'analyze_assignment_book');
});

test('completed homework with single plan is auto matched', () => {
  const result = inferFlowHeuristically({
    imageUrls: ['math-worksheet-finished.jpg'],
    recentMessages: ['数学口算已经写完了'],
    todayPlans: [{ id: 12, subject: 'math', title: '口算练习', content: '完成 10 题' }]
  });

  assert.equal(result.flow_type, 'completed_homework');
  assert.deepEqual(result.matched_plan_ids, [12]);
  assert.equal(result.needs_clarification, false);
});

test('historical or test image hints skip today homework flow', () => {
  const result = inferFlowHeuristically({
    imageUrls: ['camera-upload.jpg'],
    recentMessages: ['这是以前的图，拿来测试，不是今天的'],
    todayPlans: [{ id: 12, subject: 'math', title: '口算练习', content: '完成 10 题' }]
  });

  assert.equal(result.flow_type, 'non_today_reference');
  assert.equal(result.suggested_action, 'ignore_non_today');
  assert.equal(result.needs_clarification, false);
  assert.deepEqual(result.matched_plan_ids, []);
});

test('unclear stays unclear only when signals are really weak', () => {
  const result = inferFlowHeuristically({
    imageUrls: ['camera-upload.jpg'],
    recentMessages: ['发你了'],
    todayPlans: [
      { id: 1, subject: 'math', title: '口算练习', content: '完成 10 题' },
      { id: 2, subject: 'chinese', title: '生字抄写', content: '抄写两页' }
    ]
  });

  assert.equal(result.flow_type, 'unclear');
  assert.equal(result.clarification_question, buildClarificationQuestion());
});

test('clarification reply resolves direct grading from spoken completion', () => {
  const result = resolveClarificationReply({
    replyText: '数学口算我已经写完了',
    todayPlans: [{ id: 18, subject: 'math', title: '口算练习', content: '完成 10 题' }]
  });

  assert.equal(result.resolved_action, 'submit_and_grade');
  assert.deepEqual(result.matched_plan_ids, [18]);
});

test('clarification reply resolves generic today completion with multi-plan hints', () => {
  const result = resolveClarificationReply({
    replyText: '今天写完了',
    todayPlans: [
      { id: 18, subject: 'math', title: '一单4', content: '' },
      { id: 19, subject: 'chinese', title: '复习5', content: '完成0.1号本' },
      { id: 20, subject: 'english', title: '订签MU2卷', content: '' }
    ]
  });

  assert.equal(result.resolved_action, 'submit_and_grade');
  assert.deepEqual(result.matched_plan_ids, [18]);
});

test('clarification reply resolves today assignment intent', () => {
  const result = resolveClarificationReply({
    replyText: '这是今天老师刚布置的',
    todayPlans: [{ id: 18, subject: 'math', title: '口算练习', content: '完成 10 题' }]
  });

  assert.equal(result.resolved_action, 'analyze_assignment_book');
  assert.deepEqual(result.matched_plan_ids, []);
});

test('clarification reply resolves non-today test scenario', () => {
  const result = resolveClarificationReply({
    replyText: '不是今天的，我拿以前的图来测试一下',
    todayPlans: [{ id: 18, subject: 'math', title: '口算练习', content: '完成 10 题' }]
  });

  assert.equal(result.resolved_action, 'ignore_non_today');
  assert.deepEqual(result.matched_plan_ids, []);
});
