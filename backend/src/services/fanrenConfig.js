const FANREN_STAGE_LIBRARY = [
  {
    key: 'lianqi',
    name: '炼气期',
    chapter: '七玄门 - 太南小会 - 黄枫谷前期',
    thresholdPoints: 300,
    requirement: '累计完成作业 30 次',
    rewardText: '掉落基础功法与入门法器',
    glyph: '炼',
    tone: 'jade',
    bosses: ['墨大夫', '余子童', '金光上人'],
    bossKeys: ['mo-dafu', 'yu-zitong', 'jin-guang-shang-ren'],
    featuredBoss: '墨大夫',
    drops: ['长春功', '青竹蜂云剑', '掌天瓶'],
  },
  {
    key: 'zhuji',
    name: '筑基期',
    chapter: '黄枫谷 - 燕家堡 - 灵石矿 - 乱星海初入',
    thresholdPoints: 1200,
    requirement: '85 分以上考试 8 次 / 90 分以上考试 3 次 / 每日任务 60 次',
    rewardText: '掉落筑基层装备与稳定功法',
    glyph: '筑',
    tone: 'sky',
    bosses: ['王蝉', '燕家强敌', '灵矿争夺者'],
    bossKeys: ['wang-chan', 'yan-jia-qiang-di', 'ling-kuang-zheng-duo-zhe'],
    featuredBoss: '王蝉',
    drops: ['青元剑诀', '大衍决', '风雷翅'],
  },
  {
    key: 'jiedan',
    name: '结丹期',
    chapter: '外星海苦修 - 结丹初期 - 妙音门',
    thresholdPoints: 6500,
    requirement: '累计灵力 6500 / 击败第一档 Boss 2 次',
    rewardText: '掉落第一档功法与更强法器',
    glyph: '丹',
    tone: 'amber',
    bosses: ['极阴祖师', '虚天殿顶尖结丹修士', '外海争斗者'],
    bossKeys: ['ji-yin', 'xu-tian-dian-ding-jian-jie-dan-xiu-shi', 'wai-hai-zheng-dou-zhe'],
    featuredBoss: '极阴祖师',
    drops: ['虚天鼎', '明王诀', '化灵符'],
  },
  {
    key: 'yuanying',
    name: '元婴期',
    chapter: '灵渺园 - 七灵岛 - 天澜草原',
    thresholdPoints: 16000,
    requirement: '累计灵力 16000 / 第一档重宝或第一档功法 3 次',
    rewardText: '掉落高阶重宝与终局功法',
    glyph: '婴',
    tone: 'violet',
    bosses: ['元刹圣祖分魂', '车老妖化身', '金蛟王'],
    bossKeys: ['yuan-cha-sheng-zu-fen-hun', 'che-lao-yao-hua-shen', 'jin-jiao-wang'],
    featuredBoss: '元刹圣祖分魂',
    drops: ['元磁神光', '风雷翅', '五子同心魔'],
  },
  {
    key: 'huashen',
    name: '化神期',
    chapter: '昆吾山 - 小极宫 - 空间节点',
    thresholdPoints: 24000,
    requirement: '终局 Boss 解锁 / 高阶资源齐备',
    rewardText: '掉落终局重宝与隐藏 Boss 线索',
    glyph: '神',
    tone: 'crimson',
    bosses: ['空间节点与界面之力', '顶级障碍者', '一般清障型对手'],
    bossKeys: ['kong-jian-jie-dian', 'ding-ji-zhang-ai-zhe', 'yi-ban-qing-zhang-xing-dui-shou'],
    featuredBoss: '空间节点与界面之力',
    drops: ['梵圣真魔功', '元磁山', '风雷翅'],
  },
];

