const express = require('express');
const { db } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

function parsePositiveInt(value, fallback) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveTargetUserId(req) {
  const requestedUserId = parsePositiveInt(req.query.user_id, null);
  if ((req.user.role === 'parent' || req.user.role === 'admin') && requestedUserId) {
    return requestedUserId;
  }
  return req.user.id;
}

// 获取积分余额
router.get('/balance', authMiddleware, (req, res) => {
  const targetUserId = resolveTargetUserId(req);

  db.get(
    'SELECT id, current_points, total_points, level, experience, streak_days FROM users WHERE id = ?',
    [targetUserId],
    (err, user) => {
      if (err || !user) {
        return res.status(404).json({ success: false, error: '用户不存在' });
      }

      const expToNextLevel = user.level * 500;

      res.json({
        success: true,
        data: {
          user_id: user.id,
          current_points: user.current_points,
          total_points: user.total_points,
          level: user.level,
          experience: user.experience,
          experience_to_next: expToNextLevel,
          streak_days: user.streak_days
        }
      });
    }
  );
});

// 获取积分历史
router.get('/history', authMiddleware, (req, res) => {
  const page = parsePositiveInt(req.query.page, 1);
  const limit = Math.min(parsePositiveInt(req.query.limit, 20), 100);
  const offset = (page - 1) * limit;

  db.all(
    'SELECT * FROM point_transactions WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?',
    [req.user.id, limit, offset],
    (err, transactions) => {
      if (err) {
        return res.status(500).json({ success: false, error: '获取记录失败' });
      }

      db.get(
        'SELECT COUNT(*) as total FROM point_transactions WHERE user_id = ?',
        [req.user.id],
        (countErr, countResult) => {
          if (countErr) {
            return res.status(500).json({ success: false, error: '获取记录失败' });
          }

          res.json({
            success: true,
            data: {
              transactions: transactions.map(t => ({
                id: t.id,
                amount: t.amount,
                type: t.transaction_type,
                description: t.description,
                created_at: t.created_at
              })),
              pagination: {
                page,
                limit,
                total: countResult.total
              }
            }
          });
        }
      );
    }
  );
});

// 获取今日积分统计
router.get('/today', authMiddleware, (req, res) => {
  const today = new Date().toISOString().split('T')[0];

  db.get(
    'SELECT COALESCE(SUM(amount), 0) as total FROM point_transactions WHERE user_id = ? AND date(created_at) = ? AND amount > 0',
    [req.user.id, today],
    (err, result) => {
      if (err) {
        return res.status(500).json({ success: false, error: '获取统计失败' });
      }

      res.json({
        success: true,
        data: {
          today_points: result.total
        }
      });
    }
  );
});

module.exports = router;
