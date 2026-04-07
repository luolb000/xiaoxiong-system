const hanliCard = new URL('../assets/fanren/characters/hanli-card-finalized.svg', import.meta.url).href

const moDafuCard = new URL('../assets/fanren/bosses/mo-dafu-card-finalized.svg', import.meta.url).href
const wangchanCard = new URL('../assets/fanren/bosses/wangchan-card.svg', import.meta.url).href
const jiyinCard = new URL('../assets/fanren/bosses/jiyin-card.svg', import.meta.url).href
const yuanchaCard = new URL('../assets/fanren/bosses/yuancha-card.svg', import.meta.url).href
const kongjianCard = new URL('../assets/fanren/bosses/kongjian-card.svg', import.meta.url).href

const changchunCard = new URL('../assets/fanren/skills/changchun-card.svg', import.meta.url).href
const qingyuanCard = new URL('../assets/fanren/skills/qingyuan-card.svg', import.meta.url).href
const dayanCard = new URL('../assets/fanren/skills/dayan-card.svg', import.meta.url).href
const mingwangCard = new URL('../assets/fanren/skills/mingwang-card.svg', import.meta.url).href
const yuanciCard = new URL('../assets/fanren/skills/yuanci-card.svg', import.meta.url).href
const tianmoCard = new URL('../assets/fanren/skills/tianmo-card.svg', import.meta.url).href

const qingzhuCard = new URL('../assets/fanren/artifacts/qingzhu-card-finalized.svg', import.meta.url).href
const xutianCard = new URL('../assets/fanren/artifacts/xutian-card.svg', import.meta.url).href
const fengleiCard = new URL('../assets/fanren/artifacts/fenglei-card.svg', import.meta.url).href
const guiCard = new URL('../assets/fanren/artifacts/gui-card.svg', import.meta.url).href
const wuziCard = new URL('../assets/fanren/artifacts/wuzi-card.svg', import.meta.url).href
const yuanciShanCard = new URL('../assets/fanren/artifacts/yuanci-shan-card.svg', import.meta.url).href
const zhangtianpingCard = new URL('../assets/fanren/artifacts/zhangtianping-card.svg', import.meta.url).href

const referenceStatus = 'reference'
const referenceNote = '当前为本地统一卡面，占位运行稳定后可替换成动画参考精修图或同风格 AI 成品。'

