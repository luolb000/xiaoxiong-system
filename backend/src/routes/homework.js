const express = require('express');
const { db, transaction } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');
const { checkAchievements } = require('./achievements');

const router = express.Router();

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parsePage(value, fallback) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

router.get('/', authMiddleware, (req, res) => {
  const status = req.query.status;
  const subject = req.query.subject;
  const page = parsePage(req.query.page, 1);
  const limit = Math.min(parsePage(req.query.limit, 20), 100);
  const offset = (page - 1) * limit;
  
  let sql = 'SELECT * FROM homework WHERE user_id = ?';
  const params = [req.user.id];
  
  if (status) {
    sql += ' AND status = ?';
    params.push(status);
  }
  if (subject) {
    sql += ' AND subject = ?';
    params.push(subject);
  }
  
  sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  
  db.all(sql, params, (err, homeworks) => {
    if (err) {
      return res.status(500).json({ success: false, error: '获取作业失败' });
    }
    
    db.get('SELECT COUNT(*) as total FROM homework WHERE user_id = ?', [req.user.id], (countErr, countResult) => {
      if (countErr) {
        return res.status(500).json({ success: false, error: '获取作业失败' });
      }

      res.json({
        success: true,
        data: {
          homeworks: homeworks.map(h => ({
            id: h.id,
            user_id: h.user_id,
            subject: h.subject,
            title: h.title,
            content: h.content,
            image_urls: h.image_urls ? JSON.parse(h.image_urls) : [],
            expected_duration: h.expected_duration,
            status: h.status,
            score: h.score,
            parent_feedback: h.parent_feedback,
            created_at: h.created_at,
            due_date: h.due_date,
            submitted_at: h.submitted_at,
            checked_at: h.checked_at
          })),
          pagination: {
            page,
            limit,
            total: countResult.total
          }
        }
      });
    });
  });
});

router.get('/pending', authMiddleware, (req, res) => {
  db.all(`
    SELECT * FROM homework 
    WHERE user_id = ? AND status = 'pending' 
    ORDER BY due_date, created_at
  `, [req.user.id], (err, homeworks) => {
    if (err) {
      return res.status(500).json({ success: false, error: '获取作业失败' });
    }
    
    res.json({
      success: true,
      data: {
        count: homeworks.length,
        total_count: homeworks.length,
        homeworks: homeworks.map(h => ({
          id: h.id,
          user_id: h.user_id,
          subject: h.subject,
          title: h.title,
          content: h.content,
          image_urls: h.image_urls ? JSON.parse(h.image_urls) : [],
          expected_duration: h.expected_duration,
          due_date: h.due_date,
          created_at: h.created_at
        }))
      }
    });
  });
});

