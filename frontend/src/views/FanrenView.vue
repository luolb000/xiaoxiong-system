<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../lib/api'
import { useAuthStore } from '../stores/auth'
import { FANREN_ASSET_REGISTRY, FANREN_STAGE_LIBRARY, getAssetByKey, getAssetByName } from '../data/fanrenRegistry'

const auth = useAuthStore()

const loading = ref(false)
const challengeLoading = ref(false)
const savingLoadout = ref(false)
const demoMode = ref(true)
const investment = ref(60)
const selectedStageKey = ref(FANREN_STAGE_LIBRARY[0]?.key || 'lianqi')
const previewVisible = ref(false)
const previewAsset = ref(null)
const previewTitle = ref('')
const serverStages = ref([])
const brokenAssetMap = reactive({})

const inventoryData = reactive({
  items: [],
  skills: [],
  artifacts: [],
})

const profile = reactive({
  nickname: auth.user?.nickname || auth.user?.username || '小熊',
  realm: '炼气期',
  realm_hint: '先把任务、作业和特定奖励转成积分，慢慢堆修为。',
  current_points: 120,
  total_points: 860,
  streak_days: 0,
  game_exp: 0,
  game_level: 1,
  victories: 0,
  available_dungeons: 1,
  today_points: 0,
})

const loadout = reactive({
  skillKey: 'changchun',
  primaryArtifactKey: 'qingzhu',
  secondaryArtifactKey: 'xutian',
})

const battleState = reactive({
  mode: 'demo',
  title: '等待挑战',
  boss: '未开启',
  result: '先选择一个副本，再投入灵力挑战。',
  damage: 0,
  spend: 0,
  reward: 0,
  drops: [],
  timestamp: '',
  notes: [],
})

const recentSources = ref([])
const battleHistory = ref([])

const demoSources = [
  { kind: '作业', title: '数学一单4 完成', points: 20, note: '完成作业图片已归类并登记', time: '08:10' },
  { kind: '任务', title: '每日任务通过', points: 15, note: '家长复核通过后发放', time: '09:20' },
  { kind: '错题', title: '数学错题复习', points: 8, note: '今日待复习已完成', time: '11:05' },
  { kind: '考试', title: '数学月考 96 分', points: 45, note: '考试奖励直接转为积分', time: '13:40' },
  { kind: '特定奖励', title: '主动整理房间', points: 10, note: '家长一次性奖励', time: '18:30' },
]

const demoBattles = [
  {
    title: '挑战炼气期 · 墨大夫',
    boss: '墨大夫',
    result: '成功击破',
    damage: 186,
    spend: 40,
    reward: 120,
    timestamp: '昨天 20:18',
    mode: 'demo',
    drops: ['长春功', '青竹蜂云剑'],
  },
  {
    title: '挑战筑基期 · 王蝉',
    boss: '王蝉',
    result: '险胜',
    damage: 248,
    spend: 60,
    reward: 280,
    timestamp: '今天 07:58',
    mode: 'demo',
    drops: ['大衍诀', '风雷翅'],
  },
]

const selectedStage = computed(() => (
  stageCards.value.find((stage) => stage.key === selectedStageKey.value) || stageCards.value[0] || FANREN_STAGE_LIBRARY[0]
))

const heroAsset = computed(() => getAssetByKey('hero', 'hanli') || FANREN_ASSET_REGISTRY.hero)
const selectedBossAsset = computed(() => (
  getAssetByName('bosses', selectedStage.value?.featuredBoss) ||
  getAssetByName('bosses', selectedStage.value?.bosses?.[0]) ||
  null
))
const selectedSkillAsset = computed(() => getAssetByKey('skills', loadout.skillKey))
const primaryArtifactAsset = computed(() => getAssetByKey('artifacts', loadout.primaryArtifactKey))
const secondaryArtifactAsset = computed(() => getAssetByKey('artifacts', loadout.secondaryArtifactKey))

const stageCards = computed(() => {
  if (serverStages.value.length) {
    return serverStages.value
  }

  return FANREN_STAGE_LIBRARY.map((stage, index) => ({
    ...stage,
    progress: Math.min(Math.round((profile.total_points / stage.thresholdPoints) * 100), 100),
    unlocked: index === 0 || profile.total_points >= stage.thresholdPoints,
  }))
})

const unlockedStageCount = computed(() => stageCards.value.filter((stage) => stage.unlocked).length)

const registryCounts = computed(() => ({
  heroes: 1,
  bosses: FANREN_ASSET_REGISTRY.bosses.length,
  skills: FANREN_ASSET_REGISTRY.skills.length,
  artifacts: FANREN_ASSET_REGISTRY.artifacts.length,
  references: [
    FANREN_ASSET_REGISTRY.hero,
    ...FANREN_ASSET_REGISTRY.bosses,
    ...FANREN_ASSET_REGISTRY.skills,
    ...FANREN_ASSET_REGISTRY.artifacts,
  ].filter((item) => item.status === 'reference').length,
}))

