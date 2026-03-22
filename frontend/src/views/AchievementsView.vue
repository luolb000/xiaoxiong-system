<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../lib/api'

const loading = ref(false)
const achievements = ref([])
const balance = ref({ current_points: 0, total_points: 0, streak_days: 0, level: 1 })

const chapterBoss = {
  name: '雾山作业龙',
  hp: 2000,
  art: '🐉',
  arena: '本学期第一副本',
}

const totalDamage = computed(() => balance.value.total_points || 0)
const bossProgress = computed(() => Math.min(Math.round((totalDamage.value / chapterBoss.hp) * 100), 100))
const unlockedCount = computed(() => achievements.value.filter((item) => item.unlocked).length)

const dungeonStages = computed(() => (
  achievements.value.map((item) => {
    const target = Number(item.condition_value || 0)
    const current = item.condition_type === 'points_total'
      ? totalDamage.value
      : item.condition_type === 'streak_days'
        ? (balance.value.streak_days || 0)
        : 0
    const progress = target > 0 ? Math.min(Math.round((current / target) * 100), 100) : (item.unlocked ? 100 : 0)

    return {
      ...item,
      target,
      current,
      progress,
      bossName: item.is_secret && !item.unlocked ? '？？？影龙' : item.name,
      lore: item.is_secret && !item.unlocked ? '还没侦察到这只 Boss 的真实形态。' : item.description,
    }
  })
))

const loadAchievements = async () => {
  loading.value = true
  try {
    const [{ data: achievementData }, { data: balanceData }] = await Promise.all([
      api.get('/achievements'),
      api.get('/points/balance'),
    ])
    achievements.value = achievementData.data.achievements || []
    balance.value = balanceData.data || balance.value
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载成就副本失败')
  } finally {
    loading.value = false
  }
}

onMounted(loadAchievements)
</script>

<template>
  <div class="page-stack" v-loading="loading">
    <section class="boss-board">
      <div class="boss-board__copy">
        <div class="boss-board__eyebrow">{{ chapterBoss.arena }}</div>
        <h2 class="boss-board__title">小熊斗恶龙</h2>
        <p class="boss-board__desc">积分会直接变成伤害。每推进一次日常任务、奖励和作业复核，就会往 Boss 身上打掉一截血。</p>

        <div class="boss-stats">
          <div class="boss-stat">
            <span>累计伤害</span>
            <strong>{{ totalDamage }}</strong>
          </div>
          <div class="boss-stat">
            <span>已解锁战利品</span>
            <strong>{{ unlockedCount }}</strong>
          </div>
          <div class="boss-stat">
            <span>连击天数</span>
            <strong>{{ balance.streak_days || 0 }}</strong>
          </div>
        </div>

        <div class="boss-health">
          <div class="boss-health__label">
            <span>{{ chapterBoss.name }} HP</span>
            <strong>{{ Math.max(chapterBoss.hp - totalDamage, 0) }} / {{ chapterBoss.hp }}</strong>
          </div>
          <div class="boss-health__track">
            <div class="boss-health__fill" :style="{ width: `${bossProgress}%` }" />
          </div>
        </div>
      </div>

      <div class="boss-board__monster">
        <div class="boss-board__monster-art">{{ chapterBoss.art }}</div>
        <div class="boss-board__monster-caption">本学期目标：用稳定积分把作业龙打到见底。</div>
      </div>
    </section>

    <section class="dungeon-grid">
      <el-card
        v-for="stage in dungeonStages"
        :key="stage.id"
        class="dungeon-card"
        :class="{ 'is-cleared': stage.unlocked, 'is-secret': stage.is_secret && !stage.unlocked }"
        shadow="never"
      >
        <div class="dungeon-card__top">
          <div class="dungeon-card__icon">{{ stage.unlocked ? stage.icon : '🛡️' }}</div>
          <div>
            <div class="dungeon-card__title">{{ stage.bossName }}</div>
            <div class="dungeon-card__meta">
              奖励 {{ stage.reward_points }} 积分
              <span v-if="stage.target"> · 目标 {{ stage.target }}</span>
            </div>
          </div>
        </div>

        <div class="dungeon-card__lore">{{ stage.lore }}</div>

        <div class="dungeon-card__progress">
          <div class="dungeon-card__progress-label">
            <span>{{ stage.condition_type === 'points_total' ? '伤害进度' : '挑战进度' }}</span>
            <strong>{{ stage.progress }}%</strong>
          </div>
          <div class="dungeon-card__progress-track">
            <div class="dungeon-card__progress-fill" :style="{ width: `${stage.progress}%` }" />
          </div>
        </div>

        <div class="dungeon-card__footer">
          <span>{{ stage.unlocked ? '已击败，战利品入库。' : `当前进度 ${stage.current} / ${stage.target || '?'}` }}</span>
          <el-tag :type="stage.unlocked ? 'success' : 'warning'">{{ stage.unlocked ? '已通关' : '挑战中' }}</el-tag>
        </div>
      </el-card>
    </section>
  </div>
</template>