const FANREN_SKILL_LIBRARY = [
  { key: 'changchun', name: '长春功', glyph: '功', tone: 'jade', summary: '每日灵力获取 +10%', power: 6, multiplier: 1.08, critBonus: 0.02, searchKeyword: '凡人修仙传 动画 功法 长春功' },
  { key: 'qingyuan', name: '青元剑诀', glyph: '剑', tone: 'sky', summary: '所有攻击技能倍率 +25%', power: 18, multiplier: 1.25, critBonus: 0.03, searchKeyword: '凡人修仙传 动画 功法 青元剑诀' },
  { key: 'dayan', name: '大衍决', glyph: '衍', tone: 'violet', summary: '暴击率 +12%，高档掉率 +3%', power: 15, multiplier: 1.18, critBonus: 0.12, searchKeyword: '凡人修仙传 动画 功法 大衍决' },
  { key: 'mingwang', name: '明王诀', glyph: '王', tone: 'amber', summary: 'HP +25%，DEF +15%', power: 10, multiplier: 1.12, critBonus: 0.02, searchKeyword: '凡人修仙传 动画 功法 明王诀' },
  { key: 'yuanci', name: '元磁神光', glyph: '磁', tone: 'crimson', summary: '敌方 DEF 视为降低 25%', power: 20, multiplier: 1.18, critBonus: 0.04, searchKeyword: '凡人修仙传 动画 功法 元磁神光' },
  { key: 'tianmo', name: '梵圣真魔功', glyph: '魔', tone: 'ink', summary: 'ATK、DEF、HP 全面 +20%', power: 26, multiplier: 1.22, critBonus: 0.05, searchKeyword: '凡人修仙传 动画 功法 梵圣真魔功' },
];

const FANREN_ARTIFACT_LIBRARY = [
  { key: 'qingzhu', name: '青竹蜂云剑', glyph: '青', tone: 'jade', summary: '主战法器，稳定增伤', power: 16, searchKeyword: '凡人修仙传 动画 法器 青竹蜂云剑' },
  { key: 'xutian', name: '虚天鼎', glyph: '鼎', tone: 'gold', summary: '顶级护盾与压制重宝', power: 14, searchKeyword: '凡人修仙传 动画 法器 虚天鼎' },
  { key: 'fenglei', name: '风雷翅', glyph: '翅', tone: 'sky', summary: '提升机动与先手', power: 12, searchKeyword: '凡人修仙传 动画 法器 风雷翅' },
  { key: 'gui', name: '鬼罗幡', glyph: '幡', tone: 'violet', summary: '控制型法宝，压低 Boss 反击', power: 15, searchKeyword: '凡人修仙传 动画 法器 鬼罗幡' },
  { key: 'wuzi', name: '五子同心魔', glyph: '魔', tone: 'crimson', summary: '召唤联动型法宝', power: 18, searchKeyword: '凡人修仙传 动画 法器 五子同心魔' },
  { key: 'yuanci-shan', name: '元磁山', glyph: '山', tone: 'ink', summary: '终局重宝，压制敌方法宝', power: 24, searchKeyword: '凡人修仙传 动画 法器 元磁山' },
  { key: 'zhangtianping', name: '掌天瓶', glyph: '瓶', tone: 'gold', summary: '隐藏底牌，兼顾突破与掉落', power: 30, searchKeyword: '凡人修仙传 动画 人物 掌天瓶' },
];