const currentRealm = computed(() => {
  if (profile.realm) return profile.realm
  if (profile.total_points >= 24000) return '化神期'
  if (profile.total_points >= 16000) return '元婴期'
  if (profile.total_points >= 6500) return '结丹期'
  if (profile.total_points >= 1200) return '筑基期'
  return '炼气期'
})

const currentRealmHint = computed(() => {
  if (profile.realm_hint) return profile.realm_hint
  if (profile.total_points >= 24000) return '终局阶段，准备挑战空间节点。'
  if (profile.total_points >= 16000) return '高阶资源齐备，可以冲击元婴。'
  if (profile.total_points >= 6500) return '第一档 Boss 与高阶功法开始入手。'
  if (profile.total_points >= 1200) return '考试和任务的长期积累开始显形。'
  return '先稳住作业、任务和特定奖励积分。'
})

const currentManaCap = computed(() => Math.max(profile.current_points, 20))

const loadoutPower = computed(() => {
  const values = [selectedSkillAsset.value?.power, primaryArtifactAsset.value?.power, secondaryArtifactAsset.value?.power]
    .map((item) => Number(item || 0))
  return values.reduce((sum, item) => sum + item, 0)
})

const projectedDamage = computed(() => {
  const base = Math.round(investment.value * 0.82)
  const growth = Math.round(profile.total_points * 0.12)
  return base + growth + loadoutPower.value
})

const selectedStageProgressText = computed(() => {
  if (selectedStage.value?.unlocked) return '已解锁'
  return `${selectedStage.value?.progress || 0}%`
})

const sourceSummary = computed(() => {
  const buckets = new Map()
  for (const item of recentSources.value) {
    const prev = buckets.get(item.kind) || 0
    buckets.set(item.kind, prev + Number(item.points || 0))
  }
  return Array.from(buckets.entries()).map(([kind, points]) => ({ kind, points }))
})

const ownedSkillOptions = computed(() => {
  if (!inventoryData.skills.length) return FANREN_ASSET_REGISTRY.skills
  return inventoryData.skills
    .filter((item) => Number(item.quantity || 0) > 0)
    .map((item) => ({
      key: item.item?.key || item.key || item.item_key,
      name: item.item?.name || item.name || item.item_key,
      summary: item.item?.summary || item.summary || '',
      power: item.item?.power || item.power || 0,
      quantity: item.quantity || 1,
    }))
})

const ownedArtifactOptions = computed(() => {
  if (!inventoryData.artifacts.length) return FANREN_ASSET_REGISTRY.artifacts
  return inventoryData.artifacts
    .filter((item) => Number(item.quantity || 0) > 0)
    .map((item) => ({
      key: item.item?.key || item.key || item.item_key,
      name: item.item?.name || item.name || item.item_key,
      summary: item.item?.summary || item.summary || '',
      power: item.item?.power || item.power || 0,
      quantity: item.quantity || 1,
    }))
})

function normalizeStage(stage = {}) {
  const starterKey = FANREN_STAGE_LIBRARY[0]?.key
  const stageKey = stage.key || stage.stage_key || stage.id || 'unknown'
  const unlocked = stageKey === starterKey || Boolean(stage.unlocked)

  return {
    key: stageKey,
    name: stage.name || stage.stage_name || '未命名副本',
    chapter: stage.chapter || stage.section || '',
    thresholdPoints: Number(stage.thresholdPoints || stage.threshold_points || 0),
    requirement: stage.requirement || stage.unlock_rule || '',
    rewardText: stage.rewardText || stage.reward_text || '',
    glyph: stage.glyph || '界',
    tone: stage.tone || 'jade',
    bosses: Array.isArray(stage.bosses) ? stage.bosses : [],
    featuredBoss: stage.featuredBoss || stage.featured_boss || stage.bosses?.[0] || '',
    drops: Array.isArray(stage.drops) ? stage.drops : [],
    progress: Number(stage.progress || 0),
    unlocked,
  }
}

function normalizeSources(items = []) {
  return items.map((item, index) => ({
    kind: item.kind || item.type || '来源',
    title: item.title || item.name || `来源 ${index + 1}`,
    points: Number(item.points || item.point || 0),
    note: item.note || item.description || '',
    time: item.time || item.created_at || '',
  }))
}

function normalizeBattleHistory(items = []) {
  return items.map((item, index) => ({
    title: item.title || item.battle_name || `挑战 ${index + 1}`,
    boss: typeof item.boss === 'object'
      ? item.boss?.name || item.boss_name || ''
      : (item.boss || item.boss_name || ''),
    result: item.summary || item.result || item.status || '未知',
    damage: Number(item.damage || item.dealt_damage || 0),
    spend: Number(item.spend || item.mana_spent || 0),
    reward: item.reward || item.drop_summary || '',
    timestamp: item.timestamp || item.created_at || '',
    mode: item.mode || 'backend',
    drops: Array.isArray(item.drops) ? item.drops : [],
  }))
}

