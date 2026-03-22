function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function uniqueNumbers(values = []) {
  return [...new Set(values.filter(value => Number.isInteger(value) && value > 0))];
}

function containsAny(haystack, keywords = []) {
  return keywords.some(keyword => haystack.includes(keyword));
}

function collectSignalText({ imageUrls = [], recentMessages = [], text = '' }) {
  return [
    ...imageUrls.map(item => String(item || '')),
    ...recentMessages.map(item => String(item || '')),
    String(text || '')
  ].join('\n').toLowerCase();
}

function findMatchedPlanIds(replyText, todayPlans = []) {
  const lowered = normalizeText(replyText);
  const matches = [];

  for (const plan of todayPlans) {
    const subject = normalizeText(plan.subject);
    const title = normalizeText(plan.title);
    const content = normalizeText(plan.content);
    const contentSnippet = content.slice(0, 10);

    if (
      (title && lowered.includes(title)) ||
      (subject && lowered.includes(subject)) ||
      (contentSnippet && lowered.includes(contentSnippet))
    ) {
      matches.push(plan.id);
    }
  }

  return uniqueNumbers(matches);
}

function buildClarificationQuestion() {
  return '\u8fd9\u5f20\u662f\u4eca\u5929\u65b0\u5e03\u7f6e\u7684\uff0c\u8fd8\u662f\u5df2\u7ecf\u5199\u5b8c\u7684\uff1f';
}

function scoreCompletedHomeworkPlan(plan, replyText = '') {
  const loweredReply = normalizeText(replyText);
  const subject = normalizeText(plan.subject);
  const title = normalizeText(plan.title);
  const content = normalizeText(plan.content);
  const combined = `${title} ${content}`;
  let score = 0;

  if (subject === 'math') score += 4;
  if (/[0-9]/.test(combined)) score += 1;
  if (/[卷册题练习口算单]/.test(combined)) score += 2;
  if (/(作业|练习|试卷|口算|作文|订正|填空|选择题)/.test(combined)) score += 1;
  if (loweredReply.includes(title) || loweredReply.includes(subject)) score += 3;

  return score;
}

function pickBestCompletedHomeworkPlan(todayPlans = [], replyText = '', candidateIds = []) {
  const pool = Array.isArray(candidateIds) && candidateIds.length
    ? todayPlans.filter(plan => candidateIds.includes(plan.id))
    : todayPlans;

  let bestPlan = null;
  let bestScore = -Infinity;

  for (const plan of pool) {
    const score = scoreCompletedHomeworkPlan(plan, replyText);
    if (score > bestScore) {
      bestScore = score;
      bestPlan = plan;
    }
  }

  return bestPlan;
}

function getNonTodayKeywords() {
  return [
    '\u5386\u53f2',
    '\u5386\u53f2\u56fe',
    '\u4ee5\u524d\u7684',
    '\u4e4b\u524d\u7684',
    '\u65e7\u56fe',
    '\u65e7\u7167\u7247',
    '\u65e7\u7684',
    '\u8fc7\u5f80',
    '\u6628\u5929\u7684',
    '\u524d\u5929\u7684',
    '\u4e0d\u662f\u4eca\u5929',
    '\u975e\u5f53\u5929',
    '\u4e0d\u662f\u4eca\u5929\u7684',
    '\u62ff\u6765\u6d4b\u8bd5',
    '\u62ff\u6765\u6d4b',
    '\u6d4b\u8bd5',
    '\u6d4b\u4e00\u4e0b',
    '\u8bd5\u4e00\u4e0b',
    '\u8bd5\u8bd5',
    '\u6f14\u793a',
    'demo',
    'test'
  ];
}

function matchesNonTodayScenario(signalText = '') {
  return containsAny(signalText, getNonTodayKeywords());
}

