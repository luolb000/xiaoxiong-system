const sqlite3 = require('sqlite3').verbose();
const config = require('../../config');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const dbDir = path.dirname(config.dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new sqlite3.Database(config.dbPath);

const defaultTasks = [
  { title: '按时完成作业', description: '18:00前提交作业', points: 5, subject: 'general', is_required: 1 },
  { title: '作业全对', description: '本次作业正确率100%', points: 5, subject: 'general', is_required: 0 },
  { title: '整理错题', description: '将错题整理到错题本', points: 3, subject: 'general', is_required: 0 },
  { title: '复习错题', description: '完成今日错题复习', points: 5, subject: 'general', is_required: 0 },
  { title: '22:00前睡觉', description: '打卡确认', points: 3, subject: 'general', is_required: 1 },
  { title: '整理书包', description: '整理第二天书包', points: 2, subject: 'general', is_required: 1 },
  { title: '晨读/晚读', description: '阅读课外书籍15分钟', points: 3, subject: 'general', is_required: 0 },
  { title: '家务帮助', description: '帮助家长做家务', points: 2, subject: 'general', is_required: 0 }
];

const defaultRandomTasks = [
  { title: '幸运暴击！', description: '完成作业后触发了幸运暴击', points: 15, subject: 'general', is_required: 0 },
  { title: '学习加成', description: '额外学习10分钟', points: 8, subject: 'general', is_required: 0 },
  { title: '专注之星', description: '连续学习不间断', points: 10, subject: 'general', is_required: 0 },
  { title: '早鸟奖励', description: '早起学习额外奖励', points: 12, subject: 'general', is_required: 0 },
  { title: '复习小能手', description: '复习昨日错题', points: 6, subject: 'general', is_required: 0 }
];

const defaultRewards = [
  { name: '5分钟游戏时间', description: '增加5分钟游戏时间', reward_type: 'privilege', cost: 10, value: '5' },
  { name: '15分钟游戏时间', description: '增加15分钟游戏时间', reward_type: 'privilege', cost: 25, value: '15' },
  { name: '30分钟游戏时间', description: '增加30分钟游戏时间', reward_type: 'privilege', cost: 50, value: '30' },
  { name: '免作业卡(1次)', description: '免做一次作业', reward_type: 'card', cost: 100, value: '1' },
  { name: '积分加倍卡', description: '下次任务积分翻倍', reward_type: 'card', cost: 30, value: '2' },
  { name: '玩具选择权', description: '选择一件小玩具', reward_type: 'gift', cost: 200, value: '-' },
  { name: '现金10元', description: '现金奖励10元', reward_type: 'cash', cost: 100, value: '10' },
  { name: '现金20元', description: '现金奖励20元', reward_type: 'cash', cost: 180, value: '20' },
  { name: '小零食', description: '选择一份小零食', reward_type: 'gift', cost: 50, value: '-' }
];

const defaultBoxes = [
  {
    name: '小盲盒',
    cost: 20,
    box_type: 'small',
    prizes: JSON.stringify([
      { level: 'copper', name: '5积分', min: 5, max: 10, probability: 0.60 },
      { level: 'silver', name: '20积分', min: 20, max: 30, probability: 0.30 },
      { level: 'gold', name: '50积分', min: 50, max: 50, probability: 0.09 },
      { level: 'super', name: '100积分+神秘大奖', min: 100, max: 100, probability: 0.01 }
    ])
  },
  {
    name: '大盲盒',
    cost: 50,
    box_type: 'large',
    prizes: JSON.stringify([
      { level: 'copper', name: '10积分', min: 10, max: 20, probability: 0.50 },
      { level: 'silver', name: '30积分', min: 30, max: 50, probability: 0.35 },
      { level: 'gold', name: '80积分', min: 80, max: 80, probability: 0.14 },
      { level: 'super', name: '200积分+神秘大奖', min: 200, max: 200, probability: 0.01 }
    ])
  }
];

const defaultConfig = [
  { key: 'daily_reset_time', value: '00:00', description: '每日重置时间' },
  { key: 'streak_start_hour', value: '18:00', description: '连胜计算开始时间' },
  { key: 'max_daily_points', value: '50', description: '每日积分上限' },
  { key: 'points_expire_days', value: '7', description: '积分过期天数' }
];

const defaultAchievements = [
  { name: '初出茅庐', description: '累计获得100积分', icon: '🌟', condition_type: 'points_total', condition_value: '100', reward_points: 10, is_secret: 0 },
  { name: '小有成就', description: '累计获得500积分', icon: '⭐', condition_type: 'points_total', condition_value: '500', reward_points: 30, is_secret: 0 },
  { name: '学富五车', description: '累计获得1000积分', icon: '🏆', condition_type: 'points_total', condition_value: '1000', reward_points: 50, is_secret: 0 },
  { name: '连续达人', description: '连续7天打卡', icon: '🔥', condition_type: 'streak_days', condition_value: '7', reward_points: 20, is_secret: 0 },
  { name: '坚持不懈', description: '连续30天打卡', icon: '💪', condition_type: 'streak_days', condition_value: '30', reward_points: 100, is_secret: 0 },
  { name: '任务狂人', description: '完成50个任务', icon: '🎯', condition_type: 'tasks_completed', condition_value: '50', reward_points: 25, is_secret: 0 },
  { name: '学霸养成', description: '完成100个任务', icon: '📚', condition_type: 'tasks_completed', condition_value: '100', reward_points: 50, is_secret: 0 },
  { name: '神秘成就1', description: '（未解锁）', icon: '❓', condition_type: 'points_total', condition_value: '2000', reward_points: 200, is_secret: 1 },
  { name: '神秘成就2', description: '（未解锁）', icon: '❓', condition_type: 'streak_days', condition_value: '100', reward_points: 300, is_secret: 1 }
];

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

function normalizeHomeworkGroupToken(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\u3000]+/g, ' ')
    .replace(/[~`!@#$%^&*()_+\-=[\]{};:'",.<>/?\\|]/g, '');
}

function buildHomeworkPlanGroupKey(plan = {}) {
  const date = String(plan.date || '').trim();
  const subject = normalizeHomeworkGroupToken(plan.subject || 'general');
  const title = normalizeHomeworkGroupToken(plan.title || '');
  const content = normalizeHomeworkGroupToken(plan.content || '');
  return [date || 'unknown-date', subject || 'general', title || 'untitled', content.slice(0, 40) || 'no-content'].join('|');
}

async function transaction(work) {
  await run('BEGIN IMMEDIATE');
  try {
    const result = await work({ run, get, all });
    await run('COMMIT');
    return result;
  } catch (error) {
    try {
      await run('ROLLBACK');
    } catch (_) {}
    throw error;
  }
}

async function ensureColumn(table, column, definition) {
  const columns = await new Promise((resolve, reject) => {
    db.all(`PRAGMA table_info(${table})`, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });

  if (!columns.some(col => col.name === column)) {
    await run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function ensureDailyLogsSchema() {
  const schema = await get(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'daily_logs'`);
  const rawSql = String(schema?.sql || '').toLowerCase();
  const needsStatusExpansion = rawSql && (!rawSql.includes("'submitted'") || !rawSql.includes("'rejected'"));

  if (needsStatusExpansion) {
    await run('ALTER TABLE daily_logs RENAME TO daily_logs_legacy');
    await run(`
      CREATE TABLE daily_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id),
        task_id INTEGER REFERENCES tasks(id),
        status TEXT CHECK(status IN ('pending', 'submitted', 'completed', 'rejected', 'missed', 'skipped')) DEFAULT 'pending',
        points_earned INTEGER DEFAULT 0,
        note TEXT,
        completed_at DATETIME,
        date DATE NOT NULL,
        submitted_at DATETIME,
        reviewed_at DATETIME,
        reviewed_by INTEGER REFERENCES users(id),
        review_note TEXT,
        UNIQUE(user_id, task_id, date)
      )
    `);
    await run(`
      INSERT INTO daily_logs (
        id, user_id, task_id, status, points_earned, note, completed_at, date,
        submitted_at, reviewed_at, reviewed_by, review_note
      )
      SELECT
        id,
        user_id,
        task_id,
        CASE
          WHEN status = 'completed' THEN 'completed'
          WHEN status = 'missed' THEN 'missed'
          WHEN status = 'skipped' THEN 'skipped'
          ELSE 'pending'
        END,
        COALESCE(points_earned, 0),
        note,
        completed_at,
        date,
        CASE
          WHEN status = 'completed' THEN completed_at
          ELSE NULL
        END,
        CASE
          WHEN status = 'completed' THEN completed_at
          ELSE NULL
        END,
        NULL,
        NULL
      FROM daily_logs_legacy
    `);
    await run('DROP TABLE daily_logs_legacy');
  }

  await ensureColumn('daily_logs', 'submitted_at', 'DATETIME');
  await ensureColumn('daily_logs', 'reviewed_at', 'DATETIME');
  await ensureColumn('daily_logs', 'reviewed_by', 'INTEGER REFERENCES users(id)');
  await ensureColumn('daily_logs', 'review_note', 'TEXT');
}