function applyInventoryPayload(payload = {}) {
  const inventory = payload.inventory || payload
  inventoryData.items = Array.isArray(inventory.items) ? inventory.items : []
  inventoryData.skills = Array.isArray(inventory.skills) ? inventory.skills : []
  inventoryData.artifacts = Array.isArray(inventory.artifacts) ? inventory.artifacts : []
}

function applyOverviewPayload(payload = {}) {
  const profilePayload = payload.profile || payload.hero || payload.student || payload.summary?.profile || {}
  profile.nickname = profilePayload.nickname || profile.nickname
  profile.realm = profilePayload.realm || profilePayload.stage_name || profile.realm
  profile.realm_hint = profilePayload.realm_hint || profile.realm_hint
  profile.current_points = Number(profilePayload.current_points ?? profile.current_points)
  profile.total_points = Number(profilePayload.total_points ?? profile.total_points)
  profile.streak_days = Number(profilePayload.streak_days ?? profile.streak_days)
  profile.game_exp = Number(profilePayload.game_exp ?? profile.game_exp)
  profile.game_level = Number(profilePayload.game_level ?? profile.game_level)
  profile.victories = Number(profilePayload.victories ?? profile.victories)
  profile.available_dungeons = Number(profilePayload.available_dungeons ?? profile.available_dungeons)
  profile.today_points = Number(profilePayload.today_points ?? profile.today_points)

  if (payload.loadout) {
    loadout.skillKey = payload.loadout.skillKey || payload.loadout.skill_key || payload.loadout.manualKey || loadout.skillKey
    loadout.primaryArtifactKey = payload.loadout.primaryArtifactKey || payload.loadout.primary_artifact_key || loadout.primaryArtifactKey
    loadout.secondaryArtifactKey = payload.loadout.secondaryArtifactKey || payload.loadout.secondary_artifact_key || loadout.secondaryArtifactKey
  }

  if (Array.isArray(payload.stages) && payload.stages.length) {
    serverStages.value = payload.stages.map(normalizeStage)
    const unlocked = serverStages.value.filter((stage) => stage.unlocked)
    selectedStageKey.value = (unlocked[unlocked.length - 1] || serverStages.value[0]).key
  }

  if (payload.inventory) {
    applyInventoryPayload(payload.inventory)
  }

  if (Array.isArray(payload.sources) || Array.isArray(payload.recent_sources)) {
    recentSources.value = normalizeSources(payload.sources || payload.recent_sources)
  }

  if (Array.isArray(payload.logs) || Array.isArray(payload.battle_logs)) {
    battleHistory.value = normalizeBattleHistory(payload.logs || payload.battle_logs)
  }

  if (payload.battle) {
    const battleBoss = typeof payload.battle.boss === 'object'
      ? payload.battle.boss?.name || payload.battle.boss_name || battleState.boss
      : (payload.battle.boss || payload.battle.boss_name || battleState.boss)
    const rawBattleResult = payload.battle.result || payload.battle.summary || battleState.result
    const battleResult = rawBattleResult === 'victory'
      ? `成功击破 ${battleBoss}。`
      : rawBattleResult === 'defeat'
        ? `未能完全击破 ${battleBoss}，但已经积累了斗法心得。`
        : rawBattleResult

    Object.assign(battleState, {
      mode: payload.battle.mode || 'backend',
      title: payload.battle.title || '挑战已结算',
      boss: battleBoss,
      result: battleResult,
      damage: Number(payload.battle.damage || 0),
      spend: Number(payload.battle.spend || 0),
      reward: Number(payload.battle.reward || 0),
      drops: Array.isArray(payload.battle.drops) ? payload.battle.drops : battleState.drops,
      timestamp: payload.battle.timestamp || payload.battle.created_at || battleState.timestamp,
      notes: Array.isArray(payload.battle.notes) ? payload.battle.notes : battleState.notes,
    })
  }

  demoMode.value = false
}

function resetDemoState() {
  profile.nickname = auth.user?.nickname || auth.user?.username || '小熊'
  profile.realm = '炼气期'
  profile.realm_hint = '先用任务、作业和特定奖励把总积分推起来。'
  profile.current_points = 120
  profile.total_points = 860
  profile.streak_days = 0
  profile.game_exp = 0
  profile.game_level = 1
  profile.victories = 1
  profile.available_dungeons = 1
  profile.today_points = 0

  loadout.skillKey = 'changchun'
  loadout.primaryArtifactKey = 'qingzhu'
  loadout.secondaryArtifactKey = 'xutian'
  serverStages.value = []
  inventoryData.items = []
  inventoryData.skills = []
  inventoryData.artifacts = []
  recentSources.value = [...demoSources]
  battleHistory.value = [...demoBattles]
  Object.assign(battleState, {
    mode: 'demo',
    title: '等待挑战',
    boss: '墨大夫',
    result: '先选择一个副本，再投入灵力挑战。',
    damage: 0,
    spend: 0,
    reward: 0,
    drops: ['长春功', '青竹蜂云剑'],
    timestamp: '',
    notes: ['资源注册表已经就位，后续只需要替换角色与法器素材。'],
  })
}

