const express = require('express');
const { all: allRows, transaction } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');
const { checkAchievements } = require('./achievements');

const router = express.Router();
const ALLOWED_SCHEDULE_TYPES = new Set(['once', 'daily', 'weekly', 'monthly']);
const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function formatDate(date) {
  return new Date(date).toISOString().split('T')[0];
}

function previousDate(dateStr) {
  const date = new Date(`${dateStr}T00:00:00`);
  date.setDate(date.getDate() - 1);
  return formatDate(date);
}

function normalizeViewDate(value) {
  return value || new Date().toISOString().split('T')[0];
}

function ensureReviewer(req, res) {
  if (req.user.role !== 'parent' && req.user.role !== 'admin') {
    res.status(403).json({ success: false, error: '权限不足' });
    return false;
  }
  return true;
}

function resolveTodayTargetUserId(req) {
  const requestedUserId = parsePositiveInt(req.query.user_id);
  if ((req.user.role === 'parent' || req.user.role === 'admin') && requestedUserId) {
    return requestedUserId;
  }
  return req.user.id;
}

function mapTaskStatus(status) {
  if (status === 'completed') return 'approved';
  return status || 'pending';
}

function parseScheduleConfig(rawValue) {
  if (!rawValue) return {};
  if (typeof rawValue === 'object' && !Array.isArray(rawValue)) {
    return rawValue;
  }

  try {
    const parsed = JSON.parse(rawValue);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function isValidDateString(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim());
}

function normalizeNumberList(values, { min, max }) {
  const normalized = []
  for (const item of Array.isArray(values) ? values : []) {
    const parsed = parseInt(item, 10);
    if (Number.isInteger(parsed) && parsed >= min && parsed <= max && !normalized.includes(parsed)) {
      normalized.push(parsed);
    }
  }
  return normalized.sort((a, b) => a - b);
}

function normalizeTaskPayload(body = {}) {
  const title = String(body.title || '').trim();
  if (!title) {
    const error = new Error('任务名字不能为空');
    error.status = 400;
    throw error;
  }

  const scheduleType = String(body.schedule_type || body.frequency_type || 'daily').trim().toLowerCase();
  if (!ALLOWED_SCHEDULE_TYPES.has(scheduleType)) {
    const error = new Error('频率类型无效');
    error.status = 400;
    throw error;
  }

  const parsedPoints = parseInt(body.points, 10);
  if (!Number.isInteger(parsedPoints) || parsedPoints < 0) {
    const error = new Error('积分必须是 0 或更大的整数');
    error.status = 400;
    throw error;
  }

  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const subject = typeof body.subject === 'string' && body.subject.trim() ? body.subject.trim() : 'general';
  const isRequired = body.is_required === false || body.is_required === 0 || body.is_required === '0' ? 0 : 1;
  const isActive = body.is_active === false || body.is_active === 0 || body.is_active === '0' ? 0 : 1;
  const rawConfig = body.schedule_config || body.frequency_config || {};
  const scheduleConfig = {};
  let scheduleStartDate = body.schedule_start_date || body.start_date || null;
  let scheduleEndDate = body.schedule_end_date || body.end_date || null;

  if (scheduleStartDate && !isValidDateString(scheduleStartDate)) {
    const error = new Error('开始日期格式无效');
    error.status = 400;
    throw error;
  }
  if (scheduleEndDate && !isValidDateString(scheduleEndDate)) {
    const error = new Error('结束日期格式无效');
    error.status = 400;
    throw error;
  }

  if (scheduleType === 'once') {
    const onceDate = String(rawConfig?.date || body.once_date || scheduleStartDate || '').trim();
    if (!isValidDateString(onceDate)) {
      const error = new Error('单次任务需要一个有效日期');
      error.status = 400;
      throw error;
    }
    scheduleConfig.date = onceDate;
    scheduleStartDate = onceDate;
    scheduleEndDate = onceDate;
  } else if (scheduleType === 'weekly') {
    const weekdays = normalizeNumberList(rawConfig?.weekdays, { min: 0, max: 6 });
    if (!weekdays.length) {
      const error = new Error('每周任务至少选择一天');
      error.status = 400;
      throw error;
    }
    scheduleConfig.weekdays = weekdays;
  } else if (scheduleType === 'monthly') {
    const days = normalizeNumberList(rawConfig?.days, { min: 1, max: 31 });
    if (!days.length) {
      const error = new Error('每月任务至少选择一天');
      error.status = 400;
      throw error;
    }
    scheduleConfig.days = days;
  }

  if (scheduleStartDate && scheduleEndDate && scheduleStartDate > scheduleEndDate) {
    const error = new Error('结束日期不能早于开始日期');
    error.status = 400;
    throw error;
  }

  return {
    title,
    description: description || null,
    subject,
    points: parsedPoints,
    is_required: isRequired,
    is_active: isActive,
    schedule_type: scheduleType,
    schedule_config: JSON.stringify(scheduleConfig),
    schedule_start_date: scheduleStartDate || null,
    schedule_end_date: scheduleEndDate || null
  };
}

function taskAppliesToDate(task, dateStr) {
  const scheduleType = String(task.schedule_type || 'daily').toLowerCase();
  const config = parseScheduleConfig(task.schedule_config);

  if (task.schedule_start_date && dateStr < task.schedule_start_date) return false;
  if (task.schedule_end_date && dateStr > task.schedule_end_date) return false;

  if (scheduleType === 'once') {
    const onceDate = String(config.date || task.schedule_start_date || '').trim();
    return onceDate === dateStr;
  }

  if (scheduleType === 'weekly') {
    const weekdays = normalizeNumberList(config.weekdays, { min: 0, max: 6 });
    return weekdays.includes(new Date(`${dateStr}T00:00:00`).getDay());
  }

  if (scheduleType === 'monthly') {
    const monthDays = normalizeNumberList(config.days, { min: 1, max: 31 });
    return monthDays.includes(new Date(`${dateStr}T00:00:00`).getDate());
  }

  return true;
}

function formatScheduleLabel(task) {
  const scheduleType = String(task.schedule_type || 'daily').toLowerCase();
  const config = parseScheduleConfig(task.schedule_config);

  if (scheduleType === 'once') {
    const onceDate = String(config.date || task.schedule_start_date || '').trim();
    return onceDate ? `单次 · ${onceDate}` : '单次';
  }

  if (scheduleType === 'weekly') {
    const weekdays = normalizeNumberList(config.weekdays, { min: 0, max: 6 });
    return weekdays.length ? `每周 · ${weekdays.map(day => WEEKDAY_LABELS[day]).join('、')}` : '每周';
  }

  if (scheduleType === 'monthly') {
    const monthDays = normalizeNumberList(config.days, { min: 1, max: 31 });
    return monthDays.length ? `每月 · ${monthDays.map(day => `${day}日`).join('、')}` : '每月';
  }

  return '每天';
}

function serializeTask(task) {
  const scheduleConfig = parseScheduleConfig(task.schedule_config);
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    task_type: task.task_type,
    subject: task.subject,
    points: task.points,
    is_required: task.is_required === 1,
    is_active: task.is_active === 1,
    schedule_type: task.schedule_type || 'daily',
    schedule_config: scheduleConfig,
    schedule_start_date: task.schedule_start_date || null,
    schedule_end_date: task.schedule_end_date || null,
    frequency: {
      type: task.schedule_type || 'daily',
      config: scheduleConfig,
      label: formatScheduleLabel(task)
    }
  };
}

