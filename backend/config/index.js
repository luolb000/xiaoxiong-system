const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

function readOpenClawProviderFallback() {
  const candidates = [
    path.join(process.env.HOME || '', '.openclaw', 'agents', 'xiaoxiong-homework', 'agent', 'models.json'),
    path.join(process.env.HOME || '', '.openclaw', 'agents', 'main', 'agent', 'models.json'),
    path.join(process.env.HOME || '', '.openclaw', 'openclaw.json')
  ];

  for (const file of candidates) {
    try {
      if (!file || !fs.existsSync(file)) continue;
      const json = JSON.parse(fs.readFileSync(file, 'utf8'));
      const providers = json?.providers || json?.models?.providers || {};
      for (const provider of Object.values(providers)) {
        const models = Array.isArray(provider?.models) ? provider.models : [];
        const visualModel = models.find(model => Array.isArray(model?.input) && model.input.includes('image'));
        if (provider?.baseUrl && provider?.apiKey && visualModel?.id) {
          return {
            aiBaseUrl: provider.baseUrl,
            aiApiKey: provider.apiKey,
            aiModel: visualModel.id,
            aiSupportsImage: true
          };
        }
      }
    } catch {}
  }

  return {
    aiBaseUrl: '',
    aiApiKey: '',
    aiModel: '',
    aiSupportsImage: false
  };
}

const fallback = readOpenClawProviderFallback();
const preferredOpenAI = {
  aiBaseUrl: process.env.OPENAI_BASE_URL || '',
  aiApiKey: process.env.OPENAI_API_KEY || '',
  aiModel: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
  aiSupportsImage: process.env.OPENAI_SUPPORTS_IMAGE !== 'false'
};
const envAiModel = process.env.AI_MODEL || fallback.aiModel || '';
const envAiSupportsImage = process.env.AI_SUPPORTS_IMAGE
  ? process.env.AI_SUPPORTS_IMAGE === 'true'
  : fallback.aiSupportsImage;
const effective = preferredOpenAI.aiBaseUrl && preferredOpenAI.aiApiKey
  ? preferredOpenAI
  : {
      aiBaseUrl: process.env.AI_BASE_URL || fallback.aiBaseUrl || '',
      aiApiKey: process.env.AI_API_KEY || fallback.aiApiKey || '',
      aiModel: envAiModel,
      aiSupportsImage: envAiSupportsImage
    };

module.exports = {
  port: process.env.PORT || 3000,
  host: process.env.HOST || '0.0.0.0',
  dbPath: process.env.DB_PATH || './data/xiaoxiong.db',
  jwtSecret: process.env.JWT_SECRET || 'xiaoxiong-secret-key-2026',
  jwtExpiresIn: '7d',
  dailyResetTime: '00:00',
  streakStartHour: 18,
  maxDailyPoints: 50,
  pointsExpireDays: 7,
  aiBaseUrl: effective.aiBaseUrl,
  aiApiKey: effective.aiApiKey,
  aiModel: effective.aiModel,
  aiSupportsImage: Boolean(effective.aiSupportsImage),
  aiEnabled: process.env.AI_ENABLED === 'true' || Boolean(effective.aiBaseUrl && effective.aiApiKey && effective.aiModel),
  aiVisionEnabled: Boolean(effective.aiBaseUrl && effective.aiApiKey && effective.aiModel && effective.aiSupportsImage)
};
