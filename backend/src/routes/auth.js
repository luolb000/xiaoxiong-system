const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db } = require('../models/db');
const config = require('../../config');

const router = express.Router();
const ALLOWED_REGISTER_ROLES = new Set(['student', 'parent']);

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

// 用户注册
router.post('/register', (req, res) => {
  const { username, password, role = 'student', nickname } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ success: false, error: '用户名和密码不能为空' });
  }

  if (typeof username !== 'string' || username.trim().length < 3) {
    return res.status(400).json({ success: false, error: '用户名至少 3 位' });
  }

  if (typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ success: false, error: '密码至少 6 位' });
  }

  if (!ALLOWED_REGISTER_ROLES.has(role)) {
    return res.status(400).json({ success: false, error: '仅允许注册 student 或 parent 角色' });
  }

  db.get('SELECT id FROM users WHERE username = ?', [username.trim()], async (err, existingUser) => {
    if (err) {
      return res.status(500).json({ success: false, error: '数据库错误' });
    }

    if (existingUser) {
      return res.status(400).json({ success: false, error: '用户名已存在' });
    }

    try {
      const password_hash = await bcrypt.hash(password, 10);

      db.run(
        'INSERT INTO users (username, password_hash, role, nickname) VALUES (?, ?, ?, ?)',
        [username.trim(), password_hash, role, (nickname || username).trim()],
        function(insertErr) {
          if (insertErr) {
            return res.status(500).json({ success: false, error: '注册失败' });
          }

          const user = { id: this.lastID, username: username.trim(), role };
          const token = signToken(user);

          res.json({
            success: true,
            data: {
              id: user.id,
              username: user.username,
              nickname: (nickname || username).trim(),
              role,
              token
            }
          });
        }
      );
    } catch (error) {
      return res.status(500).json({ success: false, error: '注册失败' });
    }
  });
});

// 用户登录
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ success: false, error: '用户名和密码不能为空' });
  }

  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (err) {
      return res.status(500).json({ success: false, error: '数据库错误' });
    }

    if (!user) {
      return res.status(401).json({ success: false, error: '用户名或密码错误' });
    }

    try {
      const validPassword = await bcrypt.compare(password, user.password_hash);
      if (!validPassword) {
        return res.status(401).json({ success: false, error: '用户名或密码错误' });
      }

      const today = new Date().toISOString().split('T')[0];
      db.run('UPDATE users SET last_active_date = ? WHERE id = ?', [today, user.id]);

      const token = signToken(user);
      res.json({
        success: true,
        data: {
          id: user.id,
          username: user.username,
          nickname: user.nickname,
          role: user.role,
          level: user.level,
          experience: user.experience,
          current_points: user.current_points,
          total_points: user.total_points,
          streak_days: user.streak_days,
          avatar_url: user.avatar_url,
          token
        }
      });
    } catch (error) {
      return res.status(500).json({ success: false, error: '登录失败' });
    }
  });
});

router.get('/students', require('../middleware/auth').authMiddleware, (req, res) => {
  if (req.user.role !== 'parent' && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '权限不足' });
  }

  db.all(
    `SELECT id, username, nickname, role, current_points, total_points, streak_days, level
     FROM users
     WHERE role = 'student'
     ORDER BY CASE WHEN lower(username) = 'richard' THEN 0 ELSE 1 END, id`,
    [],
    (err, users) => {
      if (err) {
        return res.status(500).json({ success: false, error: '获取学生列表失败' });
      }

      res.json({
        success: true,
        data: {
          count: users.length,
          students: users
        }
      });
    }
  );
});

router.get('/me', require('../middleware/auth').authMiddleware, (req, res) => {
  db.get(
    'SELECT id, username, role, nickname, avatar_url, level, experience, current_points, total_points, streak_days, last_active_date FROM users WHERE id = ?',
    [req.user.id],
    (err, user) => {
      if (err || !user) {
        return res.status(404).json({ success: false, error: '用户不存在' });
      }

      const expToNextLevel = user.level * 500;

      res.json({
        success: true,
        data: {
          ...user,
          experience_to_next: expToNextLevel
        }
      });
    }
  );
});

module.exports = router;
