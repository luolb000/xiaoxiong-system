const crypto = require('crypto');
const express = require('express');
const { transaction } = require('../models/db');
const { authMiddleware } = require('../middleware/auth');
const {
  FANREN_CATALOG,
  DEFAULT_FANREN_LOADOUT,
  FANREN_STARTER_INVENTORY,
  buildStageCards,
  getStageByKey,
  isStageUnlocked,
  getBossByKey,
  getBossByName,
  getItemByKey,
  getItemByName,
  normalizeLoadout,
  serializeLoadout,
  highestUnlockedStageKey,
  getRealmByPoints,
  buildFanrenBattleTitle,
  buildFanrenBattleSummary,
  buildFanrenBattleNotes,
  getUnlockedStageCount,
} = require('../services/fanrenConfig');

const router = express.Router();

function parsePositiveInt(value, fallback = null) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeInt(value, fallback = null) {
  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function parseMaybeJson(value, fallback = null) {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch (_) {
    return fallback;
  }
}

function resolveTargetUserId(req, source = req.query) {
  const requestedUserId = parsePositiveInt(source.user_id, null);
  if ((req.user.role === 'parent' || req.user.role === 'admin') && requestedUserId) {
    return requestedUserId;
  }
  return req.user.id;
}

function formatSubjectLabel(subject) {
  return {
    chinese: '语文',
    math: '数学',
    english: '英语',
    general: '综合',
  }[String(subject || '').trim().toLowerCase()] || String(subject || '综合');
}

function getSeededFloat(...parts) {
  const hash = crypto.createHash('sha256').update(parts.join('|')).digest();
  return hash.readUInt32BE(0) / 0xffffffff;
}

function normalizeInventoryRow(row) {
  const item = getItemByKey(row.item_key) || getItemByName(row.item_key) || null;
  return {
    id: row.id,
    user_id: row.user_id,
    item_key: row.item_key,
    item_type: row.item_type || item?.itemType || 'artifact',
    rarity: row.rarity || item?.rarity || null,
    quantity: Number(row.quantity || 0),
    source_battle_log_id: row.source_battle_log_id || null,
    metadata: parseMaybeJson(row.metadata_json, null),
    created_at: row.created_at,
    updated_at: row.updated_at,
    item: item
      ? {
          key: item.key,
          name: item.name,
          glyph: item.glyph,
          tone: item.tone,
          summary: item.summary,
          power: item.power,
          searchKeyword: item.searchKeyword,
          itemType: item.itemType,
        }
      : null,
    equipped: false,
  };
}

function normalizeBattleLogRow(row) {
  const damageReport = parseMaybeJson(row.damage_report_json, {});
  const snapshot = parseMaybeJson(row.snapshot_json, {});
  const stage = getStageByKey(row.dungeon_key) || null;
  const boss = getBossByKey(row.boss_key) || getBossByName(row.boss_name) || null;
  const drops = Array.isArray(damageReport?.drops) ? damageReport.drops : [];

  return {
    id: row.id,
    user_id: row.user_id,
    dungeon_key: row.dungeon_key,
    stage_key: row.dungeon_key,
    stage_name: stage?.name || row.dungeon_key,
    stage_chapter: stage?.chapter || null,
    boss_key: row.boss_key,
    boss_name: row.boss_name,
    boss_tier: row.boss_tier,
    boss: boss
      ? {
          key: boss.key,
          name: boss.name,
          stageKey: boss.stageKey,
          tier: boss.tier,
          hp: boss.hp,
          atk: boss.atk,
          def: boss.def,
          exp: boss.exp,
          special: boss.special,
          assetKey: boss.assetKey,
        }
      : null,
    mana_investment: Number(row.mana_investment || 0),
    mana_consumed: Number(row.mana_consumed || 0),
    result: row.result,
    exp_gained: Number(row.exp_gained || 0),
    reward_points: Number(row.reward_points || 0),
    reward: Number(row.reward_points || 0),
    drop_item_key: row.drop_item_key || null,
    drop_item_name: row.drop_item_name || null,
    drop_item_type: row.drop_item_type || null,
    drop_items: drops,
    damage: Number(damageReport?.totalDamage || damageReport?.damage || 0),
    damage_report: damageReport,
    snapshot,
    timestamp: row.created_at,
    created_at: row.created_at,
    notes: Array.isArray(damageReport?.notes) ? damageReport.notes : [],
    mode: 'backend',
    title: buildFanrenBattleTitle(stage, boss),
    summary: buildFanrenBattleSummary(row.result, boss, row.mana_consumed),
  };
}

async function ensureStarterInventory(ctx, userId) {
  for (const starter of FANREN_STARTER_INVENTORY) {
    const item = getItemByKey(starter.itemKey);
    if (!item) continue;
    await ctx.run(
      `INSERT INTO fanren_inventory (user_id, item_key, item_type, rarity, quantity, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, item_key) DO NOTHING`,
      [userId, item.key, starter.itemType || item.itemType, starter.rarity || item.rarity || null, starter.quantity || 1, JSON.stringify({ seed: true, source: 'starter' })]
    );
  }
}

async function ensureFanrenState(ctx, userId) {
  const user = await ctx.get(
    'SELECT id, username, nickname, role, current_points, total_points, streak_days FROM users WHERE id = ? AND role = \'student\'',
    [userId]
  );

  if (!user) {
    const error = new Error('学生不存在');
    error.status = 404;
    throw error;
  }

  const realm = getRealmByPoints(user.total_points);
  const stageKey = highestUnlockedStageKey(user.total_points);
  const defaultLoadout = normalizeLoadout(DEFAULT_FANREN_LOADOUT);
  let profile = await ctx.get('SELECT * FROM fanren_profiles WHERE user_id = ?', [userId]);

  if (!profile) {
    await ctx.run(
      `INSERT INTO fanren_profiles (user_id, realm_key, game_level, game_exp, current_dungeon_key, pity_counter, loadout_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, realm.key, 1, 0, stageKey, 0, serializeLoadout(defaultLoadout)]
    );
    profile = await ctx.get('SELECT * FROM fanren_profiles WHERE user_id = ?', [userId]);
  } else {
    const normalizedLoadout = normalizeLoadout(parseMaybeJson(profile.loadout_json, {}));
    const desiredLoadoutJson = serializeLoadout(normalizedLoadout);
    const updates = [];
    const params = [];

    if (profile.realm_key !== realm.key) {
      updates.push('realm_key = ?');
      params.push(realm.key);
    }
    if (profile.current_dungeon_key !== stageKey) {
      updates.push('current_dungeon_key = ?');
      params.push(stageKey);
    }
    if (!profile.loadout_json || profile.loadout_json !== desiredLoadoutJson || String(profile.loadout_json).includes('changchun_gong')) {
      updates.push('loadout_json = ?');
      params.push(desiredLoadoutJson);
    }
    if (updates.length) {
      updates.push('updated_at = CURRENT_TIMESTAMP');
      await ctx.run(`UPDATE fanren_profiles SET ${updates.join(', ')} WHERE user_id = ?`, [...params, userId]);
    }
    profile = await ctx.get('SELECT * FROM fanren_profiles WHERE user_id = ?', [userId]);
  }

  await ensureStarterInventory(ctx, userId);

  const inventoryRows = await ctx.all(
    'SELECT * FROM fanren_inventory WHERE user_id = ? ORDER BY item_type ASC, rarity DESC, item_key ASC',
    [userId]
  );

  return {
    user,
    profile,
    loadout: normalizeLoadout(parseMaybeJson(profile?.loadout_json, defaultLoadout)),
    inventoryRows,
  };
}

function buildInventoryPayload(rows = [], loadout = null) {
  const equipmentSet = new Set(loadout?.equipmentKeys || []);
  const skillKey = loadout?.skillKey || null;
  const items = rows.map((row) => {
    const normalized = normalizeInventoryRow(row);
    normalized.equipped = normalized.item_type === 'skill'
      ? normalized.item_key === skillKey
      : equipmentSet.has(normalized.item_key);
    return normalized;
  });

  return {
    items,
    skills: items.filter((item) => item.item_type === 'skill'),
    artifacts: items.filter((item) => item.item_type === 'artifact'),
  };
}

async function buildLearningSources(ctx, userId) {
  const today = new Date().toISOString().split('T')[0];

  const [homeworkRows, taskRows, rewardRows, wrongRows, todayPointsRow] = await Promise.all([
    ctx.all(
      `SELECT
         p.id,
         p.date,
         p.subject,
         p.title,
         p.content,
         COUNT(DISTINCT s.id) AS submission_count,
         COALESCE(SUM(CASE WHEN s.completion_status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_count,
         MAX(COALESCE(s.created_at, p.created_at)) AS latest_touch
       FROM daily_assignment_plans p
       LEFT JOIN homework_submissions s ON s.plan_id = p.id
       WHERE p.user_id = ?
       GROUP BY p.id
       ORDER BY p.date DESC, p.id DESC
       LIMIT 5`,
      [userId]
    ),
    ctx.all(
      `SELECT
         dl.id,
         dl.date,
         dl.points_earned,
         dl.reviewed_at,
         dl.completed_at,
         t.title,
         t.subject
       FROM daily_logs dl
       JOIN tasks t ON t.id = dl.task_id
       WHERE dl.user_id = ? AND dl.status = 'completed'
       ORDER BY COALESCE(dl.reviewed_at, dl.completed_at, dl.submitted_at, dl.date) DESC, dl.id DESC
       LIMIT 5`,
      [userId]
    ),
    ctx.all(
      `SELECT
         cr.id,
         cr.title,
         cr.reward_category,
         cr.points,
         cr.reward_date,
         cr.exam_subject,
         cr.exam_score,
         cr.exam_type,
         cr.created_at
       FROM custom_rewards cr
       WHERE cr.student_id = ?
       ORDER BY cr.reward_date DESC, cr.created_at DESC, cr.id DESC
       LIMIT 5`,
      [userId]
    ),
    ctx.all(
      `SELECT
         id,
         subject,
         question_text,
         mastery,
         next_review_date,
         review_count,
         created_at
       FROM wrong_questions
       WHERE user_id = ?
       ORDER BY COALESCE(next_review_date, created_at) DESC, id DESC
       LIMIT 5`,
      [userId]
    ),
    ctx.get(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM point_transactions
       WHERE user_id = ? AND amount > 0 AND date(created_at) = date('now')`,
      [userId]
    ),
  ]);

  const sources = [];

  for (const row of homeworkRows) {
    sources.push({
      kind: '作业',
      title: `${formatSubjectLabel(row.subject)} ${row.title || '作业'}`,
      points: Math.max(20, Number(row.completed_count || 0) * 10 + Number(row.submission_count || 0) * 5),
      note: `已提交 ${row.submission_count || 0} 张图，完成 ${row.completed_count || 0} 组。`,
      time: row.latest_touch || row.date,
      source_type: 'homework',
      source_id: row.id,
    });
  }

  for (const row of taskRows) {
    sources.push({
      kind: '任务',
      title: row.title || '每日任务',
      points: Number(row.points_earned || 0),
      note: `家长复核通过，${formatSubjectLabel(row.subject)} 任务已完成。`,
      time: row.reviewed_at || row.completed_at || row.date,
      source_type: 'task',
      source_id: row.id,
    });
  }

  for (const row of rewardRows) {
    sources.push({
      kind: row.reward_category === 'exam' ? '考试' : '特定奖励',
      title: row.title || '奖励',
      points: Number(row.points || 0),
      note: row.reward_category === 'exam'
        ? `${row.exam_subject ? formatSubjectLabel(row.exam_subject) : '考试'}${row.exam_type ? ` · ${row.exam_type}` : ''}${row.exam_score != null ? ` · ${row.exam_score} 分` : ''}`
        : '家长一次性发放的奖励积分',
      time: row.reward_date || row.created_at,
      source_type: 'reward',
      source_id: row.id,
    });
  }

  for (const row of wrongRows) {
    const isDue = row.next_review_date && row.next_review_date <= today;
    sources.push({
      kind: '错题',
      title: `${formatSubjectLabel(row.subject)}错题${row.id}`,
      points: isDue ? 8 : 3,
      note: `复习进度 ${row.review_count || 0} 次，${(row.mastery || '') === 'mastered' ? '已掌握' : '待复习'}`,
      time: row.next_review_date || row.created_at,
      source_type: 'wrong_question',
      source_id: row.id,
    });
  }

  sources.push({
    kind: '今日灵力',
    title: '今日正向积分',
    points: Number(todayPointsRow?.total || 0),
    note: '来自今天累计的正向积分流水。',
    time: today,
    source_type: 'points',
    source_id: null,
  });

  return sources
    .sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')))
    .slice(0, 8);
}

function chooseBossForStage(stage, bossKey) {
  if (!stage) return null;
  if (bossKey) {
    const picked = getBossByKey(bossKey);
    if (picked && picked.stageKey === stage.key) {
      return picked;
    }
  }

  const featured = getBossByName(stage.featuredBoss);
  if (featured) return featured;

  for (const key of stage.bossKeys || []) {
    const boss = getBossByKey(key);
    if (boss) return boss;
  }

  return null;
}

function pickBattleDrops(stage, boss, victory, seedBase) {
  if (!victory) return [];

  const rawPool = [
    ...(Array.isArray(boss?.dropKeys) ? boss.dropKeys : []),
    ...(Array.isArray(stage?.drops) ? stage.drops : []).map((name) => getItemByName(name)?.key).filter(Boolean),
  ];
  const pool = [...new Set(rawPool)].filter(Boolean);
  if (!pool.length) return [];

  const dropCount = boss?.tier === 'first' ? 2 : 1;
  const chosen = [];
  const remaining = [...pool];

  for (let i = 0; i < Math.min(dropCount, pool.length); i += 1) {
    const randomValue = getSeededFloat(seedBase, 'drop', i);
    const index = Math.min(remaining.length - 1, Math.floor(randomValue * remaining.length));
    chosen.push(remaining[index]);
    remaining.splice(index, 1);
  }

  return chosen;
}

function simulateBattle({ state, stage, boss, loadout, investment, memory }) {
  const skill = getItemByKey(loadout.skillKey) || getItemByKey(DEFAULT_FANREN_LOADOUT.skillKey);
  const artifacts = (loadout.equipmentKeys || [])
    .map((key) => getItemByKey(key))
    .filter(Boolean);
  const skillMultiplier = skill?.multiplier || 1;
  const skillPower = skill?.power || 0;
  const artifactPower = artifacts.reduce((sum, item) => sum + Number(item.power || 0), 0);
  const bossDefensePierce = skill?.key === 'yuanci' ? 0.25 : 0;
  const memoryBonus = Math.min(0.3, Number(memory?.damage_bonus || 0));
  const critChance = Math.min(0.45, 0.05 + Number(skill?.critBonus || 0) + artifacts.length * 0.01);
  const baseAttack = 18
    + Math.floor(Number(state.user.total_points || 0) / 25)
    + Math.floor(Number(state.user.current_points || 0) / 50)
    + Number(state.profile?.game_level || 1) * 4
    + skillPower;

  const rounds = [];
  let totalDamage = 0;

  for (let round = 1; round <= 3; round += 1) {
    const seed = `${state.user.id}|${stage.key}|${boss.key}|${investment}|${round}|${state.profile?.game_exp || 0}`;
    const variance = 0.92 + getSeededFloat(seed, 'variance') * 0.18;
    const crit = getSeededFloat(seed, 'crit') < critChance;
    const defense = boss.def * (0.25 - bossDefensePierce);
    let damage = (baseAttack * skillMultiplier + investment * 0.8 + artifactPower) * variance - defense;
    if (crit) damage *= 1.5;
    damage *= 1 + memoryBonus;
    damage = Math.max(1, Math.round(damage));
    totalDamage += damage;
    rounds.push({
      round,
      damage,
      crit,
      variance: Number(variance.toFixed(3)),
    });
  }

  return {
    totalDamage,
    rounds,
    critChance,
    skillMultiplier,
    baseAttack,
    skillPower,
    artifactPower,
    memoryBonus,
  };
}

async function persistInventoryDrops(ctx, userId, dropKeys = [], battleLogId = null, seedBase = '') {
  const droppedItems = [];
  for (const key of dropKeys) {
    const item = getItemByKey(key);
    if (!item) continue;
    await ctx.run(
      `INSERT INTO fanren_inventory (user_id, item_key, item_type, rarity, quantity, source_battle_log_id, metadata_json)
       VALUES (?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(user_id, item_key) DO UPDATE SET
         quantity = quantity + 1,
         source_battle_log_id = COALESCE(excluded.source_battle_log_id, fanren_inventory.source_battle_log_id),
         updated_at = CURRENT_TIMESTAMP`,
      [userId, item.key, item.itemType, item.rarity || null, battleLogId, JSON.stringify({ source: 'battle', seed: seedBase })]
    );
    droppedItems.push(item);
  }
  return droppedItems;
}

async function updateBossMemory(ctx, userId, boss, victory) {
  const existing = await ctx.get('SELECT * FROM fanren_boss_memories WHERE user_id = ? AND boss_key = ?', [userId, boss.key]);
  if (victory) {
    if (existing) {
      await ctx.run(
        `UPDATE fanren_boss_memories
         SET stack_count = 0, damage_bonus = 0, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ? AND boss_key = ?`,
        [userId, boss.key]
      );
    }
    return { stack_count: 0, damage_bonus: 0 };
  }

  const stackCount = Number(existing?.stack_count || 0) + 1;
  const damageBonus = Math.min(stackCount * 0.05, 0.3);
  await ctx.run(
    `INSERT INTO fanren_boss_memories (user_id, boss_key, boss_name, stack_count, damage_bonus)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, boss_key) DO UPDATE SET
       boss_name = excluded.boss_name,
       stack_count = excluded.stack_count,
       damage_bonus = excluded.damage_bonus,
       updated_at = CURRENT_TIMESTAMP`,
    [userId, boss.key, boss.name, stackCount, damageBonus]
  );
  return { stack_count: stackCount, damage_bonus: damageBonus };
}

async function buildOverviewPayload(ctx, userId) {
  const state = await ensureFanrenState(ctx, userId);
  const stages = buildStageCards(state.user.total_points);
  const [battleRows, victoryRow, gameExpRow, memoryRows, todayPointsRow] = await Promise.all([
    ctx.all(`SELECT * FROM fanren_battle_logs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 10`, [userId]),
    ctx.get(`SELECT COUNT(*) AS count FROM fanren_battle_logs WHERE user_id = ? AND result = 'victory'`, [userId]),
    ctx.get(`SELECT COALESCE(SUM(exp_gained), 0) AS total_exp FROM fanren_battle_logs WHERE user_id = ?`, [userId]),
    ctx.all(`SELECT * FROM fanren_boss_memories WHERE user_id = ? ORDER BY updated_at DESC, id DESC`, [userId]),
    ctx.get(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM point_transactions
       WHERE user_id = ? AND amount > 0 AND date(created_at) = date('now')`,
      [userId]
    ),
  ]);

  const logs = battleRows.map((row) => normalizeBattleLogRow(row));
  const currentRealm = getRealmByPoints(state.user.total_points);
  const victoryCount = Number(victoryRow?.count || 0);
  const gameExp = Number(gameExpRow?.total_exp || 0);
  const currentLevel = Math.max(1, Math.floor(gameExp / 500) + 1);

  await ctx.run(
    `UPDATE fanren_profiles
     SET realm_key = ?, current_dungeon_key = ?, game_exp = ?, game_level = ?, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ?`,
    [currentRealm.key, highestUnlockedStageKey(state.user.total_points), gameExp, currentLevel, userId]
  );

  const refreshedProfile = await ctx.get('SELECT * FROM fanren_profiles WHERE user_id = ?', [userId]);
  const latestBattle = logs[0] || null;
  const inventory = buildInventoryPayload(state.inventoryRows, state.loadout);
  const sources = await buildLearningSources(ctx, userId);

  return {
    profile: {
      user_id: state.user.id,
      username: state.user.username,
      nickname: state.user.nickname || state.user.username,
      realm_key: currentRealm.key,
      realm: currentRealm.name,
      current_points: Number(state.user.current_points || 0),
      total_points: Number(state.user.total_points || 0),
      streak_days: Number(state.user.streak_days || 0),
      game_exp: gameExp,
      game_level: Number(refreshedProfile?.game_level || currentLevel),
      victories: victoryCount,
      available_dungeons: getUnlockedStageCount(state.user.total_points),
      current_dungeon_key: refreshedProfile?.current_dungeon_key || highestUnlockedStageKey(state.user.total_points),
      today_points: Number(todayPointsRow?.total || 0),
      memory_bosses: memoryRows.map((row) => ({
        boss_key: row.boss_key,
        boss_name: row.boss_name,
        stack_count: Number(row.stack_count || 0),
        damage_bonus: Number(row.damage_bonus || 0),
        updated_at: row.updated_at,
      })),
    },
    loadout: {
      ...state.loadout,
      skill: getItemByKey(state.loadout.skillKey),
      primaryArtifact: getItemByKey(state.loadout.primaryArtifactKey),
      secondaryArtifact: getItemByKey(state.loadout.secondaryArtifactKey),
      totalPower: [state.loadout.skillKey, ...(state.loadout.equipmentKeys || [])]
        .map((key) => getItemByKey(key)?.power || 0)
        .reduce((sum, value) => sum + value, 0),
    },
    inventory,
    stages,
    logs,
    battle_logs: logs,
    battle: latestBattle,
    sources,
    catalog: FANREN_CATALOG,
  };
}

router.get('/overview', authMiddleware, async (req, res) => {
  try {
    const targetUserId = resolveTargetUserId(req);
    const payload = await transaction(async (ctx) => buildOverviewPayload(ctx, targetUserId));
    res.json({ success: true, data: payload });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.message || '获取凡人修仙传概览失败' });
  }
});

router.get('/inventory', authMiddleware, async (req, res) => {
  try {
    const targetUserId = resolveTargetUserId(req);
    const payload = await transaction(async (ctx) => {
      const state = await ensureFanrenState(ctx, targetUserId);
      return {
        profile: {
          user_id: state.user.id,
          nickname: state.user.nickname || state.user.username,
          current_points: Number(state.user.current_points || 0),
          total_points: Number(state.user.total_points || 0),
          realm: getRealmByPoints(state.user.total_points).name,
        },
        loadout: {
          ...state.loadout,
          skill: getItemByKey(state.loadout.skillKey),
          primaryArtifact: getItemByKey(state.loadout.primaryArtifactKey),
          secondaryArtifact: getItemByKey(state.loadout.secondaryArtifactKey),
        },
        inventory: buildInventoryPayload(state.inventoryRows, state.loadout),
        catalog: FANREN_CATALOG,
      };
    });

    res.json({ success: true, data: payload });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.message || '获取背包失败' });
  }
});

router.post('/loadout', authMiddleware, async (req, res) => {
  try {
    const targetUserId = resolveTargetUserId(req, req.body || {});
    const payload = await transaction(async (ctx) => {
      const state = await ensureFanrenState(ctx, targetUserId);
      const requestedLoadout = normalizeLoadout(req.body || {});
      const ownedKeys = new Set(state.inventoryRows.map((row) => row.item_key));
      const skill = getItemByKey(requestedLoadout.skillKey);

      if (!skill || skill.itemType !== 'skill') {
        const error = new Error('功法无效');
        error.status = 400;
        throw error;
      }
      if (!ownedKeys.has(skill.key)) {
        const error = new Error('当前未拥有这门功法');
        error.status = 400;
        throw error;
      }

      for (const artifactKey of requestedLoadout.equipmentKeys) {
        const artifact = getItemByKey(artifactKey);
        if (!artifact || artifact.itemType !== 'artifact') {
          const error = new Error('法器无效');
          error.status = 400;
          throw error;
        }
        if (!ownedKeys.has(artifact.key)) {
          const error = new Error(`当前未拥有法器「${artifact.name}」`);
          error.status = 400;
          throw error;
        }
      }

      await ctx.run(
        `UPDATE fanren_profiles
         SET loadout_json = ?, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ?`,
        [serializeLoadout(requestedLoadout), targetUserId]
      );

      return {
        loadout: {
          ...requestedLoadout,
          skill,
          primaryArtifact: getItemByKey(requestedLoadout.primaryArtifactKey),
          secondaryArtifact: getItemByKey(requestedLoadout.secondaryArtifactKey),
          totalPower: [requestedLoadout.skillKey, ...(requestedLoadout.equipmentKeys || [])]
            .map((key) => getItemByKey(key)?.power || 0)
            .reduce((sum, value) => sum + value, 0),
        },
        inventory: buildInventoryPayload(state.inventoryRows, requestedLoadout),
      };
    });

    res.json({ success: true, data: payload });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.message || '保存功法法器配置失败' });
  }
});

router.post('/challenge', authMiddleware, async (req, res) => {
  try {
    const targetUserId = resolveTargetUserId(req, req.body || {});
    const stageKey = String(req.body?.stage_key || req.body?.dungeon_key || '').trim();
    const bossKey = String(req.body?.boss_key || '').trim();
    const rawInvestment = parseNonNegativeInt(req.body?.mana_investment ?? req.body?.investment ?? req.body?.spirit_points, null);

    const battleOutcome = await transaction(async (ctx) => {
      const state = await ensureFanrenState(ctx, targetUserId);
      const stage = getStageByKey(stageKey || state.profile?.current_dungeon_key || highestUnlockedStageKey(state.user.total_points));

      if (!stage) {
        const error = new Error('副本不存在');
        error.status = 404;
        throw error;
      }

      if (!isStageUnlocked(stage, state.user.total_points)) {
        const error = new Error('副本尚未解锁');
        error.status = 403;
        throw error;
      }

      const boss = chooseBossForStage(stage, bossKey) || getBossByName(stage.featuredBoss);
      if (!boss) {
        const error = new Error('当前副本没有可挑战的 Boss');
        error.status = 404;
        throw error;
      }

      const currentPoints = Number(state.user.current_points || 0);
      const desiredInvestment = rawInvestment == null ? Math.min(60, currentPoints) : rawInvestment;
      const investment = Math.max(10, Math.min(desiredInvestment, currentPoints));
      if (investment < 10 || currentPoints < 10) {
        const error = new Error('当前灵力不足，至少需要 10 点灵力才能挑战');
        error.status = 400;
        throw error;
      }

      const memoryRow = await ctx.get('SELECT * FROM fanren_boss_memories WHERE user_id = ? AND boss_key = ?', [targetUserId, boss.key]);
      const simulation = simulateBattle({
        state,
        stage,
        boss,
        loadout: state.loadout,
        investment,
        memory: memoryRow,
      });
      const victory = simulation.totalDamage >= boss.hp;
      const manaConsumed = victory ? investment : Math.max(1, Math.ceil(investment * 0.3));
      const expGained = victory ? boss.exp : Math.max(20, Math.round(boss.exp * 0.35));
      const memory = await updateBossMemory(ctx, targetUserId, boss, victory);
      const seedBase = `${targetUserId}|${stage.key}|${boss.key}|${investment}|${simulation.totalDamage}|${Date.now()}`;
      const dropKeys = pickBattleDrops(stage, boss, victory, seedBase);
      const drops = await persistInventoryDrops(ctx, targetUserId, dropKeys, null, seedBase);
      const primaryDrop = drops.length ? drops[0] : null;

      await ctx.run(
        'UPDATE users SET current_points = current_points - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [manaConsumed, targetUserId]
      );
      await ctx.run(
        `INSERT INTO point_transactions (user_id, amount, transaction_type, description, related_id, reference_type)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [targetUserId, -manaConsumed, 'game_spend', `凡人修仙传挑战 ${boss.name}：消耗 ${manaConsumed} 灵力`, null, 'fanren_battle']
      );

      const battleInsert = await ctx.run(
        `INSERT INTO fanren_battle_logs (
           user_id, dungeon_key, boss_key, boss_name, boss_tier, mana_investment, mana_consumed,
           result, exp_gained, reward_points, drop_item_key, drop_item_name, drop_item_type,
           damage_report_json, snapshot_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          targetUserId,
          stage.key,
          boss.key,
          boss.name,
          boss.tier,
          investment,
          manaConsumed,
          victory ? 'victory' : 'defeat',
          expGained,
          expGained,
          primaryDrop?.key || null,
          primaryDrop?.name || null,
          primaryDrop?.itemType || null,
          JSON.stringify({
            totalDamage: simulation.totalDamage,
            rounds: simulation.rounds,
            critChance: simulation.critChance,
            skillMultiplier: simulation.skillMultiplier,
            baseAttack: simulation.baseAttack,
            skillPower: simulation.skillPower,
            artifactPower: simulation.artifactPower,
            memoryBonus: simulation.memoryBonus,
            victory,
            bossHp: boss.hp,
            bossDef: boss.def,
            bossAtk: boss.atk,
            drops: drops.map((item) => ({ key: item.key, name: item.name, itemType: item.itemType, rarity: item.rarity || null })),
          }),
          JSON.stringify({
            user_id: targetUserId,
            stage,
            boss,
            loadout: state.loadout,
            investment,
            manaConsumed,
            expGained,
            victory,
            memory,
          }),
        ]
      );

      const battleLog = normalizeBattleLogRow({
        id: battleInsert.lastID,
        user_id: targetUserId,
        dungeon_key: stage.key,
        boss_key: boss.key,
        boss_name: boss.name,
        boss_tier: boss.tier,
        mana_investment: investment,
        mana_consumed: manaConsumed,
        result: victory ? 'victory' : 'defeat',
        exp_gained: expGained,
        reward_points: expGained,
        drop_item_key: primaryDrop?.key || null,
        drop_item_name: primaryDrop?.name || null,
        drop_item_type: primaryDrop?.itemType || null,
        damage_report_json: JSON.stringify({
          totalDamage: simulation.totalDamage,
          rounds: simulation.rounds,
          critChance: simulation.critChance,
          skillMultiplier: simulation.skillMultiplier,
          baseAttack: simulation.baseAttack,
          skillPower: simulation.skillPower,
          artifactPower: simulation.artifactPower,
          memoryBonus: simulation.memoryBonus,
          victory,
          bossHp: boss.hp,
          bossDef: boss.def,
          bossAtk: boss.atk,
          drops: drops.map((item) => ({ key: item.key, name: item.name, itemType: item.itemType, rarity: item.rarity || null })),
        }),
        snapshot_json: JSON.stringify({
          user_id: targetUserId,
          stage,
          boss,
          loadout: state.loadout,
          investment,
          manaConsumed,
          expGained,
          victory,
          memory,
        }),
        created_at: new Date().toISOString(),
      });

      await ctx.run(
        `UPDATE fanren_profiles
         SET game_exp = COALESCE(game_exp, 0) + ?,
             game_level = ?,
             current_dungeon_key = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ?`,
        [expGained, Math.max(1, Math.floor((Number(state.profile?.game_exp || 0) + expGained) / 500) + 1), stage.key, targetUserId]
      );

      return {
        battle: {
          mode: 'backend',
          title: buildFanrenBattleTitle(stage, boss),
          boss: boss.name,
          boss_name: boss.name,
          result: victory
            ? `成功击破 ${boss.name}，掉落已入库。`
            : `未能完全击破 ${boss.name}，留下了斗法心得。`,
          damage: simulation.totalDamage,
          spend: manaConsumed,
          reward: expGained,
          drops: drops.map((item) => item.name),
          timestamp: new Date().toISOString(),
          notes: buildFanrenBattleNotes(victory ? 'victory' : 'defeat', stage, boss, manaConsumed, expGained, memory?.damage_bonus || 0),
          stage_key: stage.key,
          boss_key: boss.key,
          result_state: victory ? 'victory' : 'defeat',
        },
        latestBattle: battleLog,
      };
    });

    const overview = await transaction(async (ctx) => buildOverviewPayload(ctx, targetUserId));
    res.json({
      success: true,
      data: {
        ...overview,
        battle: battleOutcome.battle,
        latest_battle: battleOutcome.latestBattle,
      },
    });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.message || '挑战结算失败' });
  }
});

router.get('/logs', authMiddleware, async (req, res) => {
  try {
    const targetUserId = resolveTargetUserId(req);
    const limit = Math.min(parsePositiveInt(req.query.limit, 20) || 20, 50);
    const payload = await transaction(async (ctx) => {
      await ensureFanrenState(ctx, targetUserId);
      const rows = await ctx.all(
        `SELECT * FROM fanren_battle_logs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
        [targetUserId, limit]
      );
      const logs = rows.map((row) => normalizeBattleLogRow(row));
      return {
        user_id: targetUserId,
        count: logs.length,
        logs,
        battle_logs: logs,
      };
    });

    res.json({ success: true, data: payload });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, error: error.message || '获取战斗记录失败' });
  }
});

module.exports = router;
