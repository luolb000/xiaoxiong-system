<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import api from '../lib/api'
import { useAuthStore } from '../stores/auth'
import { useAssignmentAiStore } from '../stores/assignmentAi'

const route = useRoute()
const auth = useAuthStore()
const assignmentAi = useAssignmentAiStore()
const isParent = computed(() => auth.user?.role === 'parent' || auth.user?.role === 'admin')
const students = ref([])
const loading = ref(false)
const plans = ref([])
const filters = reactive({ user_id: null })
const submitState = reactive({})

const loadStudents = async () => {
  if (!isParent.value) return
  const { data } = await api.get('/auth/students')
  students.value = data.data.students || []
  filters.user_id = Number(route.query.user_id) || filters.user_id || students.value[0]?.id || null
}

const loadPlans = async () => {
  loading.value = true
  try {
    const params = isParent.value ? { user_id: filters.user_id } : {}
    const { data } = await api.get('/homework-ai/plans', { params })
    plans.value = data.data.plans || []
    assignmentAi.setPlans(plans.value)
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载作业计划失败')
  } finally {
    loading.value = false
  }
}

const submitImages = async (plan) => {
  loading.value = true
  try {
    const image_urls = String(submitState[plan.id] || '').split('\n').map(v => v.trim()).filter(Boolean)
    const { data } = await api.post(`/homework-ai/${plan.id}/submit-images`, { image_urls })
    ElMessage.success(data.data.message || '提交成功')
    submitState[plan.id] = ''
    await loadPlans()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '提交失败')
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await loadStudents()
  await loadPlans()
})
</script>

<template>
  <div class="page-stack" v-loading="loading">
    <el-card>
      <template #header>今日作业图片提交</template>
      <el-alert title="请按每一项作业分别提交图片，系统会先做‘是否已完成’的初步判断。" type="info" show-icon :closable="false" style="margin-bottom: 16px;" />
      <el-form inline v-if="isParent">
        <el-form-item label="学生">
          <el-select v-model="filters.user_id" placeholder="选择学生" style="width: 160px">
            <el-option v-for="student in students" :key="student.id" :label="student.nickname || student.username" :value="student.id" />
          </el-select>
        </el-form-item>
        <el-form-item><el-button @click="loadPlans">刷新</el-button></el-form-item>
      </el-form>
      <el-empty v-if="!plans.length" description="今天还没有确认的作业计划" />
      <div v-for="plan in plans" :key="plan.id" class="assignment-plan-card">
        <el-card shadow="never">
          <div class="achievement-name">{{ plan.subject }} · {{ plan.title }}</div>
          <div class="achievement-desc">{{ plan.content }}</div>
          <div class="achievement-meta">当前状态：{{ plan.status }}</div>
          <el-input v-model="submitState[plan.id]" type="textarea" :rows="3" placeholder="填写作业图片 URL / 路径，每行一个" style="margin-top: 12px;" />
          <el-button type="primary" style="margin-top: 12px;" @click="submitImages(plan)">提交作业图片</el-button>
        </el-card>
      </div>
    </el-card>
  </div>
</template>
