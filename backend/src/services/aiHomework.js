const config = require('../../config');
const { resolveImageInputs } = require('./imageInput');
const { analyzeAssignmentBookWithOpenClaw, gradeWrittenHomeworkWithOpenClaw, hasOpenClawVisionCapability } = require('./openclawVision');

const AI_REQUEST_TIMEOUT_MS = 30000;

function buildMockAssignmentPlan({ userId, imageUrls = [], date }) {
  return {
    user_id: userId,
    date,
    source_images: imageUrls,
    confidence: 0.78,
    provider: 'mock',
    subjects: [
      {
        subject: 'chinese',
        items: [
          { title: '语文作业', content: '抄写词语并完成练习册对应页面', assignment_type: 'written', status: 'pending' }
        ]
      },
      {
        subject: 'math',
        items: [
          { title: '数学作业', content: '完成口算与练习题', assignment_type: 'written', status: 'pending' }
        ]
      },
      {
        subject: 'english',
        items: [
          { title: '英语作业', content: '抄写单词并完成 workbook', assignment_type: 'written', status: 'pending' }
        ]
      }
    ]
  };
}

function buildMockHomeworkGrading({ subject, imageUrls = [], planTitle, planContent }) {
  const baseBySubject = {
    math: {
      score: 88,
      total_questions: 20,
      correct_count: 17,
      wrong_count: 3,
      feedback: '整体完成不错，主要问题集中在进位和粗心。'
    },
    chinese: {
      score: 92,
      total_questions: 12,
      correct_count: 11,
      wrong_count: 1,
      feedback: '字词完成较好，个别字形需要再巩固。'
    },
    english: {
      score: 90,
      total_questions: 15,
      correct_count: 13,
      wrong_count: 2,
      feedback: '单词拼写整体不错，注意个别字母顺序。'
    }
  };

  const base = baseBySubject[subject] || {
    score: 85,
    total_questions: 10,
    correct_count: 8,
    wrong_count: 2,
    feedback: '作业已基本完成，仍有少量细节错误。'
  };

  const wrongQuestionTemplates = {
    math: [
      {
        question_number: '第1题',
        question_text: '45 + 28 = ?',
        student_answer: '63',
        correct_answer: '73',
        error_type: 'calculation',
        analysis: '进位计算错误',
        difficulty: 'easy',
        knowledge_point: '两位数进位加法'
      }
    ],
    chinese: [
      {
        question_number: '第1题',
        question_text: '默写词语：茂盛',
        student_answer: '冒盛',
        correct_answer: '茂盛',
        error_type: 'other',
        analysis: '形近字混淆',
        difficulty: 'easy',
        knowledge_point: '常用词字形辨析'
      }
    ],
    english: [
      {
        question_number: '第1题',
        question_text: 'spell: because',
        student_answer: 'becuse',
        correct_answer: 'because',
        error_type: 'other',
        analysis: '单词拼写遗漏字母',
        difficulty: 'easy',
        knowledge_point: '高频词拼写'
      }
    ]
  };

  return {
    subject,
    plan_title: planTitle || '未命名作业',
    plan_content: planContent || '',
    source_images: imageUrls,
    completion_status: 'completed',
    confidence: 0.81,
    grading: {
      score: base.score,
      total_questions: base.total_questions,
      correct_count: base.correct_count,
      wrong_count: base.wrong_count
    },
    wrong_questions: wrongQuestionTemplates[subject] || wrongQuestionTemplates.math,
    feedback: base.feedback,
    reward_suggestion: base.score >= 90 ? { points: 5, reason: '批改高分奖励' } : null
  };
}

function hasAiConfig() {
  return Boolean(config.aiBaseUrl && config.aiApiKey && config.aiModel);
}

function hasVisionAiConfig() {
  return Boolean(config.aiVisionEnabled);
}

async function fetchWithTimeout(url, options = {}, timeoutMs = AI_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`ai_request_timeout:${timeoutMs}`)), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

function withPreparedImageMetadata(payload, warnings, sourceImages) {
  if (!payload) return null;

  const result = payload.result ? { ...payload.result } : {};
  if (Array.isArray(sourceImages) && Object.prototype.hasOwnProperty.call(result, 'source_images')) {
    result.source_images = sourceImages;
  }
  result.image_input_warnings = warnings;

  return {
    ...payload,
    result,
    raw: {
      ...(payload.raw || {}),
      image_input_warnings: warnings
    }
  };
}

