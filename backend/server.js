const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { initDatabase } = require('./src/models/db');

const authRoutes = require('./src/routes/auth');
const tasksRoutes = require('./src/routes/tasks');
const pointsRoutes = require('./src/routes/points');
const rewardsRoutes = require('./src/routes/rewards');
const mysteryRoutes = require('./src/routes/mystery');
const achievementsRoutes = require('./src/routes/achievements').router;
const wrongQuestionsRoutes = require('./src/routes/wrongQuestions');
const homeworkRoutes = require('./src/routes/homework');
const homeworkAiRoutes = require('./src/routes/homeworkAi');
const feishuHomeworkRoutes = require('./src/routes/feishuHomework');
const fanrenRoutes = require('./src/routes/fanren');

const app = express();
const frontendDistPath = path.resolve(__dirname, '../frontend/dist');
const mediaRootPath = path.resolve('/home/luolb/.openclaw/media');
const serverErrorLogPath = path.resolve('/home/luolb/.openclaw/logs/xiaoxiong-backend-errors.log');

function appendServerErrorLog(label, payload) {
  try {
    const line = JSON.stringify({ ts: new Date().toISOString(), label, ...(payload || {}) });
    fs.appendFileSync(serverErrorLogPath, `${line}` + "`n", 'utf8');
  } catch {
  }
}


function resolveMediaPath(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;

  let candidate = raw;
  if (candidate.startsWith('file://')) {
    try {
      candidate = new URL(candidate).pathname;
    } catch {
      return null;
    }
  }

  const resolved = path.isAbsolute(candidate)
    ? path.resolve(candidate)
    : path.resolve(mediaRootPath, candidate);

  if (resolved !== mediaRootPath && !resolved.startsWith(`${mediaRootPath}${path.sep}`)) {
    return null;
  }

  return resolved;
}

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

app.get('/api/media', (req, res) => {
  const mediaPath = resolveMediaPath(req.query.path);
  if (!mediaPath) {
    return res.status(400).json({ success: false, error: 'path 无效' });
  }
  if (!fs.existsSync(mediaPath) || fs.statSync(mediaPath).isDirectory()) {
    return res.status(404).json({ success: false, error: '媒体文件不存在' });
  }

  res.sendFile(mediaPath);
});

app.use('/api/auth', authRoutes);
app.use('/api/tasks', tasksRoutes);
app.use('/api/points', pointsRoutes);
app.use('/api/rewards', rewardsRoutes);
app.use('/api/mystery-box', mysteryRoutes);
app.use('/api/achievements', achievementsRoutes);
app.use('/api/wrong-questions', wrongQuestionsRoutes);
app.use('/api/homework', homeworkRoutes);
app.use('/api/homework-ai', homeworkAiRoutes);
app.use('/api/feishu-homework', feishuHomeworkRoutes);
app.use('/api/fanren', fanrenRoutes);

if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));
  app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  appendServerErrorLog('server_error', {
    method: req.method,
    path: req.originalUrl,
    error: err?.message || String(err),
    stack: err?.stack || null
  });
  console.error('server error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ success: false, error: '服务器内部错误' });
});

process.on('unhandledRejection', (reason) => {
  appendServerErrorLog('unhandled_rejection', {
    error: reason?.message || String(reason),
    stack: reason?.stack || null
  });
  console.error('unhandled rejection:', reason);
});

process.on('uncaughtException', (error) => {
  appendServerErrorLog('uncaught_exception', {
    error: error?.message || String(error),
    stack: error?.stack || null
  });
  console.error('uncaught exception:', error);
});
async function startServer() {
  try {
    await initDatabase();
    console.log('database ready');

    app.listen(config.port, config.host, () => {
      console.log(`backend listening on http://${config.host}:${config.port}`);
    });
  } catch (error) {
    console.error('failed to start server:', error);
    process.exit(1);
  }
}

startServer();