const FANREN_BOSS_LIBRARY = [
  { key: 'mo-dafu', name: '墨大夫', stageKey: 'lianqi', tier: 'first', hp: 220, atk: 28, def: 10, exp: 120, special: '毒伤效果，每回合附加 5 点伤害', assetKey: 'mo-dafu', dropKeys: ['changchun', 'qingzhu', 'zhangtianping'] },
  { key: 'yu-zitong', name: '余子童', stageKey: 'lianqi', tier: 'first', hp: 220, atk: 28, def: 10, exp: 120, special: '神识侵扰，降低玩家 10% 暴击率', assetKey: null, dropKeys: ['changchun', 'qingzhu'] },
  { key: 'jin-guang-shang-ren', name: '金光上人', stageKey: 'lianqi', tier: 'second', hp: 150, atk: 20, def: 6, exp: 70, special: '金光术，首回合伤害 +20%', assetKey: null, dropKeys: ['qingzhu', 'zhangtianping'] },
  { key: 'wang-chan', name: '王蝉', stageKey: 'zhuji', tier: 'first', hp: 520, atk: 55, def: 20, exp: 280, special: '血灵大法，血量低于 50% 时 ATK +15%', assetKey: 'wangchan', dropKeys: ['qingyuan', 'dayan', 'fenglei'] },
  { key: 'yan-jia-qiang-di', name: '燕家强敌', stageKey: 'zhuji', tier: 'second', hp: 380, atk: 42, def: 15, exp: 180, special: '鬼道术法，10% 吸血', assetKey: null, dropKeys: ['qingyuan', 'fenglei'] },
  { key: 'ling-kuang-zheng-duo-zhe', name: '灵矿争夺者', stageKey: 'zhuji', tier: 'third', hp: 240, atk: 28, def: 10, exp: 90, special: '中规中矩，无特殊机制', assetKey: null, dropKeys: ['dayan'] },
  { key: 'ji-yin', name: '极阴祖师', stageKey: 'jiedan', tier: 'first', hp: 980, atk: 105, def: 38, exp: 520, special: '阴魂缠身，降低玩家 10% 闪避', assetKey: 'jiyin', dropKeys: ['xutian', 'mingwang', 'yuanci-shan'] },
  { key: 'xu-tian-dian-ding-jian-jie-dan-xiu-shi', name: '虚天殿顶尖结丹修士', stageKey: 'jiedan', tier: 'second', hp: 760, atk: 82, def: 30, exp: 360, special: '法宝连击，20% 概率二连击', assetKey: null, dropKeys: ['xutian', 'mingwang'] },
  { key: 'wai-hai-zheng-dou-zhe', name: '外海争斗者', stageKey: 'jiedan', tier: 'third', hp: 480, atk: 55, def: 18, exp: 180, special: '中规中矩，偏消耗战', assetKey: null, dropKeys: ['fenglei'] },
  { key: 'yuan-cha-sheng-zu-fen-hun', name: '元刹圣祖分魂', stageKey: 'yuanying', tier: 'first', hp: 2200, atk: 210, def: 70, exp: 1300, special: '强压制，玩家每回合额外消耗 5 灵力', assetKey: 'yuancha', dropKeys: ['yuanci', 'fenglei', 'wuzi'] },
  { key: 'che-lao-yao-hua-shen', name: '车老妖化身', stageKey: 'yuanying', tier: 'first', hp: 2200, atk: 210, def: 70, exp: 1300, special: '妖躯防御，受到的暴击伤害降低 25%', assetKey: 'yuancha', dropKeys: ['yuanci-shan', 'wuzi'] },
  { key: 'jin-jiao-wang', name: '金蛟王', stageKey: 'yuanying', tier: 'first', hp: 2200, atk: 210, def: 70, exp: 1300, special: '龙威，首回合直接造成高额伤害', assetKey: 'yuancha', dropKeys: ['yuanci-shan', 'tianmo'] },
  { key: 'kong-jian-jie-dian', name: '空间节点与界面之力', stageKey: 'huashen', tier: 'first', hp: 6800, atk: 520, def: 185, exp: 5200, special: '最终 Boss，二阶段：血量低于 50% 时 ATK +20%、DEF +20%', assetKey: 'kongjian', dropKeys: ['yuanci-shan', 'tianmo', 'zhangtianping'] },
  { key: 'ding-ji-zhang-ai-zhe', name: '顶级障碍者', stageKey: 'huashen', tier: 'second', hp: 5200, atk: 410, def: 145, exp: 3600, special: '终局拦截型 Boss', assetKey: null, dropKeys: ['tianmo', 'yuanci-shan'] },
  { key: 'yi-ban-qing-zhang-xing-dui-shou', name: '一般清障型对手', stageKey: 'huashen', tier: 'third', hp: 3200, atk: 260, def: 92, exp: 1600, special: '终局杂兵型强敌', assetKey: null, dropKeys: ['wuzi'] },
];