export const FANREN_ASSET_REGISTRY = {
  hero: {
    key: 'hanli',
    name: '韩立',
    title: '青衫修士',
    summary: '当前主角主视觉，后续优先替换为动画参考精修图。',
    type: 'character',
    glyph: '韩',
    tone: 'jade',
    searchKeyword: '凡人修仙传 动画 人物 韩立',
    src: hanliCard,
    status: 'finalized',
    sourceNote: '已接入 ZCOOL 海报参考图并统一封装为本地卡面，供家庭内部运行时使用。',
  },
  bosses: [
    {
      key: 'mo-dafu',
      name: '墨大夫',
      title: '七玄门旧敌',
      summary: '炼气期主线 Boss，适合保留压迫感较强的近景卡面。',
      type: 'boss',
      glyph: '墨',
      tone: 'ink',
      searchKeyword: '凡人修仙传 动画 人物 墨大夫',
      src: moDafuCard,
      status: 'finalized',
      sourceNote: '已接入百科角色主图并统一封装为本地 Boss 卡面，供家庭内部运行时使用。',
    },
    {
      key: 'wangchan',
      name: '王蝉',
      title: '鬼灵门少主',
      summary: '筑基期强敌，建议保留紫金与邪气兼具的角色识别度。',
      type: 'boss',
      glyph: '蝉',
      tone: 'amber',
      searchKeyword: '凡人修仙传 动画 人物 王蝉',
      src: wangchanCard,
      status: referenceStatus,
      sourceNote: '优先参考动画中鬼灵门王蝉的造型与配色，当前为统一本地卡面。',
    },
    {
      key: 'jiyin',
      name: '极阴祖师',
      title: '乱星海魔修',
      summary: '结丹期压迫型 Boss，后续可强化紫黑气场和法袍质感。',
      type: 'boss',
      glyph: '极',
      tone: 'violet',
      searchKeyword: '凡人修仙传 动画 人物 极阴祖师',
      src: jiyinCard,
      status: referenceStatus,
      sourceNote: '参考动画极阴祖师的高阶魔修气质，当前为统一本地卡面。',
    },
    {
      key: 'yuancha',
      name: '元刹圣祖分魂',
      title: '上界魔魂',
      summary: '元婴阶段关键 Boss，建议保持赤金与邪祟并存的压迫感。',
      type: 'boss',
      glyph: '元',
      tone: 'crimson',
      searchKeyword: '凡人修仙传 动画 人物 元刹圣祖分魂',
      src: yuanchaCard,
      status: referenceStatus,
      sourceNote: '动画直接参考不足时，可在现有卡面基础上用同风格 AI 补全分魂形象。',
    },
    {
      key: 'kongjian',
      name: '空间节点与界面之力',
      title: '隐藏终局障碍',
      summary: '化神阶段的隐藏障碍型 Boss，适合黑金与青灰的异界视觉。',
      type: 'boss',
      glyph: '界',
      tone: 'sky',
      searchKeyword: '凡人修仙传 动画 空间节点 界面之力',
      src: kongjianCard,
      status: referenceStatus,
      sourceNote: '动画中缺少完整人格化形象，建议后续沿黑金裂界风格做统一隐藏 Boss 精修图。',
    },
  ],
  skills: [
    {
      key: 'changchun',
      name: '长春功',
      title: '入门修行功法',
      summary: '每日灵力获取 +10%',
      type: 'skill',
      glyph: '功',
      tone: 'jade',
      searchKeyword: '凡人修仙传 动画 功法 长春功',
      power: 6,
      src: changchunCard,
      status: referenceStatus,
      sourceNote: '动画无明确功法卡面时，先用统一卷轴式本地卡面表现。',
    },
    {
      key: 'qingyuan',
      name: '青元剑诀',
      title: '剑修主战功法',
      summary: '所有攻击技能倍率 +25%',
      type: 'skill',
      glyph: '剑',
      tone: 'sky',
      searchKeyword: '凡人修仙传 动画 功法 青元剑诀',
      power: 18,
      src: qingyuanCard,
      status: referenceStatus,
      sourceNote: referenceNote,
    },
    {
      key: 'dayan',
      name: '大衍诀',
      title: '神识推演秘术',
      summary: '暴击率 +12%，高档掉率 +3%',
      type: 'skill',
      glyph: '衍',
      tone: 'violet',
      searchKeyword: '凡人修仙传 动画 功法 大衍诀',
      power: 15,
      src: dayanCard,
      status: referenceStatus,
      sourceNote: referenceNote,
    },
    {
      key: 'mingwang',
      name: '明王诀',
      title: '护体炼身法门',
      summary: 'HP +25%，DEF +15%',
      type: 'skill',
      glyph: '王',
      tone: 'amber',
      searchKeyword: '凡人修仙传 动画 功法 明王诀',
      power: 10,
      src: mingwangCard,
      status: referenceStatus,
      sourceNote: referenceNote,
    },
    {
      key: 'yuanci',
      name: '元磁神光',
      title: '高阶压制神通',
      summary: '敌方 DEF 视为降低 25%',
      type: 'skill',
      glyph: '磁',
      tone: 'crimson',
      searchKeyword: '凡人修仙传 动画 功法 元磁神光',
      power: 20,
      src: yuanciCard,
      status: referenceStatus,
      sourceNote: referenceNote,
    },
    {
      key: 'tianmo',
      name: '梵圣真魔功',
      title: '终局级魔功',
      summary: 'ATK、DEF、HP 全面 +20%',
      type: 'skill',
      glyph: '魔',
      tone: 'ink',
      searchKeyword: '凡人修仙传 动画 功法 梵圣真魔功',
      power: 26,
      src: tianmoCard,
      status: referenceStatus,
      sourceNote: '终局功法优先保持黑金魔功视觉，后续可换成更强烈的动画参考精修卡。',
    },
  ],
  artifacts: [
    {
      key: 'qingzhu',
      name: '青竹蜂云剑',
      title: '韩立主战飞剑',
      summary: '主战法器，稳定增伤',
      type: 'artifact',
      glyph: '青',
      tone: 'jade',
      searchKeyword: '凡人修仙传 动画 法器 青竹蜂云剑',
      power: 16,
      src: qingzhuCard,
      status: 'finalized',
      sourceNote: '已接入 B 站解析视频封面并统一裁切为法器卡面，供家庭内部运行时使用。',
    },
    {
      key: 'xutian',
      name: '虚天鼎',
      title: '顶级护身重宝',
      summary: '顶级护盾与压制重宝',
      type: 'artifact',
      glyph: '鼎',
      tone: 'gold',
      searchKeyword: '凡人修仙传 动画 法器 虚天鼎',
      power: 14,
      src: xutianCard,
      status: referenceStatus,
      sourceNote: '优先参考动画虚天鼎造型，统一为深底鎏金风格卡面。',
    },
    {
      key: 'fenglei',
      name: '风雷翅',
      title: '高速机动法器',
      summary: '提升机动与先手',
      type: 'artifact',
      glyph: '翅',
      tone: 'sky',
      searchKeyword: '凡人修仙传 动画 法器 风雷翅',
      power: 12,
      src: fengleiCard,
      status: referenceStatus,
      sourceNote: referenceNote,
    },
    {
      key: 'gui',
      name: '鬼罗幡',
      title: '控场型法宝',
      summary: '控制型法宝，压低 Boss 反击',
      type: 'artifact',
      glyph: '幡',
      tone: 'violet',
      searchKeyword: '凡人修仙传 动画 法器 鬼罗幡',
      power: 15,
      src: guiCard,
      status: referenceStatus,
      sourceNote: referenceNote,
    },
    {
      key: 'wuzi',
      name: '五子同心魔',
      title: '召唤型魔宝',
      summary: '召唤联动型法宝',
      type: 'artifact',
      glyph: '魔',
      tone: 'crimson',
      searchKeyword: '凡人修仙传 动画 法器 五子同心魔',
      power: 18,
      src: wuziCard,
      status: referenceStatus,
      sourceNote: referenceNote,
    },
    {
      key: 'yuanci-shan',
      name: '元磁山',
      title: '终局级镇压重宝',
      summary: '终局重宝，压制敌方法宝',
      type: 'artifact',
      glyph: '山',
      tone: 'ink',
      searchKeyword: '凡人修仙传 动画 法器 元磁山',
      power: 24,
      src: yuanciShanCard,
      status: referenceStatus,
      sourceNote: '终局重宝优先参考动画质感，后续可替换成更厚重的山岳型精修卡面。',
    },
    {
      key: 'zhangtianping',
      name: '掌天瓶',
      title: '隐藏底牌重宝',
      summary: '隐藏底牌，兼顾突破与掉落',
      type: 'artifact',
      glyph: '瓶',
      tone: 'gold',
      searchKeyword: '凡人修仙传 动画 法宝 掌天瓶',
      power: 30,
      src: zhangtianpingCard,
      status: referenceStatus,
      sourceNote: '掌天瓶优先参考动画世界观质感制作卡面，当前为统一本地占位图。',
    },
  ],
}