async function ensureTaskScheduleSchema() {
  await ensureColumn('tasks', 'schedule_type', "TEXT DEFAULT 'daily'");
  await ensureColumn('tasks', 'schedule_config', "TEXT DEFAULT '{}'");
  await ensureColumn('tasks', 'schedule_start_date', 'DATE');
  await ensureColumn('tasks', 'schedule_end_date', 'DATE');
  await ensureColumn('tasks', 'deleted_at', 'DATETIME');

  await run(`
    UPDATE tasks
    SET schedule_type = 'daily'
    WHERE schedule_type IS NULL OR TRIM(schedule_type) = ''
  `);

  await run(`
    UPDATE tasks
    SET schedule_config = '{}'
    WHERE schedule_config IS NULL OR TRIM(schedule_config) = ''
  `);
}

async function ensurePointTransactionSchema() {
  const schema = await get(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'point_transactions'`);
  const rawSql = String(schema?.sql || '').toLowerCase();
  const hasReferenceType = rawSql.includes('reference_type');
  const hasGameTypes = rawSql.includes("'game_spend'") && rawSql.includes("'game_reward'");

  if (rawSql && (!hasReferenceType || !hasGameTypes)) {
    await run('ALTER TABLE point_transactions RENAME TO point_transactions_legacy');
    await run(`
      CREATE TABLE point_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id),
        amount INTEGER NOT NULL,
        transaction_type TEXT CHECK(transaction_type IN ('task', 'reward', 'exchange', 'bonus', 'streak', 'penalty', 'system', 'game_spend', 'game_reward')),
        description TEXT,
        related_id INTEGER,
        reference_type TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await run(`
      INSERT INTO point_transactions (id, user_id, amount, transaction_type, description, related_id, reference_type, created_at)
      SELECT
        id,
        user_id,
        amount,
        CASE
          WHEN transaction_type IN ('task', 'reward', 'exchange', 'bonus', 'streak', 'penalty', 'system', 'game_spend', 'game_reward')
            THEN transaction_type
          ELSE 'system'
        END,
        description,
        related_id,
        ${hasReferenceType ? 'reference_type' : 'NULL'},
        created_at
      FROM point_transactions_legacy
    `);
    await run('DROP TABLE point_transactions_legacy');
    await run(`CREATE INDEX IF NOT EXISTS idx_user_date ON point_transactions(user_id, created_at)`);
  }

  await ensureColumn('point_transactions', 'reference_type', 'TEXT');

  await run(`
    UPDATE point_transactions
    SET reference_type = 'custom_reward'
    WHERE reference_type IS NULL
      AND transaction_type = 'bonus'
      AND description LIKE '家长发放%奖励：%'
  `);
}