async function tryAnalyzeAssignmentFallback({ userId, imageUrls, note, date, sourceImages, warnings }) {
  if (!(await hasOpenClawVisionCapability())) {
    return null;
  }

  try {
    const payload = await analyzeAssignmentBookWithOpenClaw({ userId, imageUrls, note, date });
    return withPreparedImageMetadata(payload, warnings, sourceImages);
  } catch (error) {
    console.warn('openclaw assignment fallback failed:', error.message);
    return null;
  }
}

async function tryGradeHomeworkFallback({ subject, imageUrls, planTitle, planContent, note, sourceImages, warnings }) {
  if (!(await hasOpenClawVisionCapability())) {
    return null;
  }

  try {
    const payload = await gradeWrittenHomeworkWithOpenClaw({ subject, imageUrls, planTitle, planContent, note });
    return withPreparedImageMetadata(payload, warnings, sourceImages);
  } catch (error) {
    console.warn('openclaw grading fallback failed:', error.message);
    return null;
  }
}

function buildAssignmentMessages(imageUrls, note) {
  const content = [
    {
      type: 'input_text',
      text: `你是一个小学家庭作业识别助手。请从作业本/记录本图片中识别当天的语文、数学、英语书面作业，并严格输出 JSON。\n
要求：\n1. 只能提取图片里明确可见的作业；看不清就标记 unsure。\n2. 按 subject 分组，subject 仅允许 chinese/math/english。\n3. 每个 item 必须包含 title、content、assignment_type、status。\n4. assignment_type 先统一填 written。\n5. status 统一返回 pending。\n6. 返回格式必须是 JSON 对象：{ date, confidence, subjects }。\n7. 不要输出 markdown，不要解释。\n附加备注：${note || '无'}`
    }
  ];

  for (const url of imageUrls) {
    content.push({ type: 'input_image', image_url: url });
  }

  return [{ role: 'user', content }];
}

function buildGradingMessages({ subject, imageUrls, planTitle, planContent, note }) {
  const content = [
    {
      type: 'input_text',
      text: `你是一个小学家庭作业批改助手。请根据作业图片，对一份${subject}书面作业给出结构化批改结果，并严格输出 JSON。\n
已知作业标题：${planTitle || '未提供'}\n作业要求：${planContent || '未提供'}\n附加备注：${note || '无'}\n
要求：\n1. 只能根据图片中明确可见内容判断，不要胡编。\n2. 输出字段必须包含：subject、completion_status、confidence、grading、wrong_questions、feedback、reward_suggestion。\n3. grading 必须包含：score、total_questions、correct_count、wrong_count。\n4. wrong_questions 为数组，每项包含：question_text、student_answer、correct_answer、error_type、analysis、difficulty、knowledge_point。\n5. error_type 仅允许 calculation/concept/reading/other。\n6. difficulty 仅允许 easy/medium/hard。\n7. 若题目不可识别，可减少 wrong_questions 数量，但不要编造看不见的题。\n8. 不要输出 markdown，不要解释。`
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

async function requestResponsesApi({ messages, schemaName, schema, maxOutputTokens = 2000 }) {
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

  const res = await fetchWithTimeout(`${baseUrl}/responses`, {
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

  const chatRes = await fetchWithTimeout(`${baseUrl}/chat/completions`, {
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

async function analyzeAssignmentBook({ userId, imageUrls, note, date }) {
  const preparedImages = await resolveImageInputs(imageUrls);
  const effectiveImageUrls = preparedImages.resolvedInputs.length ? preparedImages.resolvedInputs : imageUrls;

  if (!hasVisionAiConfig()) {
    const openClawResult = await tryAnalyzeAssignmentFallback({
      userId,
      imageUrls: effectiveImageUrls,
      note,
      date,
      sourceImages: imageUrls,
      warnings: preparedImages.warnings
    });
    if (openClawResult) {
      return openClawResult;
    }

    return {
      result: {
        ...buildMockAssignmentPlan({ userId, imageUrls, date }),
        image_input_warnings: preparedImages.warnings
      },
      raw: {
        provider: 'heuristic',
        reason: config.aiEnabled ? 'vision_ai_unavailable' : 'ai config missing',
        image_input_warnings: preparedImages.warnings
      },
      mode: 'heuristic'
    };
  }

  try {
    const { raw, parsed } = await requestResponsesApi({
      messages: buildAssignmentMessages(effectiveImageUrls, note),
      schemaName: 'assignment_plan',
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          date: { type: 'string' },
          confidence: { type: 'number' },
          subjects: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                subject: { type: 'string', enum: ['chinese', 'math', 'english'] },
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      title: { type: 'string' },
                      content: { type: 'string' },
                      assignment_type: { type: 'string' },
                      status: { type: 'string' }
                    },
                    required: ['title', 'content', 'assignment_type', 'status']
                  }
                }
              },
              required: ['subject', 'items']
            }
          }
        },
        required: ['date', 'confidence', 'subjects']
      }
    });

    return {
      result: {
        user_id: userId,
        date: parsed.date || date,
        source_images: imageUrls,
        confidence: parsed.confidence || 0.5,
        provider: config.aiModel,
        subjects: parsed.subjects || [],
        image_input_warnings: preparedImages.warnings
      },
      raw: {
        ...raw,
        image_input_warnings: preparedImages.warnings
      },
      mode: 'ai'
    };
  } catch (error) {
    const openClawResult = await tryAnalyzeAssignmentFallback({
      userId,
      imageUrls: effectiveImageUrls,
      note,
      date,
      sourceImages: imageUrls,
      warnings: preparedImages.warnings
    });
    if (openClawResult) {
      return openClawResult;
    }

    throw error;
  }
}