async function loadFanrenOverview() {
  loading.value = true
  try {
    const responses = await Promise.allSettled([
      api.get('/fanren/overview'),
      api.get('/fanren/inventory'),
      api.get('/points/balance'),
    ])

    const overviewResult = responses[0]
    const inventoryResult = responses[1]
    const balanceResult = responses[2]

    if (overviewResult.status === 'fulfilled' && overviewResult.value?.data?.success !== false) {
      applyOverviewPayload(overviewResult.value.data?.data || {})
    } else {
      resetDemoState()
      demoMode.value = true
    }

    if (inventoryResult.status === 'fulfilled' && inventoryResult.value?.data?.success !== false) {
      applyInventoryPayload(inventoryResult.value.data?.data || {})
    }

    if (balanceResult.status === 'fulfilled') {
      const balance = balanceResult.value?.data?.data || {}
      profile.current_points = Number(balance.current_points ?? profile.current_points)
      profile.total_points = Number(balance.total_points ?? profile.total_points)
      profile.streak_days = Number(balance.streak_days ?? profile.streak_days)
    }
  } catch (_) {
    resetDemoState()
    demoMode.value = true
  } finally {
    loading.value = false
  }
}

function openAssetPreview(asset, fallbackTitle = '') {
  if (!asset) return
  previewAsset.value = asset
  previewTitle.value = fallbackTitle || asset.name || ''
  previewVisible.value = true
}

function closePreview() {
  previewVisible.value = false
  previewAsset.value = null
  previewTitle.value = ''
}

function stageToneClass(stage) {
  return `tone-${stage?.tone || 'jade'}`
}

function assetImageReady(asset) {
  if (!asset?.src) return false
  const key = asset.key || asset.name || asset.title
  return !brokenAssetMap[key]
}

function markAssetBroken(asset) {
  const key = asset?.key || asset?.name || asset?.title
  if (!key) return
  brokenAssetMap[key] = true
}

function runDemoChallenge() {
  const stage = selectedStage.value
  if (!stage) return

  const spend = Math.min(Math.max(Number(investment.value || 0), 10), profile.current_points)
  const damage = projectedDamage.value
  const success = damage >= stage.thresholdPoints * 0.24
  const gainedReward = success ? Math.max(Math.round(stage.thresholdPoints / 18), 20) : Math.max(Math.round(stage.thresholdPoints / 40), 8)
  const battleDrops = success ? stage.drops.slice(0, 2) : stage.drops.slice(0, 1)

  profile.current_points = Math.max(0, profile.current_points - spend)
  profile.today_points += gainedReward
  if (success) {
    profile.victories += 1
  }

  Object.assign(battleState, {
    mode: 'demo',
    title: success ? '一键挑战成功' : '一键挑战未完全击破',
    boss: stage.featuredBoss || stage.name,
    result: success
      ? `灵力灌注后已经击退 ${stage.featuredBoss || stage.name}，掉落战利品已入库。`
      : '这次留下了一点斗法心得，下一次可以继续加码。',
    damage,
    spend,
    reward: gainedReward,
    drops: battleDrops,
    timestamp: new Date().toLocaleString('zh-CN', { hour12: false }),
    notes: [
      `本次投入 ${spend} 灵力，估算伤害 ${damage}。`,
      success ? '胜利全扣投入，积分已按演示规则回收。' : '失败仅按 30% 结算演示扣点。',
    ],
  })

  battleHistory.value = [
    {
      title: `挑战 ${stage.name}`,
      boss: stage.featuredBoss || stage.name,
      result: success ? '成功击破' : '挑战未成',
      damage,
      spend,
      reward: `${gainedReward} 修为`,
      timestamp: battleState.timestamp,
      mode: 'demo',
      drops: battleDrops,
    },
    ...battleHistory.value,
  ].slice(0, 6)

  recentSources.value = [
    {
      kind: '副本',
      title: `${stage.name} 挑战`,
      points: gainedReward,
      note: success ? '成功击破副本，战利品已入库。' : '失败后积累斗法心得。',
      time: battleState.timestamp,
    },
    ...recentSources.value,
  ].slice(0, 8)

  ElMessage.success(success ? '已完成一键挑战演示' : '已记录一次修行消耗')
}

async function saveLoadout() {
  savingLoadout.value = true
  try {
    await api.post('/fanren/loadout', {
      skill_key: loadout.skillKey,
      primary_artifact_key: loadout.primaryArtifactKey,
      secondary_artifact_key: loadout.secondaryArtifactKey,
    })
    ElMessage.success('功法与法器已经切换完成')
    await loadFanrenOverview()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '保存配置失败')
  } finally {
    savingLoadout.value = false
  }
}

