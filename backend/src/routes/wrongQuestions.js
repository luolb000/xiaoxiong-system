const express = require('express');
const { db, transaction } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');
const { checkAchievements } = require('./achievements');

const router = express.Router();
const ALLOWED_SUBJECTS = new Set(['chinese', 'math', 'english']);
const ALLOWED_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);
const ALLOWED_ERROR_TYPES = new Set(['calculation', 'concept', 'reading', 'other']);
const ALLOWED_MASTERY = new Set(['new', 'learning', 'mastered']);

function parsePositiveInt(value) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parsePage(value, fallback) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function generateReviewSchedule() {
  const intervals = [1, 3, 7, 15];
  const schedule = [];
  let currentDate = new Date();

  intervals.forEach(interval => {
    const reviewDate = new Date(currentDate);
    reviewDate.setDate(reviewDate.getDate() + interval);
    schedule.push({
      date: reviewDate.toISOString().split('T')[0],
      interval
    });
  });

  return JSON.stringify(schedule);
}

router.get('/', authMiddleware, (req, res) => {
  const { subject, mastery, difficulty } = req.query;
  const page = parsePage(req.query.page, 1);
  const limit = Math.min(parsePage(req.query.limit, 20), 100);
  const offset = (page - 1) * limit;
  const requestedUserId = parsePositiveInt(req.query.user_id);

  const targetUserId = (requestedUserId && (req.user.role === 'parent' || req.user.role === 'admin'))
    ? requestedUserId
    : req.user.id;

  if (subject && !ALLOWED_SUBJECTS.has(subject)) {
    return res.status(400).json({ success: false, error: 'subject 无效' });
  }
  if (mastery && !ALLOWED_MASTERY.has(mastery)) {
    return res.status(400).json({ success: false, error: 'mastery 无效' });
  }
  if (difficulty && !ALLOWED_DIFFICULTIES.has(difficulty)) {
    return res.status(400).json({ success: false, error: 'difficulty 无效' });
  }

  let sql = 'SELECT * FROM wrong_questions WHERE user_id = ?';
  const params = [targetUserId];

  if (subject) {
    sql += ' AND subject = ?';
    params.push(subject);
  }
  if (mastery) {
    sql += ' AND mastery = ?';
    params.push(mastery);
  }
  if (difficulty) {
    sql += ' AND difficulty = ?';
    params.push(difficulty);
  }

  sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  db.all(sql, params, (err, questions) => {
    if (err) {
      return res.status(500).json({ success: false, error: '获取错题失败' });
    }

    db.get('SELECT COUNT(*) as total FROM wrong_questions WHERE user_id = ?', [targetUserId], (countErr, countResult) => {
      if (countErr) {
        return res.status(500).json({ success: false, error: '获取错题失败' });
      }

      res.json({
        success: true,
        data: {
          questions: questions.map(q => ({
            id: q.id,
            subject: q.subject,
            grade_level: q.grade_level,
            question_text: q.question_text,
            question_image: q.question_image,
            answer: q.answer,
            wrong_answer: q.wrong_answer,
            error_type: q.error_type,
            analysis: q.analysis,
            difficulty: q.difficulty,
            mastery: q.mastery,
            review_count: q.review_count,
            correct_count: q.correct_count,
            next_review_date: q.next_review_date,
            created_at: q.created_at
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

router.get('/review/today', authMiddleware, (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  const requestedUserId = parsePositiveInt(req.query.user_id);
  const targetUserId = (requestedUserId && (req.user.role === 'parent' || req.user.role === 'admin'))
    ? requestedUserId
    : req.user.id;

  db.all(`
    SELECT * FROM wrong_questions 
    WHERE user_id = ? AND next_review_date <= ? AND mastery != 'mastered'
    ORDER BY next_review_date
  `, [targetUserId, today], (err, questions) => {
    if (err) {
      return res.status(500).json({ success: false, error: '获取复习任务失败' });
    }

    res.json({
      success: true,
      data: {
        date: today,
        count: questions.length,
        total_count: questions.length,
        questions: questions.map(q => ({
          id: q.id,
          subject: q.subject,
          question_text: q.question_text,
          question_image: q.question_image,
          answer: q.answer,
          wrong_answer: q.wrong_answer,
          analysis: q.analysis,
          difficulty: q.difficulty,
          mastery: q.mastery,
          review_count: q.review_count,
          correct_count: q.correct_count,
          next_review_date: q.next_review_date
        }))
      }
    });
  });
});

router.post('/', authMiddleware, (req, res) => {
  const {
    subject,
    grade_level,
    question_text,
    question_image,
    answer,
    wrong_answer,
    error_type,
    analysis,
    difficulty = 'medium'
  } = req.body || {};

  if (!question_text && !question_image) {
    return res.status(400).json({ success: false, error: '题目内容不能为空' });
  }
  if (subject && !ALLOWED_SUBJECTS.has(subject)) {
    return res.status(400).json({ success: false, error: 'subject 无效' });
  }
  if (difficulty && !ALLOWED_DIFFICULTIES.has(difficulty)) {
    return res.status(400).json({ success: false, error: 'difficulty 无效' });
  }
  if (error_type && !ALLOWED_ERROR_TYPES.has(error_type)) {
    return res.status(400).json({ success: false, error: 'error_type 无效' });
  }

  const gradeLevel = grade_level == null ? null : parsePositiveInt(grade_level);
  if (grade_level != null && !gradeLevel) {
    return res.status(400).json({ success: false, error: 'grade_level 必须是正整数' });
  }

  const nextReviewDate = new Date();
  nextReviewDate.setDate(nextReviewDate.getDate() + 1);

  db.run(`
    INSERT INTO wrong_questions 
    (user_id, subject, grade_level, question_text, question_image, answer, wrong_answer, error_type, analysis, difficulty, next_review_date, review_schedule) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    req.user.id,
    subject || null,
    gradeLevel,
    question_text || null,
    question_image || null,
    answer || null,
    wrong_answer || null,
    error_type || null,
    analysis || null,
    difficulty,
    nextReviewDate.toISOString().split('T')[0],
    generateReviewSchedule()
  ], function(err) {
    if (err) {
      return res.status(500).json({ success: false, error: '添加错题失败' });
    }

    res.json({
      success: true,
      data: {
        id: this.lastID,
        question_id: this.lastID,
        message: '错题已添加'
      }
    });
  });
});

router.post('/:id/master', authMiddleware, async (req, res) => {
  const questionId = parsePositiveInt(req.params.id);
  if (!questionId) {
    return res.status(400).json({ success: false, error: '错题 ID 无效' });
  }

  try {
    await transaction(async ({ get, run }) => {
      const question = await get('SELECT * FROM wrong_questions WHERE id = ? AND user_id = ?', [questionId, req.user.id]);
      if (!question) {
        const error = new Error('错题不存在');
        error.status = 404;
        throw error;
      }

      if (question.mastery === 'mastered') {
        const error = new Error('该错题已掌握');
        error.status = 400;
        throw error;
      }

      await run(`
        UPDATE wrong_questions 
        SET mastery = 'mastered', mastered_at = datetime('now'), correct_count = correct_count + 1, next_review_date = NULL
        WHERE id = ?
      `, [questionId]);
    });

    res.json({
      success: true,
      data: {
        question_id: questionId,
        mastery: 'mastered',
        message: '恭喜掌握此错题！'
      }
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '更新失败'
    });
  }
});

router.post('/:id/review', authMiddleware, async (req, res) => {
  const questionId = parsePositiveInt(req.params.id);
  const { correct } = req.body || {};

  if (!questionId) {
    return res.status(400).json({ success: false, error: '错题 ID 无效' });
  }
  if (typeof correct !== 'boolean') {
    return res.status(400).json({ success: false, error: 'correct 必须是布尔值' });
  }

  try {
    const result = await transaction(async ({ get, run }) => {
      const question = await get('SELECT * FROM wrong_questions WHERE id = ? AND user_id = ?', [questionId, req.user.id]);
      if (!question) {
        const error = new Error('错题不存在');
        error.status = 404;
        throw error;
      }

      if (question.mastery === 'mastered') {
        const error = new Error('该错题已掌握，无需重复复习');
        error.status = 400;
        throw error;
      }

      const newReviewCount = question.review_count + 1;
      const newCorrectCount = correct ? question.correct_count + 1 : question.correct_count;

      let newMastery = 'learning';
      let nextReviewDate;

      if (correct && newCorrectCount >= 3) {
        newMastery = 'mastered';
        nextReviewDate = null;
      } else {
        const schedule = JSON.parse(question.review_schedule || '[]');
        const currentIndex = Math.min(newReviewCount - 1, schedule.length - 1);

        if (schedule[currentIndex]) {
          nextReviewDate = schedule[currentIndex].date;
        } else {
          const date = new Date();
          date.setDate(date.getDate() + 3);
          nextReviewDate = date.toISOString().split('T')[0];
        }
      }

      await run(`
        UPDATE wrong_questions 
        SET review_count = ?, correct_count = ?, mastery = ?, next_review_date = ?
        WHERE id = ?
      `, [newReviewCount, newCorrectCount, newMastery, nextReviewDate, questionId]);

      let pointsEarned = 0;
      if (correct) {
        pointsEarned = 2;
        await run(
          'UPDATE users SET current_points = current_points + ?, total_points = total_points + ? WHERE id = ?',
          [pointsEarned, pointsEarned, req.user.id]
        );
        await run(
          'INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id) VALUES (?, ?, ?, ?, ?)',
          [req.user.id, pointsEarned, 'task', '错题复习奖励', questionId]
        );
      }

      return {
        question_id: questionId,
        correct,
        mastery: newMastery,
        next_review_date: nextReviewDate,
        points_earned: pointsEarned,
        review_count: newReviewCount,
        correct_count: newCorrectCount
      };
    });

    const newAchievements = await checkAchievements(req.user.id);
    res.json({ success: true, data: { ...result, new_achievements: newAchievements } });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      error: error.status ? error.message : '更新失败'
    });
  }
});

router.delete('/:id', authMiddleware, (req, res) => {
  const questionId = parsePositiveInt(req.params.id);
  if (!questionId) {
    return res.status(400).json({ success: false, error: '错题 ID 无效' });
  }

  db.run('DELETE FROM wrong_questions WHERE id = ? AND user_id = ?', [questionId, req.user.id], function(err) {
    if (err) {
      return res.status(500).json({ success: false, error: '删除失败' });
    }

    if (this.changes === 0) {
      return res.status(404).json({ success: false, error: '错题不存在' });
    }

    res.json({
      success: true,
      data: {
        question_id: questionId,
        message: '错题已删除'
      }
    });
  });
});

module.exports = router;
