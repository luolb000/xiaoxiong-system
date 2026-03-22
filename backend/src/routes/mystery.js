const express = require('express');
const { db, transaction } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');
const { checkAchievements } = require('./achievements');

const router = express.Router();

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseBoxPrizes(prizes) {
  try {
    const parsed = JSON.parse(prizes || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function pickPrize(prizes) {
  if (!Array.isArray(prizes) || prizes.length === 0) return null;

  const normalized = prizes
    .map(prize => ({
      ...prize,
      probability: Number(prize.probability) || 0,
      min: Number(prize.min) || 0,
      max: Number(prize.max) || Number(prize.min) || 0
    }))
    .filter(prize => prize.probability > 0);

  if (!normalized.length) return null;

  const total = normalized.reduce((sum, prize) => sum + prize.probability, 0);
  const cursorSeed = Math.random() * total;
  let cursor = 0;

  for (const prize of normalized) {
    cursor += prize.probability;
    if (cursorSeed <= cursor) {
      const min = Math.min(prize.min, prize.max);
      const max = Math.max(prize.min, prize.max);
      const prizeValue = Math.floor(Math.random() * (max - min + 1)) + min;
      return {
        level: prize.level || 'unknown',
        name: prize.name || `${prizeValue}积分`,
        value: prizeValue
      };
    }
  }

  const fallback = normalized[normalized.length - 1];
  return {
    level: fallback.level || 'unknown',
    name: fallback.name || `${fallback.min}积分`,
    value: fallback.min
  };
}

router.get('/', authMiddleware, (req, res) => {
  db.get('SELECT current_points FROM users WHERE id = ?', [req.user.id], (userErr, user) => {
    if (userErr) {
      return res.status(500).json({ success: false, error: '获取盲盒失败' });
    }

    db.all('SELECT * FROM mystery_boxes ORDER BY cost, id', (err, boxes) => {
      if (err) {
        return res.status(500).json({ success: false, error: '获取盲盒失败' });
      }

      const currentPoints = user?.current_points || 0;
      res.json({
        success: true,
        data: (boxes || []).map(box => {
          const prizes = parseBoxPrizes(box.prizes);
          return {
            id: box.id,
            name: box.name,
            cost: box.cost,
            box_type: box.box_type,
            can_draw: currentPoints >= box.cost,
            prize_preview: prizes.map(prize => ({
              level: prize.level,
              name: prize.name,
              probability: prize.probability,
              min: prize.min,
              max: prize.max
            }))
          };
        })
      });
    });
  });
});

router.post('/:id/draw', authMiddleware, async (req, res) => {
  const boxId = parsePositiveInt(req.params.id);

  if (!boxId) {
    return res.status(400).json({ success: false, error: '盲盒 ID 无效' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const box = await get('SELECT * FROM mystery_boxes WHERE id = ?', [boxId]);
      if (!box) {
        const error = new Error('盲盒不存在');
        error.status = 404;
        throw error;
      }

      const user = await get('SELECT current_points FROM users WHERE id = ?', [req.user.id]);
      if (!user || user.current_points < box.cost) {
        const error = new Error('积分不足');
        error.status = 400;
        throw error;
      }

      const prize = pickPrize(parseBoxPrizes(box.prizes));
      if (!prize) {
        const error = new Error('盲盒奖池配置无效');
        error.status = 500;
        throw error;
      }

      await run('UPDATE users SET current_points = current_points - ? WHERE id = ?', [box.cost, req.user.id]);
      await run(
        'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, -box.cost, 'exchange', `开启盲盒：${box.name}`, box.id]
      );

      await run(
        'INSERT INTO mystery_draws (user_id, box_id, prize_level, prize_name, prize_value) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, box.id, prize.level, prize.name, prize.value]
      );

      if (prize.value > 0) {
        await run(
          'UPDATE users SET current_points = current_points + ?, total_points = total_points + ? WHERE id = ?',
          [prize.value, prize.value, req.user.id]
        );

        await run(
          'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id) VALUES (?, ?, ?, ?, ?)',
          [req.user.id, prize.value, 'bonus', `盲盒奖励：${prize.name}`, box.id]
        );
      }

      return {
        box,
        prize,
        remaining_points: (user.current_points - box.cost) + prize.value
      };
    });

    const newAchievements = await checkAchievements(req.user.id);

    res.json({
      success: true,
      data: {
        box_id: result.box.id,
        box_name: result.box.name,
        cost: result.box.cost,
        prize_level: result.prize.level,
        prize_name: result.prize.name,
        prize_value: result.prize.value,
        remaining_points: result.remaining_points,
        new_achievements: newAchievements,
        message: `开启${result.box.name}成功，获得 ${result.prize.name}`
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '开启盲盒失败'
    });
  }
});

router.get('/random', authMiddleware, (req, res) => {
  const today = new Date().toISOString().split('T')[0];

  db.get(
    `SELECT dl.id
     FROM daily_logs dl
     JOIN tasks t ON t.id = dl.task_id
     WHERE dl.user_id = ? AND dl.date = ? AND t.task_type = 'random'`,
    [req.user.id, today],
    (err, existing) => {
      if (err) {
        return res.status(500).json({ success: false, error: '获取随机任务失败' });
      }

      if (existing) {
        return res.json({
          success: true,
          data: {
            triggered: false,
            message: '今日已触发过随机任务'
          }
        });
      }

      db.all(
        `SELECT id, title, description, points
         FROM tasks
         WHERE is_active = 1 AND task_type = 'random'
         ORDER BY id`,
        (listErr, randomTasks) => {
          if (listErr) {
            return res.status(500).json({ success: false, error: '获取随机任务失败' });
          }

          if (!randomTasks || randomTasks.length === 0) {
            return res.status(404).json({ success: false, error: '随机任务未配置' });
          }

          const randomTask = randomTasks[Math.floor(Math.random() * randomTasks.length)];
          const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

          res.json({
            success: true,
            data: {
              triggered: true,
              task: {
                id: randomTask.id,
                title: randomTask.title,
                description: randomTask.description,
                points: randomTask.points,
                expires_at: expiresAt
              }
            }
          });
        }
      );
    }
  );
});

router.post('/random/:id/complete', authMiddleware, async (req, res) => {
  const taskId = parsePositiveInt(req.params.id);
  const today = new Date().toISOString().split('T')[0];

  if (!taskId) {
    return res.status(400).json({ success: false, error: '随机任务 ID 无效' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const task = await get(
        `SELECT id, title, points
         FROM tasks
         WHERE id = ? AND is_active = 1 AND task_type = 'random'`,
        [taskId]
      );

      if (!task) {
        const error = new Error('随机任务不存在');
        error.status = 404;
        throw error;
      }

      const existing = await get(
        `SELECT dl.id
         FROM daily_logs dl
         JOIN tasks t ON t.id = dl.task_id
         WHERE dl.user_id = ? AND dl.date = ? AND t.task_type = 'random'`,
        [req.user.id, today]
      );

      if (existing) {
        const error = new Error('今日已完成随机任务');
        error.status = 400;
        throw error;
      }

      await run(
        'INSERT INTO daily_logs (user_id, task_id, status, points_earned, completed_at, date) VALUES (?, ?, ?, ?, ?, ?)',
        [req.user.id, task.id, 'completed', task.points, new Date().toISOString(), today]
      );

      await run(
        'UPDATE users SET current_points = current_points + ?, total_points = total_points + ? WHERE id = ?',
        [task.points, task.points, req.user.id]
      );

      await run(
        'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, task.points, 'bonus', `随机任务奖励：${task.title}`, task.id]
      );

      return task;
    });

    const newAchievements = await checkAchievements(req.user.id);

    res.json({
      success: true,
      data: {
        id: result.id,
        task_id: result.id,
        points_earned: result.points,
        new_achievements: newAchievements,
        message: `恭喜！${result.title} +${result.points}积分`
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '随机任务完成失败'
    });
  }
});

module.exports = router;
