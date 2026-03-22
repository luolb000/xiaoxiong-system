const express = require('express');
const { db, transaction } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();
const CUSTOM_REWARD_CATEGORIES = new Set(['exam', 'other']);

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function ensureRewardManager(req, res) {
  if (req.user.role !== 'parent' && req.user.role !== 'admin') {
    res.status(403).json({ success: false, error: '权限不足' });
    return false;
  }
  return true;
}

function resolveCustomRewardTargetUserId(req) {
  const requestedUserId = parsePositiveInt(req.query.user_id);
  if ((req.user.role === 'parent' || req.user.role === 'admin') && requestedUserId) {
    return requestedUserId;
  }
  return req.user.id;
}

function parseDateInput(value) {
  const raw = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

function categoryLabel(value) {
  return value === 'exam' ? '考试奖励' : '其他奖励';
}

function buildCustomRewardTransactionDescription(rewardCategory, title) {
  return `家长发放${categoryLabel(rewardCategory)}：${title}`;
}

function normalizeCustomRewardPayload(body = {}) {
  const studentId = parsePositiveInt(body.student_id);
  const rewardCategory = String(body.reward_category || '').trim().toLowerCase();
  const title = String(body.title || '').trim();
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const rewardDate = parseDateInput(body.reward_date) || new Date().toISOString().split('T')[0];
  const points = parsePositiveInt(body.points);
  const examSubject = typeof body.exam_subject === 'string' ? body.exam_subject.trim() : '';
  const examType = typeof body.exam_type === 'string' ? body.exam_type.trim() : '';
  const rawExamScore = body.exam_score == null || body.exam_score === '' ? null : parseInt(body.exam_score, 10);

  if (!studentId) {
    const error = new Error('student_id 无效');
    error.status = 400;
    throw error;
  }
  if (!CUSTOM_REWARD_CATEGORIES.has(rewardCategory)) {
    const error = new Error('reward_category 仅支持 exam 或 other');
    error.status = 400;
    throw error;
  }
  if (!title) {
    const error = new Error('奖励名字不能为空');
    error.status = 400;
    throw error;
  }
  if (!points) {
    const error = new Error('奖励积分必须是正整数');
    error.status = 400;
    throw error;
  }
  if (rewardCategory === 'exam' && (!Number.isInteger(rawExamScore) || rawExamScore < 0 || rawExamScore > 100)) {
    const error = new Error('考试奖励需要提供 0-100 的考试分数');
    error.status = 400;
    throw error;
  }

  return {
    student_id: studentId,
    reward_category: rewardCategory,
    title,
    description: description || null,
    reward_date: rewardDate,
    points,
    exam_subject: rewardCategory === 'exam' ? (examSubject || null) : null,
    exam_score: rewardCategory === 'exam' ? rawExamScore : null,
    exam_type: rewardCategory === 'exam' ? (examType || null) : null
  };
}

router.get('/', authMiddleware, (req, res) => {
  db.all('SELECT * FROM rewards WHERE is_active = 1 ORDER BY cost, id', (err, rewards) => {
    if (err) {
      return res.status(500).json({ success: false, error: '获取奖励失败' });
    }
    
    db.get('SELECT current_points FROM users WHERE id = ?', [req.user.id], (userErr, user) => {
      if (userErr) {
        return res.status(500).json({ success: false, error: '获取奖励失败' });
      }

      const currentPoints = user?.current_points || 0;
      
      res.json({
        success: true,
        data: rewards.map(r => ({
          id: r.id,
          name: r.name,
          description: r.description,
          reward_type: r.reward_type,
          cost: r.cost,
          value: r.value,
          stock: r.stock,
          can_exchange: currentPoints >= r.cost
        }))
      });
    });
  });
});

router.get('/custom', authMiddleware, (req, res) => {
  const targetUserId = resolveCustomRewardTargetUserId(req);
  const rewardCategory = String(req.query.category || '').trim().toLowerCase();
  const startDate = parseDateInput(req.query.start_date);
  const endDate = parseDateInput(req.query.end_date);

  if (rewardCategory && !CUSTOM_REWARD_CATEGORIES.has(rewardCategory)) {
    return res.status(400).json({ success: false, error: 'category 无效' });
  }

  const where = ['cr.student_id = ?'];
  const params = [targetUserId];

  if (rewardCategory) {
    where.push('cr.reward_category = ?');
    params.push(rewardCategory);
  }
  if (startDate) {
    where.push('cr.reward_date >= ?');
    params.push(startDate);
  }
  if (endDate) {
    where.push('cr.reward_date <= ?');
    params.push(endDate);
  }

  const whereSql = where.join(' AND ');

  db.all(
    `SELECT
       cr.*,
       student.username AS student_username,
       student.nickname AS student_nickname,
       awarder.username AS awarder_username,
       awarder.nickname AS awarder_nickname
     FROM custom_rewards cr
     JOIN users student ON student.id = cr.student_id
     JOIN users awarder ON awarder.id = cr.awarded_by
     WHERE ${whereSql}
     ORDER BY cr.reward_date DESC, cr.id DESC`,
    params,
    (err, rewards) => {
      if (err) {
        return res.status(500).json({ success: false, error: '获取特定奖励失败' });
      }

      db.get(
        `SELECT
           COUNT(*) AS count,
           COALESCE(SUM(points), 0) AS total_points,
           COALESCE(SUM(CASE WHEN reward_category = 'exam' THEN points ELSE 0 END), 0) AS exam_points,
           COALESCE(SUM(CASE WHEN reward_category = 'other' THEN points ELSE 0 END), 0) AS other_points
         FROM custom_rewards cr
         WHERE ${whereSql}`,
        params,
        (summaryErr, summary) => {
          if (summaryErr) {
            return res.status(500).json({ success: false, error: '获取特定奖励失败' });
          }

          res.json({
            success: true,
            data: {
              user_id: targetUserId,
              summary: {
                count: summary?.count || 0,
                total_points: summary?.total_points || 0,
                exam_points: summary?.exam_points || 0,
                other_points: summary?.other_points || 0,
              },
              rewards: (rewards || []).map(item => ({
                id: item.id,
                student_id: item.student_id,
                student_name: item.student_nickname || item.student_username,
                awarded_by: item.awarded_by,
                awarded_by_name: item.awarder_nickname || item.awarder_username,
                reward_category: item.reward_category,
                reward_category_label: categoryLabel(item.reward_category),
                title: item.title,
                description: item.description,
                points: item.points,
                reward_date: item.reward_date,
                exam_subject: item.exam_subject,
                exam_score: item.exam_score,
                exam_type: item.exam_type,
                created_at: item.created_at
              }))
            }
          });
        }
      );
    }
  );
});

router.post('/custom', authMiddleware, async (req, res) => {
  if (!ensureRewardManager(req, res)) return;

  let payload;
  try {
    payload = normalizeCustomRewardPayload(req.body || {});
  } catch (error) {
    return res.status(error.status || 400).json({ success: false, error: error.message });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const student = await get("SELECT id, username, nickname, role FROM users WHERE id = ? AND role = 'student'", [payload.student_id]);
      if (!student) {
        const error = new Error('学生不存在');
        error.status = 404;
        throw error;
      }

      const insertResult = await run(
        `INSERT INTO custom_rewards (
           student_id, awarded_by, reward_category, title, description, points, reward_date, exam_subject, exam_score, exam_type
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          payload.student_id,
          req.user.id,
          payload.reward_category,
          payload.title,
          payload.description,
          payload.points,
          payload.reward_date,
          payload.exam_subject,
          payload.exam_score,
          payload.exam_type
        ]
      );

      await run(
        'UPDATE users SET current_points = current_points + ?, total_points = total_points + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [payload.points, payload.points, payload.student_id]
      );

      await run(
        'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id, reference_type) VALUES (?, ?, ?, ?, ?, ?)',
        [payload.student_id, payload.points, 'bonus', buildCustomRewardTransactionDescription(payload.reward_category, payload.title), insertResult.lastID, 'custom_reward']
      );

      return {
        rewardId: insertResult.lastID,
        student
      };
    });

    res.json({
      success: true,
      data: {
        id: result.rewardId,
        reward_id: result.rewardId,
        student_id: payload.student_id,
        reward_category: payload.reward_category,
        reward_category_label: categoryLabel(payload.reward_category),
        points_awarded: payload.points,
        reward_date: payload.reward_date,
        exam_subject: payload.exam_subject,
        exam_score: payload.exam_score,
        exam_type: payload.exam_type,
        message: `已向${result.student.nickname || result.student.username}发放 ${payload.points} 积分（${categoryLabel(payload.reward_category)}）`
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '发放特定奖励失败'
    });
  }
});

router.patch('/custom/:id', authMiddleware, async (req, res) => {
  if (!ensureRewardManager(req, res)) return;

  const rewardId = parsePositiveInt(req.params.id);
  if (!rewardId) {
    return res.status(400).json({ success: false, error: '奖励 ID 无效' });
  }

  let payload;
  try {
    payload = normalizeCustomRewardPayload(req.body || {});
  } catch (error) {
    return res.status(error.status || 400).json({ success: false, error: error.message });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const existing = await get('SELECT * FROM custom_rewards WHERE id = ?', [rewardId]);
      if (!existing) {
        const error = new Error('奖励记录不存在');
        error.status = 404;
        throw error;
      }

      const nextStudent = await get("SELECT id, username, nickname, role FROM users WHERE id = ? AND role = 'student'", [payload.student_id]);
      if (!nextStudent) {
        const error = new Error('学生不存在');
        error.status = 404;
        throw error;
      }

      const previousStudent = await get('SELECT id, current_points FROM users WHERE id = ?', [existing.student_id]);
      const pointsToRollback = existing.student_id === payload.student_id
        ? Math.max(existing.points - payload.points, 0)
        : existing.points;

      if (!previousStudent || previousStudent.current_points < pointsToRollback) {
        const error = new Error('这笔奖励对应的部分积分已经被使用，暂时不能这样修改');
        error.status = 400;
        throw error;
      }

      await run(
        `UPDATE custom_rewards
         SET student_id = ?,
             reward_category = ?,
             title = ?,
             description = ?,
             points = ?,
             reward_date = ?,
             exam_subject = ?,
             exam_score = ?,
             exam_type = ?
         WHERE id = ?`,
        [
          payload.student_id,
          payload.reward_category,
          payload.title,
          payload.description,
          payload.points,
          payload.reward_date,
          payload.exam_subject,
          payload.exam_score,
          payload.exam_type,
          rewardId
        ]
      );

      if (existing.student_id !== payload.student_id || existing.points !== payload.points) {
        await run(
          'UPDATE users SET current_points = current_points - ?, total_points = total_points - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [existing.points, existing.points, existing.student_id]
        );
        await run(
          'UPDATE users SET current_points = current_points + ?, total_points = total_points + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [payload.points, payload.points, payload.student_id]
        );
      }

      await run(
        `UPDATE point_transactions
         SET user_id = ?,
             amount = ?,
             description = ?,
             related_id = ?,
             reference_type = 'custom_reward'
         WHERE transaction_type = 'bonus'
           AND related_id = ?
           AND (reference_type = 'custom_reward' OR (reference_type IS NULL AND description LIKE '家长发放%奖励：%'))`,
        [
          payload.student_id,
          payload.points,
          buildCustomRewardTransactionDescription(payload.reward_category, payload.title),
          rewardId,
          rewardId
        ]
      );

      return {
        reward_id: rewardId,
        student: nextStudent,
        reward_category: payload.reward_category,
        reward_date: payload.reward_date,
        points: payload.points
      };
    });

    res.json({
      success: true,
      data: {
        id: result.reward_id,
        reward_id: result.reward_id,
        student_id: payload.student_id,
        reward_category: result.reward_category,
        reward_category_label: categoryLabel(result.reward_category),
        points_awarded: result.points,
        reward_date: result.reward_date,
        exam_subject: payload.exam_subject,
        exam_score: payload.exam_score,
        exam_type: payload.exam_type,
        message: `已更新${result.student.nickname || result.student.username}的特定奖励`
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '更新特定奖励失败'
    });
  }
});

router.delete('/custom/:id', authMiddleware, async (req, res) => {
  if (!ensureRewardManager(req, res)) return;

  const rewardId = parsePositiveInt(req.params.id);
  if (!rewardId) {
    return res.status(400).json({ success: false, error: '奖励 ID 无效' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const existing = await get('SELECT * FROM custom_rewards WHERE id = ?', [rewardId]);
      if (!existing) {
        const error = new Error('奖励记录不存在');
        error.status = 404;
        throw error;
      }

      const student = await get('SELECT id, current_points FROM users WHERE id = ?', [existing.student_id]);
      if (!student || student.current_points < existing.points) {
        const error = new Error('这笔奖励对应的积分已经被使用，暂时不能删除');
        error.status = 400;
        throw error;
      }

      await run(
        'UPDATE users SET current_points = current_points - ?, total_points = total_points - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [existing.points, existing.points, existing.student_id]
      );

      await run(
        `DELETE FROM point_transactions
         WHERE transaction_type = 'bonus'
           AND related_id = ?
           AND (reference_type = 'custom_reward' OR (reference_type IS NULL AND description LIKE '家长发放%奖励：%'))`,
        [rewardId]
      );

      await run('DELETE FROM custom_rewards WHERE id = ?', [rewardId]);

      return existing;
    });

    res.json({
      success: true,
      data: {
        id: rewardId,
        reward_id: rewardId,
        message: `已删除特定奖励「${result.title}」`
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '删除特定奖励失败'
    });
  }
});

router.post('/:id/exchange', authMiddleware, async (req, res) => {
  const rewardId = parsePositiveInt(req.params.id);

  if (!rewardId) {
    return res.status(400).json({ success: false, error: '奖励 ID 无效' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const reward = await get('SELECT * FROM rewards WHERE id = ? AND is_active = 1', [rewardId]);
      if (!reward) {
        const error = new Error('奖励不存在');
        error.status = 404;
        throw error;
      }

      if (reward.stock === 0) {
        const error = new Error('奖品已兑完');
        error.status = 400;
        throw error;
      }

      const user = await get('SELECT current_points FROM users WHERE id = ?', [req.user.id]);
      if (!user || user.current_points < reward.cost) {
        const error = new Error('积分不足');
        error.status = 400;
        throw error;
      }

      await run('UPDATE users SET current_points = current_points - ? WHERE id = ?', [reward.cost, req.user.id]);
      await run(
        'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, -reward.cost, 'exchange', `兑换奖励：${reward.name}`, rewardId]
      );

      if (reward.stock > 0) {
        await run('UPDATE rewards SET stock = stock - 1 WHERE id = ?', [rewardId]);
      }

      return {
        reward,
        remaining_points: user.current_points - reward.cost
      };
    });

    res.json({
      success: true,
      data: {
        id: rewardId,
        reward_id: rewardId,
        reward_name: result.reward.name,
        points_spent: result.reward.cost,
        remaining_points: result.remaining_points,
        message: `兑换成功！${result.reward.name}已添加到你的账户`
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '兑换失败'
    });
  }
});

module.exports = router;
