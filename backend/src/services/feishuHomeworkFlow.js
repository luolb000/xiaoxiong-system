const { hasVisionAiConfig } = require('./aiHomework');
const { resolveImageInputs } = require('./imageInput');
const { classifyFeishuHomeworkWithOpenClaw, hasOpenClawVisionCapability } = require('./openclawVision');
const {
  buildClarificationQuestion,
  inferFlowHeuristically,
  findMatchedPlanIds,
  pickBestCompletedHomeworkPlan
} = require('./feishuHomeworkIntent');

function countMatches(text, patterns = []) {
  return patterns.reduce((count, pattern) => count + (pattern.test(text) ? 1 : 0), 0);
}

function shouldFlipToCompleted({ next, heuristic, signalText, todayPlans = [], heuristicMatchedPlanIds = [] }) {
  if (next.flow_type !== 'today_assignment') return null;

  const completedSignalScore =
    countMatches(signalText, [
      /completed_homework/,
      /worksheet/,
      /exercise/,
      /answer/,
      /filled/,
      /finished/,
      /done/,
      /reading/,
      /fill in/,
      /judge/,
      /composition/,
      /writing/,
      /essay/,
      /shadow/,
      /作文/,
      /习作/,
      /预习/,
      /提纲/,
      /写作/,
      /订正/,
      /答案/,
      /批改/
    ]) + (heuristic.flow_type === 'completed_homework' ? 2 : 0);

  const assignmentSignalScore = countMatches(signalText, [
    /assignment/,
    /record/,
    /task list/,
    /notice/,
    /作业清单/,
    /作业布置/,
    /通知/,
    /黑板/,
    /抄写/
  ]);

  if (completedSignalScore < 2 || completedSignalScore <= assignmentSignalScore) {
    return null;
  }

  const matchedPlanIds = heuristicMatchedPlanIds.length
    ? heuristicMatchedPlanIds
    : (() => {
        const bestPlan = pickBestCompletedHomeworkPlan(todayPlans, signalText);
        return bestPlan ? [bestPlan.id] : [];
      })();

  return {
    matchedPlanIds,
    reasonSuffix: 'reclassified as completed homework by local answer-page signals'
  };
}

function buildMockClassifyResult({ imageUrls = [], todayPlans = [], recentMessages = [] }) {
  return inferFlowHeuristically({ imageUrls, todayPlans, recentMessages });
}

function finalizeFlowResult({ result, heuristic, effectiveImageUrls, recentMessages, todayPlans, warnings }) {
  const next = {
    flow_type: result.flow_type,
    confidence: result.confidence || 0.5,
    reason: result.reason || '',
    needs_clarification: Boolean(result.needs_clarification),
    clarification_question: result.clarification_question || '',
    matched_plan_ids: Array.isArray(result.matched_plan_ids) ? result.matched_plan_ids : [],
    extracted_keywords: Array.isArray(result.extracted_keywords) ? result.extracted_keywords : [],
    suggested_action: result.suggested_action,
    image_input_warnings: warnings
  };

  const hintText = effectiveImageUrls.map(url => String(url).toLowerCase()).join(' ');
  const looksLikeAssignmentRecord = /(assignment|zuoye|record|homework|list|notice|note)/.test(hintText);
  const matchingSignalText = [
    ...(Array.isArray(result.extracted_keywords) ? result.extracted_keywords : []),
    result.reason || '',
    ...(Array.isArray(recentMessages) ? recentMessages : [])
  ].join('\n');
  const heuristicMatchedPlanIds = findMatchedPlanIds(matchingSignalText, todayPlans);
  const flipToCompleted = shouldFlipToCompleted({
    next,
    heuristic,
    signalText: matchingSignalText.toLowerCase(),
    todayPlans,
    heuristicMatchedPlanIds
  });

  if (looksLikeAssignmentRecord && next.flow_type === 'unclear') {
    next.flow_type = 'today_assignment';
    next.suggested_action = 'analyze_assignment_book';
    next.needs_clarification = false;
    next.reason = next.reason || 'Detected assignment-list style image cues.';
    next.clarification_question = '';
  }

  if (next.flow_type === 'unclear' && heuristic.flow_type !== 'unclear' && heuristic.confidence >= 0.68) {
    Object.assign(next, heuristic, {
      reason: next.reason ? next.reason + '; adjusted by local rules' : heuristic.reason,
      image_input_warnings: warnings
    });
  }

  if (next.flow_type === 'completed_homework' && !next.matched_plan_ids.length && heuristicMatchedPlanIds.length) {
    next.matched_plan_ids = heuristicMatchedPlanIds;
  }

  if (next.flow_type === 'completed_homework' && !next.matched_plan_ids.length && todayPlans.length === 1) {
    next.matched_plan_ids = [todayPlans[0].id];
    next.needs_clarification = false;
    next.clarification_question = '';
    next.suggested_action = 'submit_and_grade';
  }

  if (flipToCompleted) {
    next.flow_type = 'completed_homework';
    next.matched_plan_ids = flipToCompleted.matchedPlanIds;
    next.reason = next.reason
      ? `${next.reason}; ${flipToCompleted.reasonSuffix}`
      : flipToCompleted.reasonSuffix;
    next.needs_clarification = !next.matched_plan_ids.length && todayPlans.length !== 1;
    next.clarification_question = next.needs_clarification ? buildClarificationQuestion() : '';
    next.suggested_action = next.matched_plan_ids.length || todayPlans.length === 1
      ? 'submit_and_grade'
      : 'ask_student';
  }

  if (next.needs_clarification && (!next.clarification_question || next.clarification_question.length > 28)) {
    next.clarification_question = buildClarificationQuestion();
  }

  return next;
}