function inferFlowHeuristically({ imageUrls = [], todayPlans = [], recentMessages = [], text = '' }) {
  const signalText = collectSignalText({ imageUrls, recentMessages, text });
  const matchedPlanIds = findMatchedPlanIds(signalText, todayPlans);

  const assignmentKeywords = [
    'today_assignment',
    'assignment-book',
    'assignment book',
    'assignment',
    'record',
    'task list',
    'todo',
    'notice',
    'blackboard',
    '\u4f5c\u4e1a',
    '\u4f5c\u4e1a\u672c',
    '\u4f5c\u4e1a\u8bb0\u5f55',
    '\u4f5c\u4e1a\u6e05\u5355',
    '\u4f5c\u4e1a\u5e03\u7f6e',
    '\u6e05\u5355',
    '\u901a\u77e5',
    '\u6284\u5199',
    '\u8001\u5e08\u53d1\u7684',
    '\u8001\u5e08\u5e03\u7f6e',
    '\u4eca\u5929\u4f5c\u4e1a',
    '\u4eca\u65e5\u4f5c\u4e1a',
    '\u65b0\u4f5c\u4e1a',
    '\u65b0\u5e03\u7f6e'
  ];

  const completedKeywords = [
    'completed_homework',
    'worksheet',
    'exercise',
    'answer',
    'filled',
    'done',
    'finished',
    'already done',
    '\u5df2\u5b8c\u6210',
    '\u5199\u5b8c',
    '\u505a\u5b8c',
    '\u5b8c\u6210\u4e86',
    '\u5df2\u7ecf\u505a\u5b8c',
    '\u5df2\u7ecf\u5199\u5b8c',
    '\u5199\u597d\u4e86',
    '\u7ec3\u4e60\u518c',
    '\u8bd5\u5377',
    '\u53e3\u7b97',
    '\u4f5c\u6587',
    '\u7b54\u6848',
    '\u8ba2\u6b63',
    '\u6f14\u7b97',
    '\u586b\u7a7a',
    '\u9009\u62e9\u9898'
  ];

  const strongAssignment = containsAny(signalText, assignmentKeywords);
  const strongCompleted = containsAny(signalText, completedKeywords);
  const singlePlan = todayPlans.length === 1 ? todayPlans[0] : null;
  const nonTodayScenario = matchesNonTodayScenario(signalText);

  if (nonTodayScenario) {
    return {
      flow_type: 'non_today_reference',
      confidence: 0.96,
      reason: 'Detected historical or test-only image cues.',
      needs_clarification: false,
      clarification_question: '',
      matched_plan_ids: [],
      extracted_keywords: ['non_today_or_test'],
      suggested_action: 'ignore_non_today'
    };
  }

  if (strongAssignment && !strongCompleted) {
    return {
      flow_type: 'today_assignment',
      confidence: 0.9,
      reason: 'Signals look like assignment record or instruction pages.',
      needs_clarification: false,
      clarification_question: '',
      matched_plan_ids: [],
      extracted_keywords: ['assignment_record'],
      suggested_action: 'analyze_assignment_book'
    };
  }

  if (strongCompleted && (matchedPlanIds.length || singlePlan)) {
    const planIds = matchedPlanIds.length ? matchedPlanIds : [singlePlan.id];
    return {
      flow_type: 'completed_homework',
      confidence: matchedPlanIds.length ? 0.9 : 0.82,
      reason: matchedPlanIds.length
        ? 'Signals already match a registered plan.'
        : 'Looks like completed homework and there is only one plan today.',
      needs_clarification: false,
      clarification_question: '',
      matched_plan_ids: planIds,
      extracted_keywords: matchedPlanIds.length ? ['matched_plan'] : [singlePlan?.title || 'single_plan'],
      suggested_action: 'submit_and_grade'
    };
  }

  if (strongCompleted && !todayPlans.length) {
    return {
      flow_type: 'completed_homework',
      confidence: 0.72,
      reason: 'Looks like completed homework but there is no registered plan to match.',
      needs_clarification: true,
      clarification_question: '\u8fd9\u662f\u54ea\u4e00\u9879\u4f5c\u4e1a\uff1f\u76f4\u63a5\u8bf4\u79d1\u76ee\u4e5f\u884c\u3002',
      matched_plan_ids: [],
      extracted_keywords: ['completed_homework'],
      suggested_action: 'ask_student'
    };
  }

  if (!strongAssignment && !strongCompleted && singlePlan) {
    return {
      flow_type: 'completed_homework',
      confidence: 0.68,
      reason: 'Only one written plan exists today, so prefer completed homework.',
      needs_clarification: false,
      clarification_question: '',
      matched_plan_ids: [singlePlan.id],
      extracted_keywords: [singlePlan.title || 'single_plan'],
      suggested_action: 'submit_and_grade'
    };
  }

  return {
    flow_type: 'unclear',
    confidence: 0.42,
    reason: 'Current signals are not enough to separate assignment pages from completed work.',
    needs_clarification: true,
    clarification_question: buildClarificationQuestion(),
    matched_plan_ids: matchedPlanIds,
    extracted_keywords: [],
    suggested_action: 'ask_student'
  };
}

