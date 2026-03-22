<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../lib/api'
import { useUiStore } from '../stores/ui'
import { useAuthStore } from '../stores/auth'

const ui = useUiStore()
const auth = useAuthStore()
const loading = ref(false)
const reviewLoading = ref(null)
const questions = ref([])
const reviewToday = ref([])
const students = ref([])
const filters = reactive({ subject: '', mastery: '', difficulty: '', user_id: null })

const isParent = computed(() => auth.user?.role === 'parent' || auth.user?.role === 'admin')

const loadStudents = async () => {
  if (!isParent.value) return
  try {
    const { data } = await api.get('/auth/students')
    students.value = data.data.students || []
    if (!filters.user_id && students.value.length) {
      filters.user_id = students.value[0].id
    }
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载学生列表失败')
  }
}

const buildParams = () => {
  const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value))
  return params
}

const loadData = async () => {
  loading.value = true
  try {
    const params = buildParams()
    const [{ data: listData }, { data: reviewData }] = await Promise.all([
      api.get('/wrong-questions', { params }),
      api.get('/wrong-questions/review/today', { params: isParent.value ? { user_id: filters.user_id } : {} }),
    ])
    questions.value = listData.data.questions || []
    reviewToday.value = reviewData.data.questions || []
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载错题失败')
  } finally {
    loading.value = false
  }
}

const reviewQuestion = async (question, correct) => {
  reviewLoading.value = `${question.id}-${correct}`
  try {
    const { data } = await api.post(`/wrong-questions/${question.id}/review`, { correct })
    ui.showAchievements(data.data.new_achievements || [])
    ElMessage.success(correct ? `复习成功 +${data.data.points_earned}积分` : '已记录本次复习')
    await loadData()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '复习失败')
  } finally {
    reviewLoading.value = null
  }
}

const masterQuestion = async (question) => {
  reviewLoading.value = `master-${question.id}`
  try {
    const { data } = await api.post(`/wrong-questions/${question.id}/master`)
    ElMessage.success(data.data.message || '已标记掌握')
    await loadData()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '操作失败')
  } finally {
    reviewLoading.value = null
  }
}

const deleteQuestion = async (question) => {
  reviewLoading.value = `delete-${question.id}`
  try {
    const { data } = await api.delete(`/wrong-questions/${question.id}`)
    ElMessage.success(data.data.message || '删除成功')
    await loadData()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '删除失败')
  } finally {
    reviewLoading.value = null
  }
}

onMounted(async () => {
  await loadStudents()
  await loadData()
})
</script>

<template>
  <div class="page-stack" v-loading="loading">
    <el-alert v-if="isParent" title="当前为家长视图：可切换学生查看错题与今日复习情况。" type="info" show-icon :closable="false" />

    <el-card>
      <template #header>筛选</template>
      <el-form inline>
        <el-form-item v-if="isParent" label="学生">
          <el-select v-model="filters.user_id" clearable placeholder="选择学生" style="width: 160px">
            <el-option v-for="student in students" :key="student.id" :label="student.nickname || student.username" :value="student.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="科目">
          <el-select v-model="filters.subject" clearable style="width: 120px">
            <el-option label="数学" value="math" />
            <el-option label="语文" value="chinese" />
            <el-option label="英语" value="english" />
          </el-select>
        </el-form-item>
        <el-form-item label="掌握度">
          <el-select v-model="filters.mastery" clearable style="width: 120px">
            <el-option label="新错题" value="new" />
            <el-option label="学习中" value="learning" />
            <el-option label="已掌握" value="mastered" />
          </el-select>
        </el-form-item>
        <el-form-item label="难度">
          <el-select v-model="filters.difficulty" clearable style="width: 120px">
            <el-option label="简单" value="easy" />
            <el-option label="中等" value="medium" />
            <el-option label="困难" value="hard" />
          </el-select>
        </el-form-item>
        <el-form-item><el-button @click="loadData">筛选</el-button></el-form-item>
      </el-form>
    </el-card>

    <el-card>
      <template #header>今日待复习</template>
      <el-empty v-if="!reviewToday.length" description="今天没有待复习错题" />
      <el-table v-else :data="reviewToday" style="width: 100%">
        <el-table-column prop="question_text" label="题目" min-width="220" />
        <el-table-column prop="subject" label="科目" width="100" />
        <el-table-column prop="mastery" label="掌握度" width="100" />
        <el-table-column v-if="!isParent" label="操作" width="240">
          <template #default="scope">
            <el-button size="small" type="success" :loading="reviewLoading===`${scope.row.id}-true`" @click="reviewQuestion(scope.row, true)">答对</el-button>
            <el-button size="small" :loading="reviewLoading===`${scope.row.id}-false`" @click="reviewQuestion(scope.row, false)">答错</el-button>
            <el-button size="small" type="warning" :loading="reviewLoading===`master-${scope.row.id}`" @click="masterQuestion(scope.row)">掌握</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card>
      <template #header>错题列表</template>
      <el-empty v-if="!questions.length" description="还没有错题记录" />
      <el-table v-else :data="questions" style="width: 100%">
        <el-table-column prop="question_text" label="题目" min-width="220" />
        <el-table-column prop="subject" label="科目" width="100" />
        <el-table-column prop="wrong_answer" label="错答" width="100" />
        <el-table-column prop="answer" label="正答" width="100" />
        <el-table-column prop="review_count" label="复习次数" width="100" />
        <el-table-column prop="mastery" label="掌握度" width="100" />
        <el-table-column v-if="!isParent" label="操作" width="180">
          <template #default="scope">
            <el-button size="small" type="warning" :disabled="scope.row.mastery === 'mastered'" :loading="reviewLoading===`master-${scope.row.id}`" @click="masterQuestion(scope.row)">标记掌握</el-button>
            <el-button size="small" type="danger" :loading="reviewLoading===`delete-${scope.row.id}`" @click="deleteQuestion(scope.row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>