async function tryOpenClawFlowFallback({ imageUrls, todayPlans, recentMessages, heuristic, effectiveImageUrls, warnings }) {
  if (!(await hasOpenClawVisionCapability())) {
    return null;
  }

  try {
    const payload = await classifyFeishuHomeworkWithOpenClaw({ imageUrls, todayPlans, recentMessages });
    if (!payload) {
      return null;
    }

    return {
      ...payload,
      raw: {
        ...(payload.raw || {}),
        image_input_warnings: warnings
      },
      result: finalizeFlowResult({
        result: payload.result || {},
        heuristic,
        effectiveImageUrls,
        recentMessages,
        todayPlans,
        warnings
      })
    };
  } catch (error) {
    console.warn('openclaw flow fallback failed:', error.message);
    return null;
  }
}

function buildFlowMessages({ imageUrls = [], todayPlans = [], recentMessages = [] }) {
  const planText = todayPlans.length
    ? todayPlans.map((item, idx) => `${idx + 1}. [${item.id}] ${item.subject || 'general'} / ${item.title || '未命名'} / ${item.content || ''}`).join('\n')
    : '今天还没有已确认的书面作业计划';

  const imageHintText = imageUrls.length
    ? imageUrls.map((url, idx) => `${idx + 1}. ${String(url)}`).join('\n')
    : '无';

  const recentText = recentMessages.length
    ? recentMessages.slice(-6).map((item, idx) => `${idx + 1}. ${item}`).join('\n')
    : '无';

  const content = [
    {
      type: 'input_text',
      text: `你是一个飞书群里的小学作业分流助手。请判断一批图片更像：\n1. today_assignment（今日作业记录页/作业布置页）\n2. completed_homework（已经完成的书面作业页）\n3. unclear（暂时无法判断）\n\n已知规则：\n- 今日作业页通常是作业记录本、作业布置页、黑板抄写页、任务清单页、通知截图、群作业截图，有日期/学科/任务列表，通常不是学生大段书写答案。\n- 完成作业页通常是具体作答页、练习册作答页、试卷作答页，有学生手写内容、演算过程、填空、选择、作文正文等。\n- 只要明显更像“作业布置/记录/清单”，优先判定为 today_assignment，不要轻易进入 unclear。\n- 只有当图片区分不出“布置页”还是“作答页”时，才进入 unclear。\n- 如果无法识别作业对应关系，可以追问小熊，让他用语音回答。\n- 口头作业不在这里处理。\n\n图片路径/线索：\n${imageHintText}\n\n今天已确认的书面作业计划：\n${planText}\n\n最近群内上下文：\n${recentText}\n\n请严格输出 JSON，字段必须包含：flow_type、confidence、reason、needs_clarification、clarification_question、matched_plan_ids、extracted_keywords、suggested_action。\n其中：\n- flow_type 仅允许 today_assignment/completed_homework/unclear\n- suggested_action 仅允许 analyze_assignment_book/submit_and_grade/ask_student\n- matched_plan_ids 是整数数组\n- 当图片更像作业布置/记录/清单时，needs_clarification 必须优先为 false\n- 不要输出 markdown，不要解释。`
    }
  ];

  for (const url of imageUrls) {
    content.push({ type: 'input_image', image_url: url });
  }

  return [{ role: 'user', content }];
}

function convertResponsesMessagesToChat(messages) {
  return messages.map(message => ({
    role: message.role,
    content: (message.content || []).map(part => {
      if (part.type === 'input_text') return { type: 'text', text: part.text };
      if (part.type === 'input_image') return { type: 'image_url', image_url: { url: part.image_url } };
      return part;
    })
  }));
}

function safeParseJsonObject(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('empty_ai_output');
  try {
    return JSON.parse(raw);
  } catch {}

  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const slice = raw.slice(start, end + 1);
    return JSON.parse(slice);
  }

  throw new Error(`invalid_json_output:${raw.slice(0, 200)}`);
}

