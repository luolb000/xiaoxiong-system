const express = require('express');
const { db, transaction } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

router.get('/', authMiddleware, (req, res) => {
  db.all('SELECT * FROM achievements ORDER BY id', (err, achievements) => {
    if (err) {
      return res.status(500).json({ success: false, error: '获取成就失败' });
    }

    db.all(
      'SELECT achievement_id FROM user_achievements WHERE user_id = ?',
      [req.user.id],
      (userErr, userAchievements) => {
        if (userErr) {
          return res.status(500).json({ success: false, error: '获取成就失败' });
        }

        const unlockedIds = new Set((userAchievements || []).map(ua => ua.achievement_id));

        res.json({
          success: true,
          data: {
            count: achievements.length,
            total_count: achievements.length,
            achievements: achievements.map(a => ({
              id: a.id,
              name: a.name,
              description: a.description,
              icon: a.icon,
              condition_type: a.condition_type,
              condition_value: a.condition_value,
              reward_points: a.reward_points,
              is_secret: a.is_secret === 1,
              unlocked: unlockedIds.has(a.id),
              ...(a.is_secret && !unlockedIds.has(a.id)
                ? { name: '???', description: '未解锁的成就' }
                : {})
            }))
          }
        });
      }
    );
  });
});

router.post('/:id/claim', authMiddleware, (req, res) => {
  const achievementId = parsePositiveInt(req.params.id);
  if (!achievementId) {
    return res.status(400).json({ success: false, error: '成就 ID 无效' });
  }

  db.get('SELECT * FROM achievements WHERE id = ?', [achievementId], (err, achievement) => {
    if (err || !achievement) {
      return res.status(404).json({ success: false, error: '成就不存在' });
    }

    db.get(
      'SELECT id FROM user_achievements WHERE user_id = ? AND achievement_id = ?',
      [req.user.id, achievementId],
      (existingErr, existing) => {
        if (existingErr) {
          return res.status(500).json({ success: false, error: '领取失败' });
        }

        if (!existing) {
          return res.status(400).json({ success: false, error: '成就未解锁，无法领取奖励' });
        }

        res.json({
          success: true,
          data: {
            id: achievementId,
            achievement_id: achievementId,
            reward_points: achievement.reward_points,
            message: '成就奖励已领取'
          }
        });
      }
    );
  });
});

async function checkAchievements(userId) {
  return transaction(async ({ get, all, run }) => {
    const stats = await get(`
      SELECT 
        COALESCE(total_points, 0) as total_points,
        COALESCE(streak_days, 0) as streak_days,
        (SELECT COUNT(*) FROM daily_logs WHERE user_id = ? AND status = 'completed') as completed_tasks
      FROM users WHERE id = ?
    `, [userId, userId]);

    if (!stats) return [];

    const lockedAchievements = await all(`
      SELECT a.* FROM achievements a
      LEFT JOIN user_achievements ua ON a.id = ua.achievement_id AND ua.user_id = ?
      WHERE ua.id IS NULL
      ORDER BY a.id
    `, [userId]);

    const newAchievements = [];

    for (const achievement of lockedAchievements) {
      let unlocked = false;

      switch (achievement.condition_type) {
        case 'points_total':
          unlocked = stats.total_points >= parseInt(achievement.condition_value, 10);
          break;
        case 'streak_days':
          unlocked = stats.streak_days >= parseInt(achievement.condition_value, 10);
          break;
        case 'tasks_completed':
          unlocked = stats.completed_tasks >= parseInt(achievement.condition_value, 10);
          break;
      }

      if (!unlocked) continue;

      await run(
        'INSERT INTO user_achievements (user_id, achievement_id) VALUES (?, ?)',
        [userId, achievement.id]
      );

      if (achievement.reward_points > 0) {
        await run(
          'UPDATE users SET current_points = current_points + ?, total_points = total_points + ? WHERE id = ?',
          [achievement.reward_points, achievement.reward_points, userId]
        );

        await run(
          'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id) VALUES (?, ?, ?, ?, ?)',
          [userId, achievement.reward_points, 'bonus', `成就奖励：${achievement.name}`, achievement.id]
        );
      }

      newAchievements.push({
        id: achievement.id,
        achievement_id: achievement.id,
        name: achievement.name,
        description: achievement.description,
        icon: achievement.icon,
        reward_points: achievement.reward_points,
        condition_type: achievement.condition_type,
        condition_value: achievement.condition_value
      });
    }

    return newAchievements;
  });
}

module.exports = { router, checkAchievements };