async function ensureCustomRewardsSchema() {
  await ensureColumn('custom_rewards', 'exam_subject', 'TEXT');
  await ensureColumn('custom_rewards', 'exam_score', 'INTEGER');
  await ensureColumn('custom_rewards', 'exam_type', 'TEXT');
}

async function ensureHomeworkAiSchema() {
  await ensureColumn('homework_submissions', 'sync_key', 'TEXT');
  await ensureColumn('daily_assignment_plans', 'group_key', 'TEXT');
  await ensureColumn('daily_assignment_plans', 'sync_key', 'TEXT');
  await ensureColumn('daily_assignment_plans', 'completion_mode', 'TEXT');
  await ensureColumn('daily_assignment_plans', 'manual_completed_at', 'DATETIME');
  await ensureColumn('daily_assignment_plans', 'manual_completed_by', 'INTEGER REFERENCES users(id)');
  await ensureColumn('daily_assignment_plans', 'manual_completed_note', 'TEXT');
  await ensureColumn('daily_assignment_plans', 'updated_at', 'DATETIME');
  await ensureColumn('homework_submissions', 'plan_id', 'INTEGER REFERENCES daily_assignment_plans(id)');
  await ensureColumn('homework_submissions', 'updated_at', 'DATETIME');
  await ensureColumn('wrong_questions', 'sync_key', 'TEXT');

  await run(`
    CREATE TABLE IF NOT EXISTS homework_submission_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id INTEGER REFERENCES homework_submissions(id) ON DELETE CASCADE,
      image_index INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      plan_id INTEGER REFERENCES daily_assignment_plans(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(submission_id, image_index)
    )
  `);

  await run(`CREATE INDEX IF NOT EXISTS idx_submission_images_submission ON homework_submission_images(submission_id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_submission_images_plan ON homework_submission_images(plan_id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_homework_submissions_sync_key ON homework_submissions(sync_key)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_daily_assignment_plans_sync_key ON daily_assignment_plans(sync_key)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_wrong_questions_sync_key ON wrong_questions(sync_key)`);

  const planRows = await all(
    `SELECT id, date, subject, title, content, group_key
     FROM daily_assignment_plans
     WHERE group_key IS NULL OR group_key = ''`
  );

  for (const plan of planRows) {
    const groupKey = buildHomeworkPlanGroupKey(plan);
    await run('UPDATE daily_assignment_plans SET group_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [groupKey, plan.id]);
  }
}

async function ensureFanrenSchema() {
  await ensureColumn('fanren_profiles', 'realm_key', "TEXT NOT NULL DEFAULT 'lianqi'");
  await ensureColumn('fanren_profiles', 'game_level', 'INTEGER DEFAULT 1');
  await ensureColumn('fanren_profiles', 'game_exp', 'INTEGER DEFAULT 0');
  await ensureColumn('fanren_profiles', 'current_dungeon_key', "TEXT DEFAULT 'lianqi'");
  await ensureColumn('fanren_profiles', 'pity_counter', 'INTEGER DEFAULT 0');
  await ensureColumn('fanren_profiles', 'loadout_json', "TEXT DEFAULT '{\"skillKey\":\"changchun\",\"manualKey\":\"changchun\",\"equipmentKeys\":[\"qingzhu\",\"xutian\"],\"primaryArtifactKey\":\"qingzhu\",\"secondaryArtifactKey\":\"xutian\"}'");
  await ensureColumn('fanren_profiles', 'updated_at', 'DATETIME');

  await run(`
    UPDATE fanren_profiles
    SET realm_key = 'lianqi'
    WHERE realm_key IN ('qi_refining', 'qi refining', 'qi-refining')
       OR realm_key IS NULL
       OR TRIM(realm_key) = ''
  `);

  await run(`
    UPDATE fanren_profiles
    SET current_dungeon_key = 'lianqi'
    WHERE current_dungeon_key IN ('tai_nan_meet', 'tai nan meet', 'qi_refining')
       OR current_dungeon_key IS NULL
       OR TRIM(current_dungeon_key) = ''
  `);

  await run(`
    UPDATE fanren_profiles
    SET loadout_json = '{"skillKey":"changchun","manualKey":"changchun","equipmentKeys":["qingzhu","xutian"],"primaryArtifactKey":"qingzhu","secondaryArtifactKey":"xutian"}'
    WHERE loadout_json IS NULL
       OR TRIM(loadout_json) = ''
       OR loadout_json LIKE '%changchun_gong%'
       OR loadout_json LIKE '%equipmentKeys":[]%'
  `);

  await ensureColumn('fanren_inventory', 'updated_at', 'DATETIME');
  await ensureColumn('fanren_battle_logs', 'created_at', 'DATETIME DEFAULT CURRENT_TIMESTAMP');
  await ensureColumn('fanren_boss_memories', 'updated_at', 'DATETIME DEFAULT CURRENT_TIMESTAMP');
}

async function dedupeReferenceTable({ table, keyColumns, relatedUpdates = [] }) {
  const keysExpr = keyColumns.join(', ');
  const duplicates = await new Promise((resolve, reject) => {
    db.all(
      `SELECT MIN(id) AS keep_id, GROUP_CONCAT(id) AS ids, ${keysExpr}
       FROM ${table}
       GROUP BY ${keysExpr}
       HAVING COUNT(*) > 1`,
      (err, rows) => {
        if (err) reject(err);
        else resolve(rows || []);
      }
    );
  });

  for (const row of duplicates) {
    const ids = String(row.ids)
      .split(',')
      .map(id => Number(id))
      .filter(id => id && id !== row.keep_id);

    if (!ids.length) continue;

    for (const rel of relatedUpdates) {
      const placeholders = ids.map(() => '?').join(',');
      await run(
        `UPDATE ${rel.table} SET ${rel.column} = ? WHERE ${rel.column} IN (${placeholders})`,
        [row.keep_id, ...ids]
      );
    }

    const placeholders = ids.map(() => '?').join(',');
    await run(`DELETE FROM ${table} WHERE id IN (${placeholders})`, ids);
  }
}

async function seedIfEmpty(table, seeds, insertSql, mapParams) {
  const result = await get(`SELECT COUNT(*) AS count FROM ${table}`);
  if (result && result.count > 0) return;

  for (const item of seeds) {
    await run(insertSql, mapParams(item));
  }
}

async function ensureDefaultUser({ username, password, role, nickname }, options = {}) {
  const normalizedUsername = String(username || '').trim();
  if (!normalizedUsername || !password || !role) {
    return null;
  }

  const existing = await get(
    'SELECT id, username, role, nickname FROM users WHERE lower(username) = lower(?)',
    [normalizedUsername]
  );

  if (!existing) {
    const passwordHash = await bcrypt.hash(password, 10);
    const insert = await run(
      `INSERT INTO users (username, password_hash, role, nickname)
       VALUES (?, ?, ?, ?)`,
      [normalizedUsername, passwordHash, role, nickname || normalizedUsername]
    );
    return insert.lastID;
  }

  const updates = [];
  const params = [];
  if (role && existing.role !== role) {
    updates.push('role = ?');
    params.push(role);
  }
  if (nickname && existing.nickname !== nickname) {
    updates.push('nickname = ?');
    params.push(nickname);
  }
  if (options.resetPassword) {
    const passwordHash = await bcrypt.hash(password, 10);
    updates.push('password_hash = ?');
    params.push(passwordHash);
  }

  if (updates.length) {
    updates.push('updated_at = CURRENT_TIMESTAMP');
    await run(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, [...params, existing.id]);
  }

  return existing.id;
}

async function ensureDefaultAccounts() {
  await ensureDefaultUser({
    username: 'xiaoxiong',
    password: '123456',
    role: 'student',
    nickname: '小熊'
  });

  await ensureDefaultUser({
    username: 'parent',
    password: '123456',
    role: 'parent',
    nickname: '家长'
  });

  await ensureDefaultUser({
    username: 'Richard',
    password: '123456',
    role: 'student',
    nickname: 'Richard'
  }, { resetPassword: true });
}

async function initDatabase() {
  await run('PRAGMA foreign_keys = OFF');

  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT CHECK(role IN ('student', 'parent', 'admin')) DEFAULT 'student',
      nickname TEXT,
      avatar_url TEXT,
      level INTEGER DEFAULT 1,
      experience INTEGER DEFAULT 0,
      current_points INTEGER DEFAULT 0,
      total_points INTEGER DEFAULT 0,
      streak_days INTEGER DEFAULT 0,
      last_active_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`CREATE INDEX IF NOT EXISTS idx_username ON users(username)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_role ON users(role)`);

  await run(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      task_type TEXT CHECK(task_type IN ('daily', 'random', 'achievement')) DEFAULT 'daily',
      subject TEXT CHECK(subject IN ('chinese', 'math', 'english', 'general')),
      points INTEGER DEFAULT 0,
      is_required INTEGER DEFAULT 1,
      schedule_type TEXT DEFAULT 'daily',
      schedule_config TEXT DEFAULT '{}',
      schedule_start_date DATE,
      schedule_end_date DATE,
      trigger_type TEXT,
      trigger_params TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS daily_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      task_id INTEGER REFERENCES tasks(id),
      status TEXT CHECK(status IN ('pending', 'submitted', 'completed', 'rejected', 'missed', 'skipped')) DEFAULT 'pending',
      points_earned INTEGER DEFAULT 0,
      note TEXT,
      completed_at DATETIME,
      submitted_at DATETIME,
      reviewed_at DATETIME,
      reviewed_by INTEGER REFERENCES users(id),
      review_note TEXT,
      date DATE NOT NULL,
      UNIQUE(user_id, task_id, date)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS point_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      amount INTEGER NOT NULL,
      transaction_type TEXT CHECK(transaction_type IN ('task', 'reward', 'exchange', 'bonus', 'streak', 'penalty', 'system', 'game_spend', 'game_reward')),
      description TEXT,
      related_id INTEGER,
      reference_type TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_user_date ON point_transactions(user_id, created_at)`);

  await run(`
    CREATE TABLE IF NOT EXISTS custom_rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES users(id),
      awarded_by INTEGER NOT NULL REFERENCES users(id),
      reward_category TEXT CHECK(reward_category IN ('exam', 'other')) NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      points INTEGER NOT NULL,
      reward_date DATE NOT NULL,
      exam_subject TEXT,
      exam_score INTEGER,
      exam_type TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_custom_rewards_student_date ON custom_rewards(student_id, reward_date, created_at)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_custom_rewards_awarded_by ON custom_rewards(awarded_by, created_at)`);

  await run(`
    CREATE TABLE IF NOT EXISTS rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      reward_type TEXT CHECK(reward_type IN ('points', 'gift', 'cash', 'privilege', 'card')),
      cost INTEGER DEFAULT 0,
      value TEXT,
      stock INTEGER DEFAULT -1,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS mystery_boxes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      cost INTEGER DEFAULT 0,
      box_type TEXT CHECK(box_type IN ('small', 'medium', 'large', 'super')),
      prizes TEXT NOT NULL,
      is_active INTEGER DEFAULT 1
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS mystery_draws (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      box_id INTEGER REFERENCES mystery_boxes(id),
      prize_level TEXT,
      prize_name TEXT,
      prize_value INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      icon TEXT,
      condition_type TEXT NOT NULL,
      condition_value TEXT NOT NULL,
      reward_points INTEGER DEFAULT 0,
      is_secret INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS user_achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      achievement_id INTEGER REFERENCES achievements(id),
      achieved_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, achievement_id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS wrong_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      subject TEXT CHECK(subject IN ('chinese', 'math', 'english')),
      grade_level INTEGER,
      question_text TEXT,
      question_image TEXT,
      answer TEXT,
      wrong_answer TEXT,
      error_type TEXT CHECK(error_type IN ('calculation', 'concept', 'reading', 'other')),
      analysis TEXT,
      difficulty TEXT CHECK(difficulty IN ('easy', 'medium', 'hard')) DEFAULT 'medium',
      mastery TEXT CHECK(mastery IN ('new', 'learning', 'mastered')) DEFAULT 'new',
      review_count INTEGER DEFAULT 0,
      correct_count INTEGER DEFAULT 0,
      next_review_date DATE,
      review_schedule TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      mastered_at DATETIME
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS homework (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      subject TEXT,
      title TEXT,
      content TEXT,
      image_urls TEXT,
      expected_duration INTEGER,
      status TEXT CHECK(status IN ('pending', 'submitted', 'checked')) DEFAULT 'pending',
      score INTEGER,
      parent_feedback TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      due_date DATE,
      submitted_at DATETIME,
      checked_at DATETIME
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT,
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS homework_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      homework_id INTEGER REFERENCES homework(id),
      user_id INTEGER REFERENCES users(id),
      subject TEXT,
      submission_type TEXT CHECK(submission_type IN ('assignment_book', 'written_homework')),
      image_urls TEXT,
      raw_ai_result TEXT,
      parsed_result TEXT,
      completion_status TEXT DEFAULT 'pending',
      grading_status TEXT DEFAULT 'pending',
      score INTEGER,
      feedback TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS daily_assignment_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      date DATE NOT NULL,
      source_submission_id INTEGER REFERENCES homework_submissions(id),
      subject TEXT,
      title TEXT,
      content TEXT,
      assignment_type TEXT DEFAULT 'written',
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS message_homework_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT NOT NULL,
      student_id INTEGER REFERENCES users(id),
      status TEXT DEFAULT 'pending',
      question_type TEXT,
      question_text TEXT,
      context_json TEXT,
      resolution_text TEXT,
      resolved_action TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS fanren_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      realm_key TEXT NOT NULL DEFAULT 'lianqi',
      game_level INTEGER DEFAULT 1,
      game_exp INTEGER DEFAULT 0,
      current_dungeon_key TEXT DEFAULT 'lianqi',
      pity_counter INTEGER DEFAULT 0,
      loadout_json TEXT DEFAULT '{"skillKey":"changchun","manualKey":"changchun","equipmentKeys":["qingzhu","xutian"],"primaryArtifactKey":"qingzhu","secondaryArtifactKey":"xutian"}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS fanren_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_key TEXT NOT NULL,
      item_type TEXT NOT NULL,
      rarity TEXT,
      quantity INTEGER DEFAULT 1,
      source_battle_log_id INTEGER REFERENCES fanren_battle_logs(id),
      metadata_json TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, item_key)
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_fanren_inventory_user ON fanren_inventory(user_id, item_type)`);

  await run(`
    CREATE TABLE IF NOT EXISTS fanren_battle_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      dungeon_key TEXT NOT NULL,
      boss_key TEXT NOT NULL,
      boss_name TEXT NOT NULL,
      boss_tier TEXT NOT NULL,
      mana_investment INTEGER NOT NULL,
      mana_consumed INTEGER NOT NULL,
      result TEXT CHECK(result IN ('victory', 'defeat')) NOT NULL,
      exp_gained INTEGER DEFAULT 0,
      reward_points INTEGER DEFAULT 0,
      drop_item_key TEXT,
      drop_item_name TEXT,
      drop_item_type TEXT,
      damage_report_json TEXT,
      snapshot_json TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_fanren_battle_logs_user ON fanren_battle_logs(user_id, created_at DESC)`);

  await run(`
    CREATE TABLE IF NOT EXISTS fanren_boss_memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      boss_key TEXT NOT NULL,
      boss_name TEXT NOT NULL,
      stack_count INTEGER DEFAULT 0,
      damage_bonus REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, boss_key)
    )
  `);
  await run(`CREATE INDEX IF NOT EXISTS idx_fanren_boss_memories_user ON fanren_boss_memories(user_id, updated_at DESC)`);

  await ensureColumn('achievements', 'is_active', 'INTEGER DEFAULT 1');
  await ensureColumn('users', 'streak_updated_date', 'DATE');
  await ensureDailyLogsSchema();
  await ensureTaskScheduleSchema();
  await ensurePointTransactionSchema();
  await ensureCustomRewardsSchema();
  await ensureHomeworkAiSchema();
  await ensureFanrenSchema();

  await dedupeReferenceTable({
    table: 'tasks',
    keyColumns: ['title', 'description', 'task_type', 'subject', 'points', 'is_required', 'schedule_type', 'schedule_config', 'schedule_start_date', 'schedule_end_date'],
    relatedUpdates: [{ table: 'daily_logs', column: 'task_id' }]
  });

  await dedupeReferenceTable({
    table: 'rewards',
    keyColumns: ['name', 'description', 'reward_type', 'cost', 'value'],
    relatedUpdates: [{ table: 'point_transactions', column: 'related_id' }]
  });

  await dedupeReferenceTable({
    table: 'mystery_boxes',
    keyColumns: ['name', 'cost', 'box_type', 'prizes'],
    relatedUpdates: [{ table: 'mystery_draws', column: 'box_id' }]
  });

  await dedupeReferenceTable({
    table: 'achievements',
    keyColumns: ['name', 'condition_type', 'condition_value'],
    relatedUpdates: [{ table: 'user_achievements', column: 'achievement_id' }]
  });

  await run(`DROP INDEX IF EXISTS uniq_task_seed`);
  await run(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_task_seed ON tasks(title, description, task_type, subject, points, is_required, schedule_type, schedule_config, schedule_start_date, schedule_end_date)`);
  await run(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_reward_seed ON rewards(name, description, reward_type, cost, value)`);
  await run(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_box_seed ON mystery_boxes(name, cost, box_type, prizes)`);
  await run(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_achievement_seed ON achievements(name, condition_type, condition_value)`);

  await seedIfEmpty(
    'tasks',
    defaultTasks,
    `INSERT INTO tasks (title, description, points, subject, is_required, task_type) VALUES (?, ?, ?, ?, ?, 'daily')`,
    task => [task.title, task.description, task.points, task.subject, task.is_required]
  );

  const randomTaskCount = await get(`SELECT COUNT(*) AS count FROM tasks WHERE task_type = 'random'`);
  if (!randomTaskCount || randomTaskCount.count === 0) {
    for (const task of defaultRandomTasks) {
      await run(
        `INSERT INTO tasks (title, description, points, subject, is_required, task_type) VALUES (?, ?, ?, ?, ?, 'random')`,
        [task.title, task.description, task.points, task.subject, task.is_required]
      );
    }
  }

  await seedIfEmpty(
    'rewards',
    defaultRewards,
    `INSERT INTO rewards (name, description, reward_type, cost, value) VALUES (?, ?, ?, ?, ?)`,
    reward => [reward.name, reward.description, reward.reward_type, reward.cost, reward.value]
  );

  await seedIfEmpty(
    'mystery_boxes',
    defaultBoxes,
    `INSERT INTO mystery_boxes (name, cost, box_type, prizes) VALUES (?, ?, ?, ?)`,
    box => [box.name, box.cost, box.box_type, box.prizes]
  );

  for (const conf of defaultConfig) {
    await run(
      `INSERT INTO system_config (key, value, description) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, description = excluded.description, updated_at = CURRENT_TIMESTAMP`,
      [conf.key, conf.value, conf.description]
    );
  }

  await seedIfEmpty(
    'achievements',
    defaultAchievements,
    `INSERT INTO achievements (name, description, icon, condition_type, condition_value, reward_points, is_secret, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
    a => [a.name, a.description, a.icon, a.condition_type, a.condition_value, a.reward_points, a.is_secret]
  );

  await ensureDefaultAccounts();

  await run(`
    UPDATE users
    SET current_points = COALESCE((
      SELECT SUM(amount) FROM point_transactions WHERE user_id = users.id
    ), 0),
    total_points = COALESCE((
      SELECT SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END)
      FROM point_transactions WHERE user_id = users.id
    ), 0)
  `);

  await run('PRAGMA foreign_keys = ON');
  console.log('✅ 数据库初始化完成');
  return db;
}

module.exports = { db, run, get, all, transaction, initDatabase };
