<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../lib/api'
import { useUiStore } from '../stores/ui'

const ui = useUiStore()
const loading = ref(false)
const task = ref(null)
const triggered = ref(null)

const fetchRandomTask = async () => {
  loading.value = true
  try {
    const { data } = await api.get('/mystery-box/random')
    triggered.value = data.data.triggered
    task.value = data.data.task || null
    if (!data.data.triggered) {
      ElMessage.info(data.data.message || '今天已经抽过一次隐藏任务了')
    }
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '抽取隐藏任务失败')
  } finally {
    loading.value = false
  }
}

const completeTask = async () => {
  if (!task.value) return
  loading.value = true
  try {
    const { data } = await api.post(`/mystery-box/random/${task.value.id}/complete`)
    ui.showAchievements(data.data.new_achievements || [])
    ElMessage.success(data.data.message || '隐藏任务完成')
    task.value = null
    triggered.value = false
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '完成隐藏任务失败')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="page-stack">
    <div class="management-hero student-hero">
      <div>
        <div class="management-hero__eyebrow">隐藏支线</div>
        <h2 class="management-hero__title">今天要不要碰碰运气，抽一张隐藏任务卡？</h2>
        <p class="management-hero__copy">支线任务是额外加分项，适合状态好的时候顺手推进。</p>
      </div>
    </div>

    <el-card class="review-panel">
      <template #header>抽取隐藏任务</template>
      <el-button type="warning" :loading="loading" @click="fetchRandomTask">抽取今日隐藏任务</el-button>
    </el-card>

    <el-card v-if="task" class="task-card" shadow="never">
      <div class="task-card__head">
        <div>
          <div class="task-card__title">{{ task.title }}</div>
          <div class="task-card__meta">{{ task.description }}</div>
        </div>
        <el-tag type="warning">+{{ task.points }} 积分</el-tag>
      </div>
      <div class="task-card__chips">
        <el-tag size="small" type="info">有效期 {{ task.expires_at }}</el-tag>
      </div>
      <el-button type="primary" class="full-width" :loading="loading" @click="completeTask">完成隐藏任务</el-button>
    </el-card>

    <el-empty v-else-if="triggered === false" description="今天没有新的隐藏任务可以触发了" />
  </div>
</template>