export const FANREN_STAGE_LIBRARY = [
  {
    key: 'lianqi',
    name: '炼气期',
    chapter: '七玄门 · 太南小会 · 黄枫谷前期',
    thresholdPoints: 300,
    requirement: '累计完成作业 30 次',
    rewardText: '掉落基础功法与入门法器',
    glyph: '炼',
    tone: 'jade',
    bosses: ['墨大夫', '余子童', '金光上人'],
    featuredBoss: '墨大夫',
    drops: ['长春功', '青竹蜂云剑', '掌天瓶'],
  },
  {
    key: 'zhuji',
    name: '筑基期',
    chapter: '黄枫谷 · 燕家堡 · 灵石矿 · 乱星海初入',
    thresholdPoints: 1200,
    requirement: '85 分以上考试 8 次 / 90 分以上考试 3 次 / 每日任务 60 次',
    rewardText: '掉落筑基层装备与稳定功法',
    glyph: '筑',
    tone: 'sky',
    bosses: ['王蝉', '燕家强敌', '灵矿争夺者'],
    featuredBoss: '王蝉',
    drops: ['青元剑诀', '大衍诀', '灵石矿资源'],
  },
  {
    key: 'jiedan',
    name: '结丹期',
    chapter: '外星海苦修 · 结丹初期 · 妙音门',
    thresholdPoints: 6500,
    requirement: '累计积分 6500 / 击败第一档 Boss 2 次',
    rewardText: '掉落第一档功法与更强法器',
    glyph: '丹',
    tone: 'amber',
    bosses: ['极阴祖师', '虚天殿顶尖结丹修士', '外海争斗者'],
    featuredBoss: '极阴祖师',
    drops: ['虚天鼎', '明王诀', '化灵符'],
  },
  {
    key: 'yuanying',
    name: '元婴期',
    chapter: '灵渺园 · 七灵岛 · 天澜草原',
    thresholdPoints: 16000,
    requirement: '累计积分 16000 / 第一档重宝或第一档功法 3 次',
    rewardText: '掉落高阶重宝与终局功法',
    glyph: '婴',
    tone: 'violet',
    bosses: ['元刹圣祖分魂', '车老妖化身', '金蛟王'],
    featuredBoss: '元刹圣祖分魂',
    drops: ['元磁神光', '风雷翅', '五子同心魔'],
  },
  {
    key: 'huashen',
    name: '化神期',
    chapter: '昆吾山 · 小极宫 · 空间节点',
    thresholdPoints: 24000,
    requirement: '终局 Boss 解锁 / 高阶资源齐备',
    rewardText: '掉落终局重宝与隐藏 Boss 线索',
    glyph: '神',
    tone: 'crimson',
    bosses: ['空间节点与界面之力', '顶级障碍者', '一般清障型对手'],
    featuredBoss: '空间节点与界面之力',
    drops: ['梵圣真魔功', '元磁山', '风雷翅'],
  },
]

export function getAssetByKey(group, key) {
  const source = FANREN_ASSET_REGISTRY[group]
  if (Array.isArray(source)) {
    return source.find((item) => item.key === key) || null
  }
  if (source && typeof source === 'object') {
    return source.key === key ? source : null
  }
  return null
}

export function getAssetByName(group, name) {
  const source = FANREN_ASSET_REGISTRY[group]
  if (Array.isArray(source)) {
    return source.find((item) => item.name === name) || null
  }
  if (source && typeof source === 'object') {
    return source.name === name ? source : null
  }
  return null
}