async function gradeWrittenHomework({ subject, imageUrls, planTitle, planContent, note }) {
  const preparedImages = await resolveImageInputs(imageUrls);
  const effectiveImageUrls = preparedImages.resolvedInputs.length ? preparedImages.resolvedInputs : imageUrls;

  if (!hasVisionAiConfig()) {
    const openClawResult = await tryGradeHomeworkFallback({
      subject,
      imageUrls: effectiveImageUrls,
      planTitle,
      planContent,
      note,
      sourceImages: imageUrls,
      warnings: preparedImages.warnings
    });
    if (openClawResult) {
      return openClawResult;
    }

    return {
      result: {
        ...buildMockHomeworkGrading({ subject, imageUrls, planTitle, planContent }),
        image_input_warnings: preparedImages.warnings
      },
      raw: {
        provider: 'heuristic',
        reason: config.aiEnabled ? 'vision_ai_unavailable' : 'ai config missing',
        image_input_warnings: preparedImages.warnings
      },
      mode: 'heuristic'
    };
  }

  try {
    const { raw, parsed } = await requestResponsesApi({
      messages: buildGradingMessages({ subject, imageUrls: effectiveImageUrls, planTitle, planContent, note }),
      schemaName: 'homework_grading',
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          subject: { type: 'string' },
          completion_status: { type: 'string' },
          confidence: { type: 'number' },
          grading: {
            type: 'object',
            additionalProperties: false,
            properties: {
              score: { type: 'number' },
              total_questions: { type: 'number' },
              correct_count: { type: 'number' },
              wrong_count: { type: 'number' }
            },
            required: ['score', 'total_questions', 'correct_count', 'wrong_count']
          },
          wrong_questions: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                question_number: { type: 'string' },
                question_text: { type: 'string' },
                student_answer: { type: 'string' },
                correct_answer: { type: 'string' },
                error_type: { type: 'string', enum: ['calculation', 'concept', 'reading', 'other'] },
                analysis: { type: 'string' },
                difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
                knowledge_point: { type: 'string' }
              },
              required: ['question_number', 'question_text', 'student_answer', 'correct_answer', 'error_type', 'analysis', 'difficulty', 'knowledge_point']
            }
          },
          feedback: { type: 'string' },
          reward_suggestion: {
            anyOf: [
              {
                type: 'object',
                additionalProperties: false,
                properties: {
                  points: { type: 'number' },
                  reason: { type: 'string' }
                },
                required: ['points', 'reason']
              },
              { type: 'null' }
            ]
          }
        },
        required: ['subject', 'completion_status', 'confidence', 'grading', 'wrong_questions', 'feedback', 'reward_suggestion']
      }
    });

    return {
      result: {
        subject: parsed.subject || subject,
        plan_title: planTitle || 'Untitled homework',
        plan_content: planContent || '',
        source_images: imageUrls,
        completion_status: parsed.completion_status || 'completed',
        confidence: parsed.confidence || 0.6,
        grading: parsed.grading,
        wrong_questions: parsed.wrong_questions || [],
        feedback: parsed.feedback || '',
        reward_suggestion: parsed.reward_suggestion || null,
        image_input_warnings: preparedImages.warnings
      },
      raw: {
        ...raw,
        image_input_warnings: preparedImages.warnings
      },
      mode: 'ai'
    };
  } catch (error) {
    const openClawResult = await tryGradeHomeworkFallback({
      subject,
      imageUrls: effectiveImageUrls,
      planTitle,
      planContent,
      note,
      sourceImages: imageUrls,
      warnings: preparedImages.warnings
    });
    if (openClawResult) {
      return openClawResult;
    }

    throw error;
  }
}

module.exports = {
  analyzeAssignmentBook,
  buildMockAssignmentPlan,
  buildMockHomeworkGrading,
  gradeWrittenHomework,
  hasAiConfig,
  hasVisionAiConfig
};