const FANREN_REALM_LIBRARY = [
  { key: 'lianqi', name: '炼气期', minPoints: 0, stageKey: 'lianqi' },
  { key: 'zhuji', name: '筑基期', minPoints: 1200, stageKey: 'zhuji' },
  { key: 'jiedan', name: '结丹期', minPoints: 6500, stageKey: 'jiedan' },
  { key: 'yuanying', name: '元婴期', minPoints: 16000, stageKey: 'yuanying' },
  { key: 'huashen', name: '化神期', minPoints: 24000, stageKey: 'huashen' },
];

const DEFAULT_FANREN_LOADOUT = {
  skillKey: 'changchun',
  equipmentKeys: ['qingzhu', 'xutian'],
};

const FANREN_STARTER_INVENTORY = [
  { itemKey: 'changchun', itemType: 'skill', rarity: 'green', quantity: 1 },
  { itemKey: 'qingzhu', itemType: 'artifact', rarity: 'blue', quantity: 1 },
  { itemKey: 'xutian', itemType: 'artifact', rarity: 'purple', quantity: 1 },
];

const FANREN_CATALOG = {
  stages: FANREN_STAGE_LIBRARY,
  realms: FANREN_REALM_LIBRARY,
  skills: FANREN_SKILL_LIBRARY,
  artifacts: FANREN_ARTIFACT_LIBRARY,
  bosses: FANREN_BOSS_LIBRARY,
};

const ITEM_MAP = new Map([
  ...FANREN_SKILL_LIBRARY.map((item) => [item.key, { ...item, itemType: 'skill' }]),
  ...FANREN_ARTIFACT_LIBRARY.map((item) => [item.key, { ...item, itemType: 'artifact' }]),
]);

const BOSS_BY_KEY = new Map(FANREN_BOSS_LIBRARY.map((boss) => [boss.key, boss]));
const BOSS_BY_NAME = new Map(FANREN_BOSS_LIBRARY.map((boss) => [boss.name, boss]));
const STAGE_BY_KEY = new Map(FANREN_STAGE_LIBRARY.map((stage) => [stage.key, stage]));
const REALM_BY_KEY = new Map(FANREN_REALM_LIBRARY.map((realm) => [realm.key, realm]));

function getStageByKey(key) {
  return STAGE_BY_KEY.get(String(key || '').trim()) || null;
}

function getStageByPoints(totalPoints = 0) {
  const numericPoints = Number(totalPoints || 0);
  let current = FANREN_REALM_LIBRARY[0];
  for (const realm of FANREN_REALM_LIBRARY) {
    if (numericPoints >= realm.minPoints) {
      current = realm;
    }
  }
  return current;
}

function isStageUnlocked(stageOrKey, totalPoints = 0) {
  const stage = typeof stageOrKey === 'string'
    ? getStageByKey(stageOrKey)
    : stageOrKey;
  if (!stage) return false;
  if (stage.key === FANREN_STAGE_LIBRARY[0]?.key) {
    return true;
  }
  return Number(totalPoints || 0) >= Number(stage.thresholdPoints || 0);
}

function getUnlockedStageCount(totalPoints = 0) {
  return FANREN_STAGE_LIBRARY.filter((stage) => isStageUnlocked(stage, totalPoints)).length;
}

function buildStageCards(totalPoints = 0) {
  const numericPoints = Number(totalPoints || 0);
  return FANREN_STAGE_LIBRARY.map((stage) => ({
    ...stage,
    progress: Math.min(Math.round((numericPoints / Math.max(stage.thresholdPoints || 1, 1)) * 100), 100),
    unlocked: isStageUnlocked(stage, numericPoints),
  }));
}

function getBossByKey(key) {
  return BOSS_BY_KEY.get(String(key || '').trim()) || null;
}

function getBossByName(name) {
  return BOSS_BY_NAME.get(String(name || '').trim()) || null;
}

