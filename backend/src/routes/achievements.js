const express = require('express');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

router.get('/', authMiddleware, (req, res) => {
  res.json({
    success: true,
    data: {
      count: 0,
      total_count: 0,
      achievements: [],
      disabled: true,
      message: '旧成就系统已下线'
    }
  });
});

router.post('/:id/claim', authMiddleware, (req, res) => {
  res.status(410).json({
    success: false,
    error: '旧成就系统已下线'
  });
});

async function checkAchievements() {
  return [];
}

module.exports = { router, checkAchievements };