function resolveClarificationReply({ replyText = '', todayPlans = [], classifyResult = null }) {
  const lowered = normalizeText(replyText);
  const classifyMatchedPlanIds = Array.isArray(classifyResult?.matched_plan_ids)
    ? uniqueNumbers(classifyResult.matched_plan_ids)
    : [];
  let matched_plan_ids = findMatchedPlanIds(lowered, todayPlans);

  if (!matched_plan_ids.length && classifyMatchedPlanIds.length) {
    matched_plan_ids = [...classifyMatchedPlanIds];
  }

  const mentionsTodayAssignment = [
    '\u4eca\u65e5\u4f5c\u4e1a',
    '\u4eca\u5929\u4f5c\u4e1a',
    '\u4eca\u5929\u7684\u4f5c\u4e1a',
    '\u4eca\u5929\u5e03\u7f6e\u7684',
    '\u4eca\u5929\u65b0\u5e03\u7f6e\u7684',
    '\u65b0\u4f5c\u4e1a',
    '\u65b0\u5e03\u7f6e',
    '\u8001\u5e08\u5e03\u7f6e',
    '\u521a\u5e03\u7f6e'
  ].some(keyword => lowered.includes(keyword));

  const mentionsCompletedHomework = [
    '\u5b8c\u6210\u4f5c\u4e1a',
    '\u4eca\u65e5\u5b8c\u6210\u4f5c\u4e1a',
    '\u4eca\u5929\u5b8c\u6210\u4f5c\u4e1a',
    '\u4eca\u5929\u5199\u5b8c\u4e86',
    '\u4eca\u5929\u5199\u5b8c',
    '\u4eca\u5929\u505a\u5b8c\u4e86',
    '\u4eca\u5929\u505a\u5b8c',
    '\u5df2\u7ecf\u505a\u5b8c',
    '\u505a\u5b8c\u4e86',
    '\u5199\u5b8c\u4e86',
    '\u5199\u5b8c\u7684',
    '\u5df2\u7ecf\u5199\u5b8c',
    '\u5199\u597d\u7684',
    '\u4eca\u5929\u5199\u7684',
    '\u4eca\u5929\u5199\u5b8c\u7684',
    '\u5b8c\u6210\u4e86',
    '\u6211\u5199\u5b8c\u4e86',
    '\u8fd9\u662f\u505a\u5b8c\u7684'
  ].some(keyword => lowered.includes(keyword));

  const mentionsNonTodayScenario = matchesNonTodayScenario(lowered);

  if (mentionsNonTodayScenario) {
    return {
      matched_plan_ids: [],
      resolved_action: 'ignore_non_today'
    };
  }

  if (!matched_plan_ids.length && mentionsCompletedHomework && todayPlans.length === 1) {
    matched_plan_ids = [todayPlans[0].id];
  }

  if (!matched_plan_ids.length && mentionsCompletedHomework && todayPlans.length > 1) {
    const bestPlan = pickBestCompletedHomeworkPlan(todayPlans, replyText, classifyMatchedPlanIds);
    if (bestPlan) {
      matched_plan_ids = [bestPlan.id];
    }
  }

  let resolved_action = 'ask_parent';
  if (matched_plan_ids.length === 1) {
    resolved_action = 'submit_and_grade';
  } else if (mentionsTodayAssignment) {
    resolved_action = 'analyze_assignment_book';
  } else if (mentionsCompletedHomework) {
    resolved_action = matched_plan_ids.length === 1 ? 'submit_and_grade' : 'ask_parent';
  }

  return {
    matched_plan_ids,
    resolved_action
  };
}

module.exports = {
  buildClarificationQuestion,
  collectSignalText,
  findMatchedPlanIds,
  matchesNonTodayScenario,
  inferFlowHeuristically,
  pickBestCompletedHomeworkPlan,
  resolveClarificationReply
};