function getItemByKey(key) {
  return ITEM_MAP.get(String(key || '').trim()) || null;
}

function getItemByName(name) {
  const target = String(name || '').trim();
  if (!target) return null;
  for (const item of ITEM_MAP.values()) {
    if (item.name === target) return item;
  }
  return null;
}

function normalizeLoadout(input = {}) {
  const skillKey = getItemByKey(input.skillKey || input.manualKey || input.manual_key || input.skill_key)?.key || DEFAULT_FANREN_LOADOUT.skillKey;
  const inputEquipment = Array.isArray(input.equipmentKeys)
    ? input.equipmentKeys
    : Array.isArray(input.equipment_keys)
      ? input.equipment_keys
      : [input.primaryArtifactKey || input.primary_artifact_key, input.secondaryArtifactKey || input.secondary_artifact_key].filter(Boolean);

  const equipmentKeys = [];
  for (const rawKey of inputEquipment) {
    const item = getItemByKey(rawKey);
    if (item && item.itemType === 'artifact' && !equipmentKeys.includes(item.key)) {
      equipmentKeys.push(item.key);
    }
  }

  for (const fallbackKey of DEFAULT_FANREN_LOADOUT.equipmentKeys) {
    if (equipmentKeys.length >= 2) break;
    if (!equipmentKeys.includes(fallbackKey)) {
      equipmentKeys.push(fallbackKey);
    }
  }

  return {
    skillKey,
    manualKey: skillKey,
    equipmentKeys: equipmentKeys.slice(0, 2),
    primaryArtifactKey: equipmentKeys[0] || DEFAULT_FANREN_LOADOUT.equipmentKeys[0],
    secondaryArtifactKey: equipmentKeys[1] || DEFAULT_FANREN_LOADOUT.equipmentKeys[1],
  };
}

function serializeLoadout(input = {}) {
  return JSON.stringify(normalizeLoadout(input));
}

function highestUnlockedStageKey(totalPoints = 0) {
  const unlocked = FANREN_STAGE_LIBRARY.filter((stage) => isStageUnlocked(stage, totalPoints));
  return (unlocked[unlocked.length - 1] || FANREN_STAGE_LIBRARY[0])?.key || 'lianqi';
}

function getRealmByPoints(totalPoints = 0) {
  const current = getStageByPoints(totalPoints);
  return REALM_BY_KEY.get(current.key) || FANREN_REALM_LIBRARY[0];
}

function buildFanrenBattleTitle(stage, boss) {
  return `挑战 ${stage?.name || '修真副本'} - ${boss?.name || '未知 Boss'}`;
}

function buildFanrenBattleSummary(result, boss, manaConsumed) {
  if (result === 'victory') {
    return `击败 ${boss?.name || 'Boss'}，本次投入 ${manaConsumed} 灵力。`;
  }
  return `未能完全击破 ${boss?.name || 'Boss'}，本次实际消耗 ${manaConsumed} 灵力。`;
}

function buildFanrenBattleNotes(result, stage, boss, manaConsumed, expGained, memoryBonus = 0) {
  const notes = [
    `副本：${stage?.name || '未知副本'}。`,
    `目标：${boss?.name || '未知 Boss'}。`,
    `投入：${manaConsumed} 灵力。`,
  ];
  if (result === 'victory') {
    notes.push(`本次获得 ${expGained} 修为经验。`);
  } else {
    notes.push(`斗法心得增益：${Math.round((memoryBonus || 0) * 100)}%。`);
  }
  return notes;
}

module.exports = {
  FANREN_CATALOG,
  FANREN_STAGE_LIBRARY,
  FANREN_BOSS_LIBRARY,
  FANREN_SKILL_LIBRARY,
  FANREN_ARTIFACT_LIBRARY,
  FANREN_REALM_LIBRARY,
  DEFAULT_FANREN_LOADOUT,
  FANREN_STARTER_INVENTORY,
  getStageByKey,
  getStageByPoints,
  isStageUnlocked,
  getUnlockedStageCount,
  buildStageCards,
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
};
