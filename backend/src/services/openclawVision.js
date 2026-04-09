const fs = require('fs/promises');
const path = require('path');
const { pathToFileURL } = require('url');

const OPENCLAW_HOME = process.env.OPENCLAW_HOME || path.join(process.env.HOME || '', '.openclaw');
const OPENCLAW_NPM_ROOT = process.env.OPENCLAW_NPM_ROOT || path.join(process.env.HOME || '', '.npm-global', 'lib', 'node_modules', 'openclaw');
const OPENCLAW_AGENT_IDS = ['xiaoxiong-homework', 'main'];
const OPENCLAW_PROVIDER = 'openai-codex';
const OPENCLAW_MODEL_CANDIDATES = [
  'gpt-5.1-codex-mini',
  'gpt-5.4',
  'gpt-5.1',
  'gpt-5.3-codex',
  'gpt-5.2',
  'gpt-5.1-codex-max'
];
const OPENCLAW_DISCOVERY_MODULE_CANDIDATES = [
  path.join(OPENCLAW_NPM_ROOT, 'dist', 'agents', 'pi-model-discovery-runtime.js'),
  path.join(OPENCLAW_NPM_ROOT, 'dist', 'plugin-sdk', 'model-auth-DRChqPX3.js')
];
const PI_AI_INDEX = path.join(OPENCLAW_NPM_ROOT, 'node_modules', '@mariozechner', 'pi-ai', 'dist', 'index.js');

const SUBJECT_ENUM = ['chinese', 'math', 'english'];
const FLOW_TYPE_ENUM = ['today_assignment', 'completed_homework', 'unclear'];
const ACTION_ENUM = ['analyze_assignment_book', 'submit_and_grade', 'ask_student'];
const ERROR_TYPE_ENUM = ['calculation', 'concept', 'reading', 'other'];
const DIFFICULTY_ENUM = ['easy', 'medium', 'hard'];
const COMPLETION_STATUS_ENUM = ['completed', 'partially_completed', 'unclear'];

let runtimePromise = null;
const OPENCLAW_TASK_TIMEOUT_MS = {
  classify: 35000,
  analyze_assignment: 50000,
  grade: 65000
};

function compactText(value, max = 400) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function logVision(label, payload) {
  console.error(`[xiaoxiong-openclaw-vision] ${label}`, safeJson(payload));
}

