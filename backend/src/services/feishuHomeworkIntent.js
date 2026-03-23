function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function uniqueNumbers(values = []) {
  return [...new Set(values.filter(value => Number.isInteger(value) && value > 0))];
}

function uniqueStrings(values = []) {
  return [...new Set(values.map(value => normalizeText(value)).filter(Boolean))];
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

function buildSubjectAliases(subject = '') {
  const normalized = normalizeText(subject);
  const aliases = {
    chinese: ['chinese', '语文', '作文', '习作', '阅读', '写作'],
    math: ['math', '数学', '口算', '计算', '订正'],
    english: ['english', '英语', 'reading', 'fill in', 'workbook', 'unit', 'part']
  };
  return aliases[normalized] || [normalized];
}

function extractMatchTokens(text = '') {
  const lowered = normalizeText(text);
  const tokens = [];
  const regexes = [
    /\bm\d+u\d+\b/g,
    /\bm\d+\b/g,
    /\bu\d+\b/g,
    /\bp\d+(?:-\d+)?\b/g,
    /\bpart\s*\d+\b/g,
    /\bunit\s*\d+\b/g
  ];

  for (const regex of regexes) {
    const matches = lowered.match(regex) || [];
    tokens.push(...matches.map(item => item.replace(/\s+/g, '')));
  }

  const keywordPool = [
    'reading',
    'fill in',
    'judge',
    'worksheet',
    'workbook',
    'composition',
    'writing',
    'essay',
    'shadow',
    '预习',
    '习作',
    '作文',
    '提纲',
    '订正',
    '第一面',
    '第二面'
  ];
  for (const keyword of keywordPool) {
    if (lowered.includes(keyword)) {
      tokens.push(keyword);
    }
  }

  return uniqueStrings(tokens);
}

function scorePlanTextMatch(plan, replyText = '') {
  const lowered = normalizeText(replyText);
  const subject = normalizeText(plan.subject);
  const title = normalizeText(plan.title);
  const content = normalizeText(plan.content);
  const combined = `${subject} ${title} ${content}`.trim();
  const signalTokens = extractMatchTokens(lowered);
  const planTokens = extractMatchTokens(combined);
  const planAliases = buildSubjectAliases(subject);
  let score = 0;

  if (title && lowered.includes(title)) score += 8;
  if (content && lowered.includes(content)) score += 5;
  if (content && content.length >= 4 && lowered.includes(content.slice(0, 12))) score += 2;
  if (planAliases.some(alias => alias && lowered.includes(alias))) score += 3;

  for (const token of signalTokens) {
    if (planTokens.includes(token)) {
      score += token.length >= 4 ? 3 : 2;
    }
  }

  if (subject === 'english' && containsAny(lowered, ['reading', 'fill in', 'workbook', 'unit', 'part', 'english', '英语'])) {
    score += 3;
  }
  if (subject === 'chinese' && containsAny(lowered, ['作文', '习作', '预习', '提纲', '写作', '语文'])) {
    score += 3;
  }
  if (subject === 'math' && containsAny(lowered, ['math', '数学', '口算', '计算', '订正'])) {
    score += 3;
  }

  return score;
}

function findMatchedPlanIds(replyText, todayPlans = []) {
  const scoredMatches = todayPlans
    .map(plan => ({ id: plan.id, score: scorePlanTextMatch(plan, replyText) }))
    .filter(item => item.score >= 3)
    .sort((a, b) => b.score - a.score);

  return uniqueNumbers(scoredMatches.map(item => item.id));
}

function buildClarificationQuestion() {
  return '这张是今天新布置的，还是已经写完的？';
}

function scoreCompletedHomeworkPlan(plan, replyText = '') {
  const loweredReply = normalizeText(replyText);
  const subject = normalizeText(plan.subject);
  const combined = `${normalizeText(plan.title)} ${normalizeText(plan.content)}`;
  let score = scorePlanTextMatch(plan, replyText);

  if (subject === 'math') score += 4;
  if (subject === 'english') score += 3;
  if (subject === 'chinese') score += 2;
  if (/[0-9]/.test(combined)) score += 1;
  if (/[册单页课]/.test(combined)) score += 1;
  if (/(作业|练习|试卷|口算|作文|订正|填空|选择题|预习|习作|阅读)/.test(combined)) score += 2;
  if (subject === 'english' && containsAny(loweredReply, ['reading', 'fill in', 'judge', 'workbook', 'part', 'unit', '英语'])) {
    score += 4;
  }
  if (subject === 'chinese' && containsAny(loweredReply, ['作文', '习作', '预习', '提纲', '语文'])) {
    score += 4;
  }
  if (subject === 'math' && containsAny(loweredReply, ['数学', '口算', '订正', '计算'])) {
    score += 4;
  }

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
    '历史',
    '历史图',
    '以前的',
    '之前的',
    '旧图',
    '旧照片',
    '旧的',
    '过往',
    '昨天的',
    '前天的',
    '不是今天',
    '非当天',
    '不是今天的',
    '拿来测试',
    '拿来测',
    '测试',
    '测一下',
    '试一下',
    '试试',
    '演示',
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
    '作业',
    '作业本',
    '作业记录',
    '作业清单',
    '作业布置',
    '清单',
    '通知',
    '抄写',
    '老师发的',
    '老师布置',
    '今天作业',
    '今日作业',
    '新作业',
    '新布置'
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
    '已完成',
    '写完',
    '做完',
    '完成了',
    '已经做完',
    '已经写完',
    '写好了',
    '练习册',
    '试卷',
    '口算',
    '作文',
    '答案',
    '订正',
    '演算',
    '填空',
    '选择题'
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
      clarification_question: '这是哪一项作业？直接说科目也行。',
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
    '今日作业',
    '今天作业',
    '今天的作业',
    '今天布置的',
    '今天新布置的',
    '新作业',
    '新布置',
    '老师布置',
    '刚布置'
  ].some(keyword => lowered.includes(keyword));

  const mentionsCompletedHomework = [
    '完成作业',
    '今日完成作业',
    '今天完成作业',
    '今天写完了',
    '今天写完',
    '今天做完了',
    '今天做完',
    '已经做完',
    '做完了',
    '写完了',
    '写完的',
    '已经写完',
    '写好的',
    '今天写的',
    '今天写完的',
    '完成了',
    '我写完了',
    '这是做完的'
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