function buildTodaySummary(tasks = []) {
  const summary = {
    pending: 0,
    submitted: 0,
    approved: 0,
    rejected: 0,
    missed: 0,
    skipped: 0,
    total_points_available: 0,
    total_points_approved: 0
  };

  for (const task of tasks) {
    const viewStatus = mapTaskStatus(task.status);
    summary.total_points_available += task.points || 0;
    if (viewStatus === 'approved') {
      summary.approved += 1;
      summary.total_points_approved += task.points_earned || 0;
    } else if (viewStatus === 'submitted') {
      summary.submitted += 1;
    } else if (viewStatus === 'rejected') {
      summary.rejected += 1;
    } else if (viewStatus === 'missed') {
      summary.missed += 1;
    } else if (viewStatus === 'skipped') {
      summary.skipped += 1;
    } else {
      summary.pending += 1;
    }
  }

  return summary;
}

async function loadTaskRowsForDate(userId, date) {
  const rows = await allRows(
    `SELECT
       t.*,
       dl.id AS daily_log_id,
       COALESCE(dl.status, 'pending') AS status,
       COALESCE(dl.points_earned, 0) AS points_earned,
       dl.completed_at,
       dl.note,
       dl.submitted_at,
       dl.reviewed_at,
       dl.reviewed_by,
       dl.review_note
     FROM tasks t
     LEFT JOIN daily_logs dl ON t.id = dl.task_id AND dl.user_id = ? AND dl.date = ?
     WHERE t.task_type = 'daily' AND (t.deleted_at IS NULL OR dl.id IS NOT NULL) AND (t.is_active = 1 OR dl.id IS NOT NULL)
     ORDER BY t.is_required DESC, t.id`,
    [userId, date]
  );

  return rows.filter(row => row.daily_log_id || taskAppliesToDate(row, date));
}