async function challengeBoss() {
  const stage = selectedStage.value
  if (!stage) return
  if (!stage.unlocked) {
    ElMessage.warning('这个副本还没解锁，先继续积累积分吧')
    return
  }

  const spend = Math.min(Math.max(Number(investment.value || 0), 10), profile.current_points)
  challengeLoading.value = true
  try {
    const { data } = await api.post('/fanren/challenge', {
      dungeon_key: stage.key,
      mana_investment: spend,
    })
    applyOverviewPayload(data?.data || {})
    ElMessage.success(data?.data?.battle?.result || '挑战已结算')
  } catch (error) {
    if (demoMode.value) {
      runDemoChallenge()
      ElMessage.warning('后端暂未接通，先展示本地演示结算')
    } else {
      ElMessage.error(error?.response?.data?.error || '挑战失败')
    }
  } finally {
    challengeLoading.value = false
  }
}

onMounted(loadFanrenOverview)
</script>

<template>
  <div class="fanren-page page-stack">
    <section v-if="loading" class="fanren-status fanren-status--loading">
      <strong>凡人修仙传正在同步灵力与副本数据</strong>
      <span>页面不会再被整页遮罩盖住，稍慢时会继续保留可见内容。</span>
    </section>

    <section v-else-if="demoMode" class="fanren-status fanren-status--demo">
      <strong>当前展示的是演示兜底数据</strong>
      <span>如果后端一时没回包，页面也会继续显示基础内容，不再只剩一张白板。</span>
    </section>

    <section class="fanren-hero">
      <div class="fanren-hero__copy">
        <div class="fanren-hero__eyebrow">凡人修仙传</div>
        <h2 class="fanren-hero__title">把积分化作灵力，推着韩立一路破境。</h2>
        <p class="fanren-hero__desc">
          1 积分 = 1 灵力。当前积分负责消耗，累计积分负责修为和副本解锁。任务、作业、错题、考试和特定奖励，都会在这里汇成真正的修行进度。
        </p>

        <div class="fanren-stat-grid">
          <article class="fanren-stat-card">
            <span>当前灵力</span>
            <strong>{{ profile.current_points }}</strong>
            <small>挑战时会被消耗</small>
          </article>
          <article class="fanren-stat-card">
            <span>累计修为</span>
            <strong>{{ profile.total_points }}</strong>
            <small>决定破境和副本解锁</small>
          </article>
          <article class="fanren-stat-card">
            <span>当前境界</span>
            <strong>{{ currentRealm }}</strong>
            <small>{{ currentRealmHint }}</small>
          </article>
          <article class="fanren-stat-card">
            <span>今日修行</span>
            <strong>{{ profile.today_points }}</strong>
            <small>来自今天的正向积分</small>
          </article>
        </div>

        <div class="fanren-chip-row">
          <span class="fanren-chip">1 积分 = 1 灵力</span>
          <span class="fanren-chip">考试奖励可直接进灵力池</span>
          <span class="fanren-chip">功法 1 本 + 法器 2 件</span>
        </div>
      </div>

      <div class="fanren-hero__visual">
        <button class="fanren-art-card fanren-art-card--hero" type="button" @click="openAssetPreview(heroAsset, '主角素材')">
          <div class="fanren-art-card__backdrop" :class="`tone-${heroAsset.tone}`" />
          <template v-if="assetImageReady(heroAsset)">
            <img :src="heroAsset.src" :alt="heroAsset.name" class="fanren-art-card__img" @error="markAssetBroken(heroAsset)" />
          </template>
          <template v-else>
            <div class="fanren-art-card__glyph">{{ heroAsset.glyph }}</div>
            <div class="fanren-art-card__fallback">待替换为动画参考或同风格 AI 图</div>
          </template>
        </button>

        <div class="fanren-visual-stack">
          <article class="fanren-visual-note">
            <span>素材注册表</span>
            <strong>{{ demoMode ? '当前仍保留演示兜底' : '当前已接入真实后端数据' }}</strong>
            <small>人物、法器、Boss、功法都通过 registry 对位，后续只换素材即可。</small>
          </article>
          <div class="fanren-register-row">
            <div class="fanren-register-chip">
              <strong>{{ registryCounts.heroes }}</strong>
              <span>主角</span>
            </div>
            <div class="fanren-register-chip">
              <strong>{{ registryCounts.bosses }}</strong>
              <span>Boss</span>
            </div>
            <div class="fanren-register-chip">
              <strong>{{ registryCounts.skills }}</strong>
              <span>功法</span>
            </div>
            <div class="fanren-register-chip">
              <strong>{{ registryCounts.artifacts }}</strong>
              <span>法器</span>
            </div>
            <div class="fanren-register-chip">
              <strong>{{ registryCounts.references }}</strong>
              <span>参考卡面</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="fanren-map">
      <div class="section-heading">
        <div>
          <div class="section-heading__eyebrow">境界与副本地图</div>
          <h3 class="section-heading__title">总积分推动境界，副本负责展示阶段推进</h3>
        </div>
        <div class="section-heading__hint">当前已解锁 {{ unlockedStageCount }} 个副本</div>
      </div>

      <div class="fanren-stage-grid">
        <article
          v-for="stage in stageCards"
          :key="stage.key"
          class="fanren-stage-card"
          :class="[stageToneClass(stage), { 'is-active': selectedStageKey === stage.key, 'is-cleared': stage.unlocked }]"
          @click="selectedStageKey = stage.key"
        >
          <div class="fanren-stage-card__top">
            <div class="fanren-stage-card__glyph">{{ stage.glyph }}</div>
            <div class="fanren-stage-card__meta">
              <div class="fanren-stage-card__title">{{ stage.name }}</div>
              <div class="fanren-stage-card__chapter">{{ stage.chapter }}</div>
            </div>
          </div>

          <div class="fanren-stage-card__bosses">
            <span v-for="boss in stage.bosses" :key="boss" class="fanren-mini-pill">{{ boss }}</span>
          </div>

          <div class="fanren-stage-card__detail">{{ stage.requirement }}</div>

          <div class="fanren-stage-card__progress">
            <div class="fanren-stage-card__progress-head">
              <span>{{ stage.rewardText }}</span>
              <strong>{{ stage.unlocked ? '已解锁' : `${stage.progress}%` }}</strong>
            </div>
            <div class="fanren-stage-card__track">
              <div class="fanren-stage-card__fill" :style="{ width: `${stage.progress}%` }" />
            </div>
          </div>
        </article>
      </div>
    </section>

    <section class="fanren-grid fanren-grid--challenge">
      <article class="fanren-panel fanren-panel--challenge">
        <div class="section-heading">
          <div>
            <div class="section-heading__eyebrow">挑战台</div>
            <h3 class="section-heading__title">一键挑战，先看投入再看结算</h3>
          </div>
          <div class="section-heading__hint">当前模式：{{ demoMode ? '本地演示' : '后端结算' }}</div>
        </div>

        <div class="fanren-stage-focus">
          <div class="fanren-stage-focus__top">
            <div>
              <div class="fanren-stage-focus__name">{{ selectedStage?.name }}</div>
              <div class="fanren-stage-focus__chapter">{{ selectedStage?.chapter }}</div>
            </div>
            <div class="fanren-stage-focus__badge">{{ selectedStageProgressText }}</div>
          </div>

          <div class="fanren-stage-focus__bosses">
            <span v-for="boss in selectedStage?.bosses || []" :key="boss" class="fanren-mini-pill">{{ boss }}</span>
          </div>

          <div class="fanren-stage-focus__grid">
            <div class="fanren-stage-focus__column">
              <label class="fanren-label">投入灵力</label>
              <el-slider v-model="investment" :min="10" :max="currentManaCap" :step="10" show-input />
              <div class="fanren-step-note">胜利全扣，失败仅扣 30%。背包法器与功法会影响战斗结算。</div>
            </div>
            <div class="fanren-stage-focus__column">
              <label class="fanren-label">当前预估伤害</label>
              <div class="fanren-result-number">{{ projectedDamage }}</div>
              <div class="fanren-step-note">当前法宝加成 {{ loadoutPower }}，当前灵力 {{ profile.current_points }}。</div>
            </div>
          </div>

          <button class="fanren-stage-portrait" type="button" @click="openAssetPreview(selectedBossAsset, 'Boss 预览')">
            <div class="fanren-stage-portrait__head">
              <span>当前目标</span>
              <strong>{{ selectedBossAsset?.name || selectedStage?.featuredBoss || '隐藏 Boss' }}</strong>
            </div>
            <div class="fanren-stage-portrait__body" :class="`tone-${selectedBossAsset?.tone || selectedStage?.tone || 'jade'}`">
              <template v-if="assetImageReady(selectedBossAsset)">
                <img :src="selectedBossAsset.src" :alt="selectedBossAsset.name" @error="markAssetBroken(selectedBossAsset)" />
              </template>
              <template v-else>
                <div class="fanren-stage-portrait__glyph">{{ selectedBossAsset?.glyph || selectedStage?.glyph || '界' }}</div>
              </template>
            </div>
            <div class="fanren-stage-portrait__foot">{{ selectedStage?.chapter }}</div>
          </button>

          <div class="fanren-action-row">
            <el-button type="primary" size="large" :loading="challengeLoading" :disabled="profile.current_points < 10 || !selectedStage?.unlocked" @click="challengeBoss">
              一键挑战
            </el-button>
            <el-button plain size="large" @click="investment = Math.min(currentManaCap, 60)">恢复默认灵力</el-button>
          </div>
        </div>
      </article>

      <article class="fanren-panel fanren-panel--battle">
        <div class="section-heading">
          <div>
            <div class="section-heading__eyebrow">战斗结算</div>
            <h3 class="section-heading__title">{{ battleState.title }}</h3>
          </div>
          <div class="section-heading__hint">{{ battleState.timestamp || '等待新的战报' }}</div>
        </div>

        <div class="fanren-battle-card">
          <div class="fanren-battle-card__hero">
            <div class="fanren-battle-card__boss">{{ battleState.boss }}</div>
            <div class="fanren-battle-card__result">{{ battleState.result }}</div>
          </div>

          <div class="fanren-battle-card__stats">
            <div class="fanren-battle-stat">
              <span>本次投入</span>
              <strong>{{ battleState.spend }}</strong>
            </div>
            <div class="fanren-battle-stat">
              <span>造成伤害</span>
              <strong>{{ battleState.damage }}</strong>
            </div>
            <div class="fanren-battle-stat">
              <span>获得修为</span>
              <strong>{{ battleState.reward }}</strong>
            </div>
          </div>

          <div class="fanren-battle-card__drops">
            <span v-for="drop in battleState.drops" :key="drop" class="fanren-drop-pill">{{ drop }}</span>
          </div>

          <div class="fanren-battle-card__notes">
            <div v-for="note in battleState.notes" :key="note">{{ note }}</div>
          </div>
        </div>

        <div class="fanren-history">
          <div class="fanren-history__title">最近战报</div>
          <div v-for="item in battleHistory" :key="`${item.title}-${item.timestamp}`" class="fanren-history__item">
            <div>
              <div class="fanren-history__name">{{ item.title }}</div>
              <div class="fanren-history__meta">{{ item.timestamp }} · {{ item.result }}</div>
            </div>
            <div class="fanren-history__stat">
              <span>{{ item.damage }}</span>
              <small>伤害</small>
            </div>
          </div>
        </div>
      </article>
    </section>

    <section class="fanren-grid fanren-grid--loadout">
      <article class="fanren-panel">
        <div class="section-heading">
          <div>
            <div class="section-heading__eyebrow">功法配置</div>
            <h3 class="section-heading__title">1 本功法，决定当前出手流派</h3>
          </div>
          <div class="section-heading__hint">只显示当前已拥有的功法</div>
        </div>

        <el-select v-model="loadout.skillKey" filterable class="fanren-select" placeholder="选择功法">
          <el-option
            v-for="skill in ownedSkillOptions"
            :key="skill.key"
            :label="`${skill.name}${skill.quantity ? ` x${skill.quantity}` : ''}`"
            :value="skill.key"
          />
        </el-select>

        <button class="fanren-loadout-card" type="button" @click="openAssetPreview(selectedSkillAsset, '功法预览')">
          <div class="fanren-loadout-card__art" :class="`tone-${selectedSkillAsset?.tone || 'jade'}`">
            <template v-if="assetImageReady(selectedSkillAsset)">
              <img :src="selectedSkillAsset.src" :alt="selectedSkillAsset.name" @error="markAssetBroken(selectedSkillAsset)" />
            </template>
            <template v-else>
              <div class="fanren-loadout-card__glyph">{{ selectedSkillAsset?.glyph || '法' }}</div>
            </template>
          </div>
          <div class="fanren-loadout-card__copy">
            <div class="fanren-loadout-card__name">{{ selectedSkillAsset?.name }}</div>
            <div class="fanren-loadout-card__summary">{{ selectedSkillAsset?.summary }}</div>
          </div>
        </button>
      </article>

      <article class="fanren-panel">
        <div class="section-heading">
          <div>
            <div class="section-heading__eyebrow">法器配置 A</div>
            <h3 class="section-heading__title">第一件法器，主打输出或防御</h3>
          </div>
        </div>

        <el-select v-model="loadout.primaryArtifactKey" filterable class="fanren-select" placeholder="选择法器">
          <el-option
            v-for="artifact in ownedArtifactOptions"
            :key="artifact.key"
            :label="`${artifact.name}${artifact.quantity ? ` x${artifact.quantity}` : ''}`"
            :value="artifact.key"
          />
        </el-select>

        <button class="fanren-loadout-card" type="button" @click="openAssetPreview(primaryArtifactAsset, '法器预览')">
          <div class="fanren-loadout-card__art tone-gold">
            <template v-if="assetImageReady(primaryArtifactAsset)">
              <img :src="primaryArtifactAsset.src" :alt="primaryArtifactAsset.name" @error="markAssetBroken(primaryArtifactAsset)" />
            </template>
            <template v-else>
              <div class="fanren-loadout-card__glyph">{{ primaryArtifactAsset?.glyph || '器' }}</div>
            </template>
          </div>
          <div class="fanren-loadout-card__copy">
            <div class="fanren-loadout-card__name">{{ primaryArtifactAsset?.name }}</div>
            <div class="fanren-loadout-card__summary">{{ primaryArtifactAsset?.summary }}</div>
          </div>
        </button>
      </article>

      <article class="fanren-panel">
        <div class="section-heading">
          <div>
            <div class="section-heading__eyebrow">法器配置 B</div>
            <h3 class="section-heading__title">第二件法器，补足控制或机动</h3>
          </div>
        </div>

        <el-select v-model="loadout.secondaryArtifactKey" filterable class="fanren-select" placeholder="选择法器">
          <el-option
            v-for="artifact in ownedArtifactOptions"
            :key="artifact.key"
            :label="`${artifact.name}${artifact.quantity ? ` x${artifact.quantity}` : ''}`"
            :value="artifact.key"
          />
        </el-select>

        <button class="fanren-loadout-card" type="button" @click="openAssetPreview(secondaryArtifactAsset, '法器预览')">
          <div class="fanren-loadout-card__art tone-sky">
            <template v-if="assetImageReady(secondaryArtifactAsset)">
              <img :src="secondaryArtifactAsset.src" :alt="secondaryArtifactAsset.name" @error="markAssetBroken(secondaryArtifactAsset)" />
            </template>
            <template v-else>
              <div class="fanren-loadout-card__glyph">{{ secondaryArtifactAsset?.glyph || '器' }}</div>
            </template>
          </div>
          <div class="fanren-loadout-card__copy">
            <div class="fanren-loadout-card__name">{{ secondaryArtifactAsset?.name }}</div>
            <div class="fanren-loadout-card__summary">{{ secondaryArtifactAsset?.summary }}</div>
          </div>
        </button>

        <div class="fanren-loadout-actions">
          <div class="fanren-inline-meta">
            <span>背包功法 {{ ownedSkillOptions.length }}</span>
            <span>背包法器 {{ ownedArtifactOptions.length }}</span>
          </div>
          <el-button type="primary" plain :loading="savingLoadout" @click="saveLoadout">保存当前配置</el-button>
        </div>
      </article>
    </section>

    <section class="fanren-grid fanren-grid--sources">
      <article class="fanren-panel fanren-panel--sources">
        <div class="section-heading">
          <div>
            <div class="section-heading__eyebrow">修行来源</div>
            <h3 class="section-heading__title">作业、任务、错题、考试、特定奖励都会汇总在这里</h3>
          </div>
          <div class="section-heading__hint">这里显示真实后端数据，失败时才回退到演示数据</div>
        </div>

        <div class="fanren-source-summary">
          <div v-for="item in sourceSummary" :key="item.kind" class="fanren-source-summary__chip">
            <strong>{{ item.points }}</strong>
            <span>{{ item.kind }}</span>
          </div>
        </div>

        <div class="fanren-source-list">
          <article v-for="item in recentSources" :key="`${item.kind}-${item.title}-${item.time}`" class="fanren-source-card">
            <div class="fanren-source-card__top">
              <div>
                <div class="fanren-source-card__kind">{{ item.kind }}</div>
                <div class="fanren-source-card__title">{{ item.title }}</div>
              </div>
              <div class="fanren-source-card__points">+{{ item.points }}</div>
            </div>
            <div class="fanren-source-card__note">{{ item.note }}</div>
            <div class="fanren-source-card__time">{{ item.time }}</div>
          </article>
        </div>
      </article>
    </section>

    <el-dialog v-model="previewVisible" :title="previewTitle" width="520px" @close="closePreview">
      <div v-if="previewAsset" class="fanren-preview">
        <div class="fanren-preview__card" :class="`tone-${previewAsset.tone || 'jade'}`">
          <template v-if="assetImageReady(previewAsset)">
            <img :src="previewAsset.src" :alt="previewAsset.name" @error="markAssetBroken(previewAsset)" />
          </template>
          <template v-else>
            <div class="fanren-preview__glyph">{{ previewAsset.glyph }}</div>
            <div class="fanren-preview__fallback">后续只需要替换 registry 里的素材路径。</div>
          </template>
        </div>
        <div class="fanren-preview__meta">
          <div class="fanren-preview__name">{{ previewAsset.name }}</div>
          <div class="fanren-preview__summary">{{ previewAsset.summary || previewAsset.title }}</div>
          <div class="fanren-preview__summary">素材状态：{{ previewAsset.status || 'placeholder' }}</div>
          <div class="fanren-preview__summary">{{ previewAsset.sourceNote || '当前还没有补充来源说明。' }}</div>
          <div class="fanren-preview__keyword">{{ previewAsset.searchKeyword }}</div>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
.fanren-loadout-actions {
  align-items: center;
  display: flex;
  gap: 14px;
  justify-content: space-between;
  margin-top: 16px;
}

.fanren-inline-meta {
  color: rgba(227, 231, 255, 0.74);
  display: flex;
  font-size: 12px;
  gap: 12px;
}

@media (max-width: 900px) {
  .fanren-loadout-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .fanren-inline-meta {
    justify-content: space-between;
  }
}
</style>