async function withTimeout(promise, timeoutMs, label) {
  if (!timeoutMs || timeoutMs <= 0) {
    return promise;
  }

  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}_timeout:${timeoutMs}`)), timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeJsonText(text) {
  const raw = String(text || '').trim();
  if (!raw) {
    throw new Error('empty_openclaw_output');
  }

  try {
    return JSON.parse(raw);
  } catch {}

  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(raw.slice(start, end + 1));
  }

  throw new Error(`invalid_openclaw_json:${raw.slice(0, 200)}`);
}

function pickAssistantText(message) {
  const blocks = Array.isArray(message?.content) ? message.content : [];
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
      return block.text.trim();
    }
  }
  return '';
}

function pickAuthProfile(store) {
  const profiles = store?.profiles || {};
  const lastGoodId = store?.lastGood?.[OPENCLAW_PROVIDER];
  if (lastGoodId && profiles[lastGoodId]?.access) {
    return profiles[lastGoodId];
  }

  for (const profile of Object.values(profiles)) {
    if (profile?.provider === OPENCLAW_PROVIDER && profile?.access) {
      return profile;
    }
  }

  return null;
}

function detectMimeType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

function isDataUrl(value) {
  return /^data:image\/[a-z0-9.+-]+;base64,/i.test(String(value || '').trim());
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim());
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveFirstExistingPath(candidates = []) {
  for (const candidate of candidates) {
    if (candidate && await fileExists(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function resolveImagePayload(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;

  if (isDataUrl(raw)) {
    const match = raw.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (!match) return null;
    return {
      mimeType: match[1],
      base64: match[2],
      source: 'data_url'
    };
  }

  if (isHttpUrl(raw)) {
    const response = await fetch(raw);
    if (!response.ok) {
      throw new Error(`download_failed:${response.status}`);
    }

    const contentType = (response.headers.get('content-type') || 'image/jpeg').split(';')[0];
    const arrayBuffer = await response.arrayBuffer();
    return {
      mimeType: contentType,
      base64: Buffer.from(arrayBuffer).toString('base64'),
      source: raw
    };
  }

  let filePath = raw;
  if (raw.startsWith('file://')) {
    filePath = decodeURIComponent(new URL(raw).pathname);
  }

  if (!(await fileExists(filePath))) {
    return null;
  }

  const buffer = await fs.readFile(filePath);
  return {
    mimeType: detectMimeType(filePath),
    base64: buffer.toString('base64'),
    source: filePath
  };
}

async function loadRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const discoveryModulePath = await resolveFirstExistingPath(OPENCLAW_DISCOVERY_MODULE_CANDIDATES);
      if (!discoveryModulePath) {
        throw new Error(`openclaw_discovery_module_missing:${OPENCLAW_NPM_ROOT}`);
      }
      if (!(await fileExists(PI_AI_INDEX))) {
        throw new Error(`openclaw_pi_ai_missing:${PI_AI_INDEX}`);
      }

      const sdk = await import(pathToFileURL(discoveryModulePath).href);
      const piAi = await import(pathToFileURL(PI_AI_INDEX).href);
      return {
        complete: piAi.complete,
        discoverAuthStorage: sdk.discoverAuthStorage || sdk.Hn,
        discoverModels: sdk.discoverModels || sdk.Un
      };
    })();
  }

  try {
    return await runtimePromise;
  } catch (error) {
    runtimePromise = null;
    throw error;
  }
}

async function resolveVisionRuntime() {
  const { discoverAuthStorage, discoverModels } = await loadRuntime();

  for (const agentId of OPENCLAW_AGENT_IDS) {
    const agentDir = path.join(OPENCLAW_HOME, 'agents', agentId, 'agent');
    const authProfilePath = path.join(agentDir, 'auth-profiles.json');
    if (!(await fileExists(authProfilePath))) {
      continue;
    }

    const authProfileStore = JSON.parse(await fs.readFile(authProfilePath, 'utf8'));
    const authProfile = pickAuthProfile(authProfileStore);
    if (!authProfile?.access) {
      continue;
    }

    const authStorage = discoverAuthStorage(agentDir);
    const registry = discoverModels(authStorage, agentDir);

    for (const modelId of OPENCLAW_MODEL_CANDIDATES) {
      const model = registry.find(OPENCLAW_PROVIDER, modelId);
      if (!model || !Array.isArray(model.input) || !model.input.includes('image')) {
        continue;
      }

      return {
        agentId,
        agentDir,
        apiKey: authProfile.access,
        model
      };
    }
  }

  return null;
}

async function hasOpenClawVisionCapability() {
  try {
    return Boolean(await resolveVisionRuntime());
  } catch {
    return false;
  }
}

async function invokeOpenClawJsonTask({ systemPrompt, prompt, imageUrls, maxTokens = 900, timeoutMs = 45000, taskName = 'generic' }) {
  const startedAt = Date.now();
  const runtime = await resolveVisionRuntime();
  if (!runtime) {
    return null;
  }

  const images = (await Promise.all((imageUrls || []).map(resolveImagePayload))).filter(Boolean);
  if (!images.length) {
    return null;
  }

  const content = [{ type: 'text', text: prompt }];
  for (const image of images) {
    content.push({ type: 'image', data: image.base64, mimeType: image.mimeType });
  }

  const { complete } = await loadRuntime();
  const message = await withTimeout(
    complete(
      runtime.model,
      {
        systemPrompt,
        messages: [
          {
            role: 'user',
            timestamp: Date.now(),
            content
          }
        ]
      },
      {
        apiKey: runtime.apiKey,
        maxTokens
      }
    ),
    timeoutMs,
    `openclaw_${taskName}`
  );

  const assistantText = pickAssistantText(message);
  logVision('task_completed', {
    task_name: taskName,
    elapsed_ms: Date.now() - startedAt,
    model: runtime.model.id,
    agent_id: runtime.agentId,
    image_count: images.length,
    max_tokens: maxTokens,
    usage: message.usage || null
  });

  return {
    parsed: normalizeJsonText(assistantText),
    raw: {
      provider: 'openclaw-direct',
      agent_id: runtime.agentId,
      model: runtime.model.id,
      usage: message.usage || null,
      assistant_text: assistantText
    }
  };
}

async function invokeLoggedOpenClawJsonTask(options) {
  const startedAt = Date.now();
  try {
    return await invokeOpenClawJsonTask(options);
  } catch (error) {
    logVision('task_failed', {
      task_name: options?.taskName || 'generic',
      elapsed_ms: Date.now() - startedAt,
      image_count: Array.isArray(options?.imageUrls) ? options.imageUrls.length : 0,
      max_tokens: options?.maxTokens || null,
      error: error?.message || String(error)
    });
    throw error;
  }
}

function normalizeSubject(value) {
  return SUBJECT_ENUM.includes(value) ? value : 'chinese';
}

function normalizeFlowType(value) {
  return FLOW_TYPE_ENUM.includes(value) ? value : 'unclear';
}

function normalizeAction(value, flowType) {
  if (ACTION_ENUM.includes(value)) {
    return value;
  }
  if (flowType === 'today_assignment') {
    return 'analyze_assignment_book';
  }
  if (flowType === 'completed_homework') {
    return 'submit_and_grade';
  }
  return 'ask_student';
}

function normalizeConfidence(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

async function classifyFeishuHomeworkWithOpenClaw({ imageUrls = [], todayPlans = [], recentMessages = [] }) {
  const planText = todayPlans.length
    ? todayPlans.map((item, index) => `${index + 1}. [${item.id}] ${item.subject || 'general'} / ${item.title || 'Untitled'} / ${item.content || ''}`).join('\n')
    : 'No confirmed written homework plans today.';
  const recentText = recentMessages.length
    ? recentMessages.slice(-6).map((item, index) => `${index + 1}. ${compactText(item, 160)}`).join('\n')
    : 'No recent group messages.';

  const payload = await invokeLoggedOpenClawJsonTask({
    systemPrompt: [
      'You classify homework-related group images.',
      'Return JSON only. No markdown. No extra prose.',
      'Use unclear only when the image really cannot be distinguished.',
      'If the image mainly shows a homework record sheet, assignment list, board note, notice, or task list, prefer today_assignment.',
      'If the image mainly shows a student answering questions, calculations, filled blanks, or completed workbook pages, prefer completed_homework.'
    ].join(' '),
    prompt: [
      'Classify the image batch and return JSON with keys: flow_type, confidence, reason, needs_clarification, clarification_question, matched_plan_ids, extracted_keywords, suggested_action.',
      `Today plans:\n${planText}`,
      `Recent messages:\n${recentText}`,
      'Rules:',
      '- flow_type must be one of today_assignment, completed_homework, unclear.',
      '- suggested_action must be one of analyze_assignment_book, submit_and_grade, ask_student.',
      '- matched_plan_ids must be an integer array.',
      '- extracted_keywords must be an array of short strings.',
      '- If flow_type is today_assignment or completed_homework, set needs_clarification to false unless the evidence is truly weak.',
      '- If flow_type is unclear, set needs_clarification to true and provide a short clarification_question.'
    ].join('\n\n'),
    imageUrls,
    maxTokens: 360,
    timeoutMs: OPENCLAW_TASK_TIMEOUT_MS.classify,
    taskName: 'classify'
  });

  if (!payload) {
    return null;
  }

  const parsed = payload.parsed || {};
  const flowType = normalizeFlowType(parsed.flow_type);
  const needsClarification = flowType === 'unclear' ? Boolean(parsed.needs_clarification ?? true) : false;

  return {
    mode: 'openclaw',
    raw: payload.raw,
    result: {
      flow_type: flowType,
      confidence: normalizeConfidence(parsed.confidence, 0.5),
      reason: String(parsed.reason || '').trim(),
      needs_clarification: needsClarification,
      clarification_question: needsClarification
        ? String(parsed.clarification_question || 'Please tell me whether this is a new homework page or a finished homework page.').trim()
        : '',
      matched_plan_ids: Array.isArray(parsed.matched_plan_ids)
        ? parsed.matched_plan_ids.map(value => Number(value)).filter(Number.isFinite)
        : [],
      extracted_keywords: Array.isArray(parsed.extracted_keywords)
        ? parsed.extracted_keywords.map(value => String(value)).filter(Boolean)
        : [],
      suggested_action: normalizeAction(parsed.suggested_action, flowType)
    }
  };
}

async function analyzeAssignmentBookWithOpenClaw({ userId, imageUrls = [], note, date }) {
  const payload = await invokeLoggedOpenClawJsonTask({
    systemPrompt: [
      'You extract today\'s written homework from elementary-school homework images.',
      'Return JSON only. No markdown. No extra prose.',
      'Only include assignments that are clearly visible in the image.',
      'Preserve the original handwritten shorthand instead of replacing it with generic labels.',
      'Keep page ranges, unit markers, numbers, and notebook abbreviations exactly as written when possible.',
      'If a subject block contains multiple numbered lines, return multiple items instead of merging them.',
      'If the note is a compact daily homework list with three vertical blocks and no explicit subject labels, prefer reading them as Chinese first, Math second, English third unless the text clearly says otherwise.',
      'Skip oral homework and skip anything unreadable.'
    ].join(' '),
    prompt: [
      'Return JSON with keys: date, confidence, subjects.',
      '- date should be the detected date if visible, otherwise use the provided fallback date.',
      '- subjects must be an array.',
      '- each subject item must contain subject and items.',
      '- subject must be one of chinese, math, english.',
      '- each item must contain title, content, assignment_type, status.',
      '- assignment_type must be written.',
      '- status must be pending.',
      '- Do not output generic titles like “语文作业”, “数学作业”, “英语作业” when the image contains a more specific handwritten item.',
      '- Keep handwritten tokens such as 习作, 复习8, 册P30-33, 订签M1卷 exactly if they are visible.',
      '- If a line is partially readable, keep the exact visible shorthand instead of expanding it into a guessed sentence.',
      `Fallback date: ${date}`,
      `Extra note: ${note || 'none'}`
    ].join('\n'),
    imageUrls,
    maxTokens: 1000,
    timeoutMs: OPENCLAW_TASK_TIMEOUT_MS.analyze_assignment,
    taskName: 'analyze_assignment'
  });

  if (!payload) {
    return null;
  }

  const parsed = payload.parsed || {};
  const subjects = Array.isArray(parsed.subjects)
    ? parsed.subjects
        .map(group => ({
          subject: normalizeSubject(group?.subject),
          items: Array.isArray(group?.items)
            ? group.items
                .map(item => ({
                  title: String(item?.title || 'Untitled homework').trim() || 'Untitled homework',
                  content: String(item?.content || '').trim(),
                  assignment_type: 'written',
                  status: 'pending'
                }))
                .filter(item => item.title || item.content)
            : []
        }))
        .filter(group => group.items.length > 0)
    : [];

  return {
    mode: 'openclaw',
    raw: payload.raw,
    result: {
      user_id: userId,
      date: String(parsed.date || date || '').trim() || date,
      source_images: imageUrls,
      confidence: normalizeConfidence(parsed.confidence, 0.5),
      provider: payload.raw.model,
      subjects
    }
  };
}

async function gradeWrittenHomeworkWithOpenClaw({ subject, imageUrls = [], planTitle, planContent, note }) {
  const payload = await invokeLoggedOpenClawJsonTask({
    systemPrompt: [
      'You grade completed elementary-school written homework from images.',
      'Return JSON only. No markdown. No extra prose.',
      'Base every field on visible evidence only.',
      'If the image is partially readable, keep the grading conservative and limit wrong_questions to what can really be seen.'
    ].join(' '),
    prompt: [
      'Return JSON with keys: subject, completion_status, confidence, grading, wrong_questions, feedback, reward_suggestion.',
      '- completion_status must be one of completed, partially_completed, unclear.',
      '- grading must contain score, total_questions, correct_count, wrong_count.',
      '- wrong_questions must be an array of objects with question_number, question_text, student_answer, correct_answer, error_type, analysis, difficulty, knowledge_point.',
      '- error_type must be one of calculation, concept, reading, other.',
      '- difficulty must be one of easy, medium, hard.',
      '- reward_suggestion must be null or an object with points and reason.',
      `Expected subject: ${subject || 'general'}`,
      `Plan title: ${planTitle || 'none'}`,
      `Plan content: ${planContent || 'none'}`,
      `Extra note: ${note || 'none'}`
    ].join('\n'),
    imageUrls,
    maxTokens: 1400,
    timeoutMs: OPENCLAW_TASK_TIMEOUT_MS.grade,
    taskName: 'grade'
  });

  if (!payload) {
    return null;
  }

  const parsed = payload.parsed || {};
  const grading = parsed.grading || {};
  const wrongQuestions = Array.isArray(parsed.wrong_questions)
    ? parsed.wrong_questions.map((item, index) => ({
        question_number: String(item?.question_number || `第${index + 1}题`).trim(),
        question_text: String(item?.question_text || `AI identified issue ${index + 1}`).trim(),
        student_answer: String(item?.student_answer || '').trim(),
        correct_answer: String(item?.correct_answer || '').trim(),
        error_type: ERROR_TYPE_ENUM.includes(item?.error_type) ? item.error_type : 'other',
        analysis: String(item?.analysis || 'Potential visible mistake.').trim(),
        difficulty: DIFFICULTY_ENUM.includes(item?.difficulty) ? item.difficulty : 'medium',
        knowledge_point: String(item?.knowledge_point || '').trim()
      }))
    : [];

  const rewardSuggestion = parsed.reward_suggestion && typeof parsed.reward_suggestion === 'object'
    ? {
        points: Number(parsed.reward_suggestion.points) || 0,
        reason: String(parsed.reward_suggestion.reason || '').trim()
      }
    : null;

  return {
    mode: 'openclaw',
    raw: payload.raw,
    result: {
      subject: String(parsed.subject || subject || 'general').trim() || 'general',
      plan_title: planTitle || 'Untitled homework',
      plan_content: planContent || '',
      source_images: imageUrls,
      completion_status: COMPLETION_STATUS_ENUM.includes(parsed.completion_status) ? parsed.completion_status : 'completed',
      confidence: normalizeConfidence(parsed.confidence, 0.6),
      grading: {
        score: Number(grading.score) || 0,
        total_questions: Number(grading.total_questions) || 0,
        correct_count: Number(grading.correct_count) || 0,
        wrong_count: Number(grading.wrong_count) || 0
      },
      wrong_questions: wrongQuestions,
      feedback: String(parsed.feedback || '').trim(),
      reward_suggestion: rewardSuggestion && rewardSuggestion.points > 0 ? rewardSuggestion : null
    }
  };
}

module.exports = {
  analyzeAssignmentBookWithOpenClaw,
  classifyFeishuHomeworkWithOpenClaw,
  gradeWrittenHomeworkWithOpenClaw,
  hasOpenClawVisionCapability
};