async function updateStreakIfEligible(userId, today) {
  return transaction(async ({ get, all, run }) => {
    const requiredTasks = (await all(
      `SELECT * FROM tasks WHERE is_active = 1 AND task_type = 'daily' AND is_required = 1 ORDER BY id`
    )).filter(task => taskAppliesToDate(task, today));

    if (!requiredTasks.length) {
      return { streak_awarded: false, streak_days: null };
    }

    const completedRequired = await all(
      `SELECT t.*
       FROM daily_logs dl
       JOIN tasks t ON t.id = dl.task_id
       WHERE dl.user_id = ? AND dl.date = ? AND dl.status = 'completed' AND t.task_type = 'daily' AND t.is_required = 1`,
      [userId, today]
    );

    const completedSet = new Set(
      completedRequired
        .filter(task => taskAppliesToDate(task, today))
        .map(task => task.id)
    );

    if (completedSet.size < requiredTasks.length) {
      return { streak_awarded: false, streak_days: null };
    }

    const user = await get(
      'SELECT streak_days, streak_updated_date FROM users WHERE id = ?',
      [userId]
    );

    if (!user) {
      return { streak_awarded: false, streak_days: null };
    }

    if (user.streak_updated_date === today) {
      return { streak_awarded: false, streak_days: user.streak_days || 0 };
    }

    const yesterday = previousDate(today);
    const newStreakDays = user.streak_updated_date === yesterday ? (user.streak_days || 0) + 1 : 1;

    await run(
      'UPDATE users SET streak_days = ?, streak_updated_date = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [newStreakDays, today, userId]
    );

    return { streak_awarded: true, streak_days: newStreakDays };
  });
}

router.get('/today', authMiddleware, async (req, res) => {
  const today = normalizeViewDate(req.query.date);
  const targetUserId = resolveTodayTargetUserId(req);

  try {
    const tasks = await loadTaskRowsForDate(targetUserId, today);
    const summary = buildTodaySummary(tasks);

    res.json({
      success: true,
      data: {
        date: today,
        user_id: targetUserId,
        tasks: tasks.map(task => {
          const baseTask = serializeTask(task);
          const displayStatus = mapTaskStatus(task.status);
          return {
            ...baseTask,
            status: displayStatus,
            raw_status: task.status,
            points_earned: task.points_earned || 0,
            note: task.note || null,
            review_note: task.review_note || null,
            submitted_at: task.submitted_at || null,
            reviewed_at: task.reviewed_at || null,
            completed_at: task.completed_at || null,
            can_complete: req.user.role === 'student' && (displayStatus === 'pending' || displayStatus === 'rejected'),
            needs_review: displayStatus === 'submitted'
          };
        }),
        summary,
        completed_count: summary.approved,
        total_count: tasks.length,
        total_points_today: summary.total_points_approved
      }
    });
  } catch (_) {
    res.status(500).json({ success: false, error: '获取任务失败' });
  }
});

