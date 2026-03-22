<script setup>
import { computed, onMounted, ref, watchEffect } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { SwitchButton, Document, EditPen, Medal, Trophy, List } from '@element-plus/icons-vue'
import api from '../lib/api'
import { useAuthStore } from '../stores/auth'
import { useUiStore } from '../stores/ui'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const ui = useUiStore()
const loading = ref(true)
const students = ref([])
const childSnapshot = ref({ nickname: 'Richard', total_points: null })

const isParent = computed(() => auth.user?.role === 'parent' || auth.user?.role === 'admin')
const fanrenEnabled = computed(() => !isParent.value && String(auth.user?.username || '').trim().toLowerCase() !== 'richard')
const roleLabel = computed(() => (isParent.value ? '家长端' : '学生端'))
const sectionLabel = computed(() => {
  if (isParent.value) return roleLabel.value
  if ((route.path === '/fanren' || route.path === '/achievements') && fanrenEnabled.value) return '凡人修仙传'
  if (route.path === '/rewards') return '特定奖励'
  if (route.path === '/wrong-questions') return '错题本'
  if (route.path === '/homework') return '作业管理'
  if (route.path === '/tasks') return '今日任务'
  return roleLabel.value
})
const appTitle = computed(() => `小熊学习成长计划 - ${sectionLabel.value}`)

const sidebarMenus = computed(() => {
  if (isParent.value) {
    return [
      { index: '/homework', icon: Document, label: '作业管理' },
      { index: '/tasks', icon: List, label: '每日任务复核' },
      { index: '/rewards', icon: Trophy, label: '特定奖励' },
    ]
  }

    return [
      { index: '/tasks', icon: List, label: '今日任务' },
      { index: '/homework', icon: Document, label: '作业管理' },
      { index: '/rewards', icon: Trophy, label: '特定奖励' },
      ...(fanrenEnabled.value ? [{ index: '/fanren', icon: Medal, label: '凡人修仙传' }] : []),
      { index: '/wrong-questions', icon: EditPen, label: '错题本' },
    ]
})

const subtitle = computed(() => {
  if (isParent.value) {
    return '家长后台：先看作业管理，再处理每日任务复核和特定奖励。'
  }
  if ((route.path === '/fanren' || route.path === '/achievements') && fanrenEnabled.value) {
    return '凡人修仙传：把积分化作灵力，推进副本、突破境界和战利品收集。'
  }
  return fanrenEnabled.value
    ? '小熊训练营：先提交今天的任务，再查看特定奖励和成长副本。'
    : '小熊训练营：先提交今天的任务，再查看作业、错题和特定奖励。'
})

const totalPointsLabel = computed(() => {
  if (!isParent.value) {
    return auth.user?.total_points ?? 0
  }
  return childSnapshot.value.total_points ?? '--'
})

const totalPointsTitle = computed(() => (
  isParent.value ? `${childSnapshot.value.nickname || 'Richard'}总积分` : '我的总积分'
))

const totalPointsHint = computed(() => {
  if (!isParent.value) {
    return fanrenEnabled.value ? '累计积分会持续推进成就副本。' : '累计积分会持续沉淀在学习成长记录里。'
  }
  return childSnapshot.value.total_points == null
    ? '等待后端返回学生积分摘要'
    : '用于快速判断今天是否有新的正向反馈。'
})

const loadParentSnapshot = async () => {
  try {
    const { data } = await api.get('/auth/students')
    students.value = data.data.students || []
    const firstStudent = students.value[0]
    if (firstStudent) {
      childSnapshot.value.nickname = firstStudent.nickname || firstStudent.username || '小熊'
      childSnapshot.value.total_points = firstStudent.total_points ?? firstStudent.current_points ?? childSnapshot.value.total_points
      try {
        const response = await api.get('/homework-ai/management', { params: { user_id: firstStudent.id } })
        const payload = response?.data?.data || {}
        const fromSummary = payload.summary?.student_total_points
        const fromStudent = payload.student?.total_points
        const fromOverview = payload.overview?.student_total_points
        childSnapshot.value.total_points = fromSummary ?? fromStudent ?? fromOverview ?? firstStudent.total_points ?? firstStudent.current_points ?? childSnapshot.value.total_points
      } catch (_) {
        const cachedStudent = JSON.parse(localStorage.getItem('xiaoxiong_user') || 'null')
        if (cachedStudent?.username === 'xiaoxiong') {
          childSnapshot.value.nickname = cachedStudent.nickname || childSnapshot.value.nickname
          childSnapshot.value.total_points = childSnapshot.value.total_points ?? cachedStudent.total_points ?? cachedStudent.current_points ?? childSnapshot.value.total_points
        }
      }
    }
  } catch (_) {
    // Parent summary is best-effort. The page can still render without it.
  }
}

onMounted(async () => {
  try {
    await auth.fetchMe()
    if (isParent.value) {
      await loadParentSnapshot()
    }
  } finally {
    loading.value = false
  }
})

watchEffect(() => {
  if (typeof document !== 'undefined') {
    document.title = appTitle.value
  }
})

const logout = () => {
  auth.logout()
  router.push('/login')
}
</script>

<template>
  <el-container class="dashboard-shell" v-loading="loading">
    <el-aside width="244px" class="sidebar">
      <div class="brand-panel">
        <div class="brand-mark">{{ isParent ? '家长端' : '学生端' }}</div>
        <div class="brand">小熊学习成长计划</div>
        <div class="brand-copy">{{ subtitle }}</div>
      </div>
      <el-menu :default-active="route.path" router class="sidebar-menu">
        <el-menu-item v-for="item in sidebarMenus" :key="item.index" :index="item.index">
          <el-icon><component :is="item.icon" /></el-icon>{{ item.label }}
        </el-menu-item>
      </el-menu>
    </el-aside>

    <el-container>
      <el-header class="topbar">
        <div class="topbar-copy">
          <div class="welcome">{{ isParent ? '老罗，今天先看作业链路。' : `欢迎回来，${auth.user?.nickname || auth.user?.username || '小熊'}` }}</div>
          <div class="sub">{{ subtitle }}</div>
        </div>

        <div class="topbar-actions">
          <div class="points-pill">
            <div class="points-pill__label">{{ totalPointsTitle }}</div>
            <div class="points-pill__value">{{ totalPointsLabel }}</div>
            <div class="points-pill__hint">{{ totalPointsHint }}</div>
          </div>
          <el-button plain class="logout-button" @click="logout">
            <el-icon><SwitchButton /></el-icon>退出
          </el-button>
        </div>
      </el-header>

      <el-main class="main-content">
        <router-view />
      </el-main>
    </el-container>
  </el-container>

  <el-dialog v-model="ui.achievementDialogVisible" title="新战利品入库" width="520px">
    <el-space direction="vertical" fill>
      <el-card v-for="item in ui.newAchievements" :key="item.id" shadow="never">
        <div class="achievement-name">{{ item.icon }} {{ item.name }}</div>
        <div class="achievement-desc">{{ item.description }}</div>
        <div class="achievement-meta">奖励 {{ item.reward_points }} 积分</div>
      </el-card>
    </el-space>
    <template #footer>
      <el-button type="primary" @click="ui.closeAchievements">继续前进</el-button>
    </template>
  </el-dialog>
</template>