router.post('/', authMiddleware, (req, res) => {
  if (req.user.role !== 'parent' && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足' });
  }
  
  const { 
    subject, 
    title, 
    content, 
    image_urls, 
    expected_duration, 
    due_date,
    student_id 
  } = req.body || {};
  
  if (!title || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ success: false, error: '作业标题不能为空' });
  }

  const targetUserId = student_id ? parsePositiveInt(student_id) : req.user.id;
  if (!targetUserId) {
    return res.status(400).json({ success: false, error: 'student_id 无效' });
  }

  if (image_urls && !Array.isArray(image_urls)) {
    return res.status(400).json({ success: false, error: 'image_urls 必须是数组' });
  }

  const duration = expected_duration == null ? null : parsePositiveInt(expected_duration);
  if (expected_duration != null && !duration) {
    return res.status(400).json({ success: false, error: 'expected_duration 必须是正整数' });
  }

  db.get('SELECT id, role FROM users WHERE id = ?', [targetUserId], (userErr, student) => {
    if (userErr) {
      return res.status(500).json({ success: false, error: '创建作业失败' });
    }

    if (!student) {
      return res.status(404).json({ success: false, error: '目标学生不存在' });
    }

    db.run(`
      INSERT INTO homework (user_id, subject, title, content, image_urls, expected_duration, due_date)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      targetUserId,
      subject || null,
      title.trim(),
      content || null,
      image_urls ? JSON.stringify(image_urls) : null,
      duration,
      due_date || null
    ], function(err) {
      if (err) {
        return res.status(500).json({ success: false, error: '创建作业失败' });
      }
      
      res.json({
        success: true,
        data: {
          id: this.lastID,
          homework_id: this.lastID,
          message: '作业已创建'
        }
      });
    });
  });
});

router.post('/:id/submit', authMiddleware, async (req, res) => {
  const homeworkId = parsePositiveInt(req.params.id);
  if (!homeworkId) {
    return res.status(400).json({ success: false, error: '作业 ID 无效' });
  }

  const { content, image_urls } = req.body || {};
  if (image_urls && !Array.isArray(image_urls)) {
    return res.status(400).json({ success: false, error: 'image_urls 必须是数组' });
  }

  try {
    await transaction(async ({ get, run }) => {
      const homework = await get('SELECT * FROM homework WHERE id = ? AND user_id = ?', [homeworkId, req.user.id]);
      if (!homework) {
        const error = new Error('作业不存在');
        error.status = 404;
        throw error;
      }

      if (homework.status !== 'pending') {
        const error = new Error('作业已提交或已检查');
        error.status = 400;
        throw error;
      }

      await run(
        `UPDATE homework SET status = 'submitted', content = ?, image_urls = ?, submitted_at = datetime('now') WHERE id = ?`,
        [content ?? homework.content, image_urls ? JSON.stringify(image_urls) : homework.image_urls, homeworkId]
      );

      const points = 5;
      await run(
        'UPDATE users SET current_points = current_points + ?, total_points = total_points + ? WHERE id = ?',
        [points, points, req.user.id]
      );
      await run(
        'INSERT INTO point_transactions (user_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
        [req.user.id, points, 'task', '提交作业']
      );
    });

    const newAchievements = await checkAchievements(req.user.id);

    res.json({
      success: true,
      data: {
        message: '作业已提交',
        points_earned: 5,
        new_achievements: newAchievements
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '提交失败'
    });
  }
});

router.post('/:id/check', authMiddleware, async (req, res) => {
  if (req.user.role !== 'parent' && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足' });
  }
  
  const homeworkId = parsePositiveInt(req.params.id);
  const { score, parent_feedback } = req.body || {};

  if (!homeworkId) {
    return res.status(400).json({ success: false, error: '作业 ID 无效' });
  }

  const parsedScore = parseInt(score, 10);
  if (!Number.isInteger(parsedScore) || parsedScore < 0 || parsedScore > 100) {
    return res.status(400).json({ success: false, error: 'score 必须是 0-100 的整数' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const homework = await get('SELECT * FROM homework WHERE id = ?', [homeworkId]);
      if (!homework) {
        const error = new Error('作业不存在');
        error.status = 404;
        throw error;
      }

      if (homework.status !== 'submitted' && homework.status !== 'checked') {
        const error = new Error('作业尚未提交，不能批改');
        error.status = 400;
        throw error;
      }

      await run(
        `UPDATE homework SET status = 'checked', score = ?, parent_feedback = ?, checked_at = datetime('now') WHERE id = ?`,
        [parsedScore, parent_feedback || null, homeworkId]
      );

      let reward = 0;
      if (parsedScore === 100) reward = 10;
      else if (parsedScore >= 90) reward = 5;

      if (reward > 0 && homework.status !== 'checked') {
        await run(
          'UPDATE users SET current_points = current_points + ?, total_points = total_points + ? WHERE id = ?',
          [reward, reward, homework.user_id]
        );
        await run(
          'INSERT INTO point_transactions (user_id, amount, transaction_type, description) VALUES (?, ?, ?, ?)',
          [homework.user_id, reward, 'bonus', `作业得分奖励：${parsedScore}分`]
        );
      }

      return { bonusPoints: reward, studentId: homework.user_id };
    });

    const studentAchievements = result.studentId ? await checkAchievements(result.studentId) : [];

    res.json({
      success: true,
      data: {
        message: '作业已批改',
        score: parsedScore,
        bonus_points: result.bonusPoints,
        new_achievements: studentAchievements
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '批改失败'
    });
  }
});

router.delete('/:id', authMiddleware, (req, res) => {
  const homeworkId = parsePositiveInt(req.params.id);

  if (req.user.role !== 'parent' && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足' });
  }

  if (!homeworkId) {
    return res.status(400).json({ success: false, error: '作业 ID 无效' });
  }
  
  db.run('DELETE FROM homework WHERE id = ?', [homeworkId], function(err) {
    if (err) {
      return res.status(500).json({ success: false, error: '删除失败' });
    }
    
    res.json({
      success: true,
      data: {
        message: '作业已删除'
      }
    });
  });
});

module.exports = router;