async function requestResponsesApi(config, { messages, schemaName, schema, maxOutputTokens = 1200 }) {
  const baseUrl = config.aiBaseUrl.replace(/\/$/, '');
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.aiApiKey}`
  };

  const responsesBody = {
    model: config.aiModel,
    input: messages,
    max_output_tokens: maxOutputTokens,
    text: {
      format: {
        type: 'json_schema',
        name: schemaName,
        schema
      }
    }
  };

  const res = await fetch(`${baseUrl}/responses`, {
    method: 'POST',
    headers,
    body: JSON.stringify(responsesBody)
  });

  if (res.ok) {
    const raw = await res.json();
    const outputText = raw.output_text || raw.output?.map?.(o => o?.content?.map?.(c => c?.text).join('')).join('') || '';
    return { raw: { ...raw, api_mode: 'responses' }, parsed: safeParseJsonObject(outputText) };
  }

  const errorText = await res.text();
  if (res.status !== 404) {
    throw new Error(`AI request failed: ${res.status} ${errorText}`);
  }

  const chatMessages = convertResponsesMessagesToChat(messages);
  if (chatMessages[0]?.content?.[0]?.type === 'text') {
    chatMessages[0].content[0].text += `\n\n你必须返回一个严格合法的 JSON 对象，字段结构必须满足 ${schemaName}。不要输出 markdown，不要解释。`;
  }

  const chatBody = {
    model: config.aiModel,
    messages: chatMessages,
    max_tokens: Math.max(maxOutputTokens, 600),
    response_format: { type: 'json_object' }
  };

  const chatRes = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(chatBody)
  });

  if (!chatRes.ok) {
    const chatText = await chatRes.text();
    throw new Error(`AI fallback request failed: ${chatRes.status} ${chatText}`);
  }

  const raw = await chatRes.json();
  const outputText = raw.choices?.[0]?.message?.content || '';
  return { raw: { ...raw, api_mode: 'chat_completions_fallback', responses_error: errorText }, parsed: safeParseJsonObject(outputText) };
}

async function classifyFeishuHomeworkFlow({ config, imageUrls, todayPlans = [], recentMessages = [] }) {
  const heuristic = buildMockClassifyResult({ imageUrls, todayPlans, recentMessages });
  const preparedImages = await resolveImageInputs(imageUrls);
  const effectiveImageUrls = preparedImages.resolvedInputs.length ? preparedImages.resolvedInputs : imageUrls;

  if (!hasVisionAiConfig()) {
    const openClawResult = await tryOpenClawFlowFallback({
      imageUrls: effectiveImageUrls,
      todayPlans,
      recentMessages,
      heuristic,
      effectiveImageUrls,
      warnings: preparedImages.warnings
    });
    if (openClawResult) {
      return openClawResult;
    }

    return {
      mode: 'heuristic',
      raw: {
        provider: 'heuristic',
        reason: config?.aiEnabled ? 'vision_ai_unavailable' : 'ai config missing',
        image_input_warnings: preparedImages.warnings
      },
      result: {
        ...heuristic,
        image_input_warnings: preparedImages.warnings
      }
    };
  }

  try {
    const { raw, parsed } = await requestResponsesApi(config, {
      messages: buildFlowMessages({ imageUrls: effectiveImageUrls, todayPlans, recentMessages }),
      schemaName: 'feishu_homework_flow',
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          flow_type: { type: 'string', enum: ['today_assignment', 'completed_homework', 'unclear'] },
          confidence: { type: 'number' },
          reason: { type: 'string' },
          needs_clarification: { type: 'boolean' },
          clarification_question: { type: 'string' },
          matched_plan_ids: { type: 'array', items: { type: 'number' } },
          extracted_keywords: { type: 'array', items: { type: 'string' } },
          suggested_action: { type: 'string', enum: ['analyze_assignment_book', 'submit_and_grade', 'ask_student'] }
        },
        required: ['flow_type', 'confidence', 'reason', 'needs_clarification', 'clarification_question', 'matched_plan_ids', 'extracted_keywords', 'suggested_action']
      }
    });

    const result = finalizeFlowResult({
      result: {
        flow_type: parsed.flow_type,
        confidence: parsed.confidence || 0.5,
        reason: parsed.reason || '',
        needs_clarification: Boolean(parsed.needs_clarification),
        clarification_question: parsed.clarification_question || '',
        matched_plan_ids: Array.isArray(parsed.matched_plan_ids) ? parsed.matched_plan_ids : [],
        extracted_keywords: Array.isArray(parsed.extracted_keywords) ? parsed.extracted_keywords : [],
        suggested_action: parsed.suggested_action
      },
      heuristic,
      effectiveImageUrls,
      recentMessages,
      todayPlans,
      warnings: preparedImages.warnings
    });

    return {
      mode: 'ai',
      raw: {
        ...raw,
        image_input_warnings: preparedImages.warnings
      },
      result
    };
  } catch (error) {
    const openClawResult = await tryOpenClawFlowFallback({
      imageUrls: effectiveImageUrls,
      todayPlans,
      recentMessages,
      heuristic,
      effectiveImageUrls,
      warnings: preparedImages.warnings
    });
    if (openClawResult) {
      return openClawResult;
    }

    return {
      mode: 'heuristic_fallback',
      raw: {
        provider: 'heuristic',
        reason: 'vision_ai_failed:' + error.message,
        image_input_warnings: preparedImages.warnings
      },
      result: {
        ...heuristic,
        image_input_warnings: preparedImages.warnings
      }
    };
  }
}

module.exports = {
  classifyFeishuHomeworkFlow,
  buildMockClassifyResult
};