router.get('/templates', authMiddleware, async (req, res) => {
  if (!ensureReviewer(req, res)) return;

  try {
    const tasks = await allRows(
      `SELECT * FROM tasks WHERE task_type = 'daily' AND deleted_at IS NULL ORDER BY is_active DESC, is_required DESC, id`
    );

    res.json({
      success: true,
      data: tasks.map(serializeTask)
    });
  } catch (_) {
    res.status(500).json({ success: false, error: '获取任务模板失败' });
  }
});

router.post('/templates', authMiddleware, async (req, res) => {
  if (!ensureReviewer(req, res)) return;

  let payload;
  try {
    payload = normalizeTaskPayload(req.body || {});
  } catch (error) {
    return res.status(error.status || 400).json({ success: false, error: error.message });
  }

  try {
    const result = await transaction(async ({ run }) => {
      return run(
        `INSERT INTO tasks (
           title, description, task_type, subject, points, is_required,
           schedule_type, schedule_config, schedule_start_date, schedule_end_date, is_active
         ) VALUES (?, ?, 'daily', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          payload.title,
          payload.description,
          payload.subject,
          payload.points,
          payload.is_required,
          payload.schedule_type,
          payload.schedule_config,
          payload.schedule_start_date,
          payload.schedule_end_date,
          payload.is_active
        ]
      );
    });

    const task = (await allRows('SELECT * FROM tasks WHERE id = ?', [result.lastID]))[0];
    res.json({
      success: true,
      data: {
        task: serializeTask(task),
        message: '今日任务已创建'
      }
    });
  } catch (error) {
    const message = String(error?.message || '');
    if (message.includes('uniq_task_seed')) {
      return res.status(400).json({ success: false, error: '同样配置的任务已经存在' });
    }

    res.status(500).json({ success: false, error: '创建任务失败' });
  }
});

router.patch('/templates/:id', authMiddleware, async (req, res) => {
  if (!ensureReviewer(req, res)) return;

  const taskId = parsePositiveInt(req.params.id);
  if (!taskId) {
    return res.status(400).json({ success: false, error: '任务 ID 无效' });
  }

  let payload;
  try {
    payload = normalizeTaskPayload(req.body || {});
  } catch (error) {
    return res.status(error.status || 400).json({ success: false, error: error.message });
  }

  try {
    const task = await transaction(async ({ get, run }) => {
      const existing = await get('SELECT * FROM tasks WHERE id = ? AND task_type = \'daily\' AND deleted_at IS NULL', [taskId]);
      if (!existing) {
        const error = new Error('任务不存在');
        error.status = 404;
        throw error;
      }

      await run(
        `UPDATE tasks
         SET title = ?,
             description = ?,
             subject = ?,
             points = ?,
             is_required = ?,
             schedule_type = ?,
             schedule_config = ?,
             schedule_start_date = ?,
             schedule_end_date = ?,
             is_active = ?
         WHERE id = ?`,
        [
          payload.title,
          payload.description,
          payload.subject,
          payload.points,
          payload.is_required,
          payload.schedule_type,
          payload.schedule_config,
          payload.schedule_start_date,
          payload.schedule_end_date,
          payload.is_active,
          taskId
        ]
      );

      return get('SELECT * FROM tasks WHERE id = ?', [taskId]);
    });

    res.json({
      success: true,
      data: {
        task: serializeTask(task),
        message: '今日任务已更新'
      }
    });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ success: false, error: error.message });
    }
    const message = String(error?.message || '');
    if (message.includes('uniq_task_seed')) {
      return res.status(400).json({ success: false, error: '同样配置的任务已经存在' });
    }
    res.status(500).json({ success: false, error: '更新任务失败' });
  }
});

router.delete('/templates/:id', authMiddleware, async (req, res) => {
  if (!ensureReviewer(req, res)) return;

  const taskId = parsePositiveInt(req.params.id);
  if (!taskId) {
    return res.status(400).json({ success: false, error: '任务 ID 无效' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const existing = await get('SELECT * FROM tasks WHERE id = ? AND task_type = \'daily\' AND deleted_at IS NULL', [taskId]);
      if (!existing) {
        const error = new Error('任务不存在');
        error.status = 404;
        throw error;
      }

      const logCountRow = await get('SELECT COUNT(*) AS count FROM daily_logs WHERE task_id = ?', [taskId]);
      const hasHistory = (logCountRow?.count || 0) > 0;

      if (hasHistory) {
        await run(
          'UPDATE tasks SET is_active = 0, deleted_at = CURRENT_TIMESTAMP WHERE id = ?',
          [taskId]
        );
      } else {
        await run('DELETE FROM tasks WHERE id = ?', [taskId]);
      }

      return {
        title: existing.title,
        deleted_mode: hasHistory ? 'archived' : 'deleted'
      };
    });

    res.json({
      success: true,
      data: {
        id: taskId,
        deleted_mode: result.deleted_mode,
        message: result.deleted_mode === 'archived'
          ? `已删除任务模板「${result.title}」，历史记录仍会保留`
          : `已删除任务模板「${result.title}」`
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '删除任务模板失败'
    });
  }
});

router.post('/:id/complete', authMiddleware, async (req, res) => {
  const taskId = parsePositiveInt(req.params.id);
  const { note } = req.body || {};
  const today = new Date().toISOString().split('T')[0];

  if (!taskId) {
    return res.status(400).json({ success: false, error: '任务 ID 无效' });
  }
  if (req.user.role !== 'student') {
    return res.status(403).json({ success: false, error: '仅学生可提交任务' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const task = await get('SELECT * FROM tasks WHERE id = ? AND task_type = \'daily\'', [taskId]);
      if (!task || task.deleted_at || (!task.is_active && !taskAppliesToDate(task, today))) {
        const error = new Error('任务不存在');
        error.status = 404;
        throw error;
      }

      const existing = await get(
        'SELECT * FROM daily_logs WHERE user_id = ? AND task_id = ? AND date = ?',
        [req.user.id, taskId, today]
      );

      if (!existing && (!task.is_active || !taskAppliesToDate(task, today))) {
        const error = new Error('今天没有这项任务');
        error.status = 400;
        throw error;
      }

      if (!existing) {
        await run(
          `INSERT INTO daily_logs (user_id, task_id, status, points_earned, note, submitted_at, completed_at, reviewed_at, reviewed_by, review_note, date)
           VALUES (?, ?, 'submitted', 0, ?, ?, NULL, NULL, NULL, NULL, ?)`,
          [req.user.id, taskId, note || null, new Date().toISOString(), today]
        );
      } else if (existing.status === 'rejected') {
        await run(
          `UPDATE daily_logs
           SET status = 'submitted',
               points_earned = 0,
               note = ?,
               submitted_at = ?,
               completed_at = NULL,
               reviewed_at = NULL,
               reviewed_by = NULL,
               review_note = NULL
           WHERE id = ?`,
          [note || null, new Date().toISOString(), existing.id]
        );
      } else if (existing.status === 'submitted') {
        const error = new Error('该任务已提交，等待家长复核');
        error.status = 400;
        throw error;
      } else if (existing.status === 'completed') {
        const error = new Error('该任务今天已通过复核');
        error.status = 400;
        throw error;
      } else {
        const error = new Error('当前任务状态不支持重复提交');
        error.status = 400;
        throw error;
      }

      return task;
    });

    res.json({
      success: true,
      data: {
        id: taskId,
        task_id: taskId,
        status: 'submitted',
        points_earned: 0,
        message: `任务已提交，等待家长复核：${result.title}`
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '任务提交失败'
    });
  }
});

router.post('/:id/review', authMiddleware, async (req, res) => {
  if (!ensureReviewer(req, res)) return;

  const taskId = parsePositiveInt(req.params.id);
  const userId = parsePositiveInt(req.body?.user_id);
  const action = req.body?.action;
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  const today = normalizeViewDate(req.body?.date || req.query?.date);

  if (!taskId || !userId) {
    return res.status(400).json({ success: false, error: 'task_id 或 user_id 无效' });
  }
  if (!['approve', 'reject'].includes(action)) {
    return res.status(400).json({ success: false, error: 'action 仅支持 approve 或 reject' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const task = await get('SELECT * FROM tasks WHERE id = ? AND task_type = \'daily\'', [taskId]);
      if (!task || task.deleted_at) {
        const error = new Error('任务不存在');
        error.status = 404;
        throw error;
      }

      const student = await get("SELECT id, role FROM users WHERE id = ? AND role = 'student'", [userId]);
      if (!student) {
        const error = new Error('学生不存在');
        error.status = 404;
        throw error;
      }

      const existing = await get(
        'SELECT * FROM daily_logs WHERE user_id = ? AND task_id = ? AND date = ?',
        [userId, taskId, today]
      );

      if (!existing) {
        const error = new Error('该任务今天还未提交');
        error.status = 404;
        throw error;
      }
      if (existing.status !== 'submitted') {
        const error = new Error('当前任务不在待复核状态');
        error.status = 400;
        throw error;
      }

      const reviewedAt = new Date().toISOString();
      if (action === 'approve') {
        await run(
          `UPDATE daily_logs
           SET status = 'completed',
               points_earned = ?,
               completed_at = ?,
               reviewed_at = ?,
               reviewed_by = ?,
               review_note = ?
           WHERE id = ?`,
          [task.points, reviewedAt, reviewedAt, req.user.id, note || null, existing.id]
        );

        await run(
          'UPDATE users SET current_points = current_points + ?, total_points = total_points + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [task.points, task.points, userId]
        );

        await run(
          'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id) VALUES (?, ?, ?, ?, ?)',
          [userId, task.points, 'task', `任务复核通过：${task.title}`, taskId]
        );
      } else {
        await run(
          `UPDATE daily_logs
           SET status = 'rejected',
               points_earned = 0,
               completed_at = NULL,
               reviewed_at = ?,
               reviewed_by = ?,
               review_note = ?
           WHERE id = ?`,
          [reviewedAt, req.user.id, note || null, existing.id]
        );
      }

      return task;
    });

    let streakResult = { streak_awarded: false, streak_days: null };
    let newAchievements = [];
    if (action === 'approve') {
      streakResult = await updateStreakIfEligible(userId, today);
      newAchievements = await checkAchievements(userId);
    }

    res.json({
      success: true,
      data: {
        id: taskId,
        task_id: taskId,
        user_id: userId,
        status: action === 'approve' ? 'approved' : 'rejected',
        points_earned: action === 'approve' ? result.points : 0,
        streak_awarded: streakResult.streak_awarded,
        streak_days: streakResult.streak_days,
        new_achievements: newAchievements,
        review_note: note || null,
        message: action === 'approve'
          ? `任务已复核通过，发放 ${result.points} 积分`
          : '任务已驳回，等待学生重新提交'
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '任务复核失败'
    });
  }
});

router.get('/', authMiddleware, async (req, res) => {
  const { type } = req.query;

  try {
    const params = [];
    let sql = 'SELECT * FROM tasks WHERE is_active = 1';

    if (type) {
      sql += ' AND task_type = ?';
      params.push(type);
    }

    sql += ' ORDER BY task_type, is_required DESC, id';
    const tasks = await allRows(sql, params);

    res.json({
      success: true,
      data: tasks.map(serializeTask)
    });
  } catch (_) {
    res.status(500).json({ success: false, error: '获取任务失败' });
  }
});

module.exports = router;
