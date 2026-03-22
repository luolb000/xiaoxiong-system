<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../lib/api'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const isParent = computed(() => auth.user?.role === 'parent' || auth.user?.role === 'admin')
const students = ref([])
const loading = ref(false)
const submissions = ref([])
const filters = reactive({ user_id: null, date: new Date().toISOString().split('T')[0] })
const reviewState = reactive({})
const savingId = ref(null)
const gradingId = ref(null)

const scoreTagType = (score) => {
  if (score == null) return 'info'
  if (score >= 100) return 'success'
  if (score >= 90) return 'success'
  if (score >= 80) return 'warning'
  return 'danger'
}

const statusLabel = (value) => ({ pending: '待处理', reviewed: '已复核', graded: '已评分', completed: '已完成' }[value] || value || '-')

const loadStudents = async () => {
  if (!isParent.value) return
  const { data } = await api.get('/auth/students')
  students.value = data.data.students || []
  if (!filters.user_id && students.value.length) {
    filters.user_id = students.value[0].id
  }
}

const loadSubmissions = async () => {
  loading.value = true
  try {
    const params = { date: filters.date }
    if (isParent.value && filters.user_id) params.user_id = filters.user_id
    const { data } = await api.get('/homework-ai/submissions', { params })
    submissions.value = data.data.submissions || []
    for (const item of submissions.value) {
      reviewState[item.id] = {
        score: item.score,
        feedback: item.feedback || '',
        grading_status: item.grading_status || 'pending',
      }
    }
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载提交记录失败')
  } finally {
    loading.value = false
  }
}

const runAiGrade = async (item) => {
  gradingId.value = item.id
  try {
    const { data } = await api.post(`/homework-ai/submissions/${item.id}/grade`, {})
    const rewardText = data.data?.reward_granted_points ? `，奖励 +${data.data.reward_granted_points} 积分` : ''
    const wrongText = Array.isArray(data.data?.generated_wrong_question_ids) ? `，已生成 ${data.data.generated_wrong_question_ids.length} 条错题草稿` : ''
    ElMessage.success((data.data.message || 'AI 批改完成') + wrongText + rewardText)
    await loadSubmissions()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'AI 批改失败')
  } finally {
    gradingId.value = null
  }
}

const saveReview = async (item) => {
  savingId.value = item.id
  try {
    const payload = reviewState[item.id] || {}
    const { data } = await api.post(`/homework-ai/submissions/${item.id}/review`, payload)
    ElMessage.success(data.data.message || '更新成功')
    await loadSubmissions()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '更新失败')
  } finally {
    savingId.value = null
  }
}

onMounted(async () => {
  await loadStudents()
  await loadSubmissions()
})
</script>

<template>
  <div class="page-stack" v-loading="loading">
    <el-card>
      <template #header>作业提交记录 / 批改结果</template>
      <el-form inline>
        <el-form-item v-if="isParent" label="学生">
          <el-select v-model="filters.user_id" placeholder="选择学生" style="width: 160px">
            <el-option v-for="student in students" :key="student.id" :label="student.nickname || student.username" :value="student.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="日期">
          <el-date-picker v-model="filters.date" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" />
        </el-form-item>
        <el-form-item><el-button @click="loadSubmissions">刷新</el-button></el-form-item>
      </el-form>
      <el-empty v-if="!submissions.length" description="当天还没有作业提交记录" />
      <div v-for="item in submissions" :key="item.id" class="assignment-plan-card">
        <el-card shadow="never">
          <div class="achievement-name">{{ item.subject }} · {{ item.plan_title || '未关联作业项' }}</div>
          <div class="achievement-desc">{{ item.plan_content || '暂无作业内容' }}</div>
          <div class="achievement-meta">提交时间：{{ item.created_at }}</div>
          <div class="achievement-meta">完成状态：{{ statusLabel(item.completion_status) }} ｜ 批改状态：{{ statusLabel(item.grading_status) }}</div>
          <div class="achievement-meta">图片数：{{ item.image_urls?.length || 0 }}</div>
          <div class="achievement-meta" style="margin-top: 8px; display: flex; gap: 8px; flex-wrap: wrap;">
            <el-tag :type="scoreTagType(item.score)">分数：{{ item.score ?? '待评分' }}</el-tag>
            <el-tag type="warning">错题：{{ item.parsed_result?.grading_result?.wrong_questions?.length || 0 }} 条</el-tag>
            <el-tag v-if="item.parsed_result?.reward_granted_points" type="success">奖励 +{{ item.parsed_result.reward_granted_points }} 积分</el-tag>
          </div>
          <div class="achievement-meta" style="margin-top: 8px;">当前反馈：{{ item.feedback || '暂无反馈' }}</div>

          <el-card v-if="item.parsed_result?.grading_result" shadow="never" style="margin-top: 12px; background: var(--el-fill-color-light);">
            <template #header>批改摘要</template>
            <div class="achievement-meta">总题数：{{ item.parsed_result.grading_result.grading?.total_questions ?? '-' }}</div>
            <div class="achievement-meta">答对：{{ item.parsed_result.grading_result.grading?.correct_count ?? '-' }} ｜ 答错：{{ item.parsed_result.grading_result.grading?.wrong_count ?? '-' }}</div>
            <div class="achievement-meta">AI 评语：{{ item.parsed_result.grading_result.feedback || '暂无' }}</div>
            <div v-if="item.parsed_result.reward_snapshot" class="achievement-meta">奖励建议：{{ item.parsed_result.reward_snapshot.reason }}（{{ item.parsed_result.reward_snapshot.points }} 积分）</div>

            <div v-if="item.parsed_result.grading_result.wrong_questions?.length" style="margin-top: 12px;">
              <div class="achievement-name" style="font-size: 14px; margin-bottom: 8px;">错题草稿</div>
              <el-card v-for="(wrong, idx) in item.parsed_result.grading_result.wrong_questions" :key="idx" shadow="never" style="margin-bottom: 8px;">
                <div class="achievement-meta">题目：{{ wrong.question_text }}</div>
                <div class="achievement-meta">学生答案：{{ wrong.student_answer || '-' }}</div>
                <div class="achievement-meta">正确答案：{{ wrong.correct_answer || '-' }}</div>
                <div class="achievement-meta">原因：{{ wrong.analysis || '-' }}</div>
                <div class="achievement-meta">知识点：{{ wrong.knowledge_point || '-' }}</div>
              </el-card>
            </div>
          </el-card>

          <el-collapse style="margin-top: 12px;">
            <el-collapse-item title="查看识别/判定 JSON">
              <pre class="json-preview">{{ JSON.stringify(item.parsed_result, null, 2) }}</pre>
            </el-collapse-item>
            <el-collapse-item v-if="item.parsed_result?.grading_result" title="查看结构化批改结果">
              <pre class="json-preview">{{ JSON.stringify(item.parsed_result.grading_result, null, 2) }}</pre>
            </el-collapse-item>
          </el-collapse>

          <template v-if="isParent">
            <el-space style="margin-top: 12px;">
              <el-button type="success" :loading="gradingId===item.id" @click="runAiGrade(item)">运行 AI 批改</el-button>
            </el-space>
            <el-form label-position="top" style="margin-top: 12px;">
              <el-form-item label="批改状态">
                <el-select v-model="reviewState[item.id].grading_status" style="width: 180px">
                  <el-option label="待处理" value="pending" />
                  <el-option label="已复核" value="reviewed" />
                  <el-option label="已评分" value="graded" />
                </el-select>
              </el-form-item>
              <el-form-item label="分数">
                <el-input-number v-model="reviewState[item.id].score" :min="0" :max="100" />
              </el-form-item>
              <el-form-item label="反馈">
                <el-input v-model="reviewState[item.id].feedback" type="textarea" :rows="2" placeholder="填写家长反馈" />
              </el-form-item>
              <el-button type="primary" :loading="savingId===item.id" @click="saveReview(item)">保存批改结果</el-button>
            </el-form>
          </template>
          <template v-else>
            <div class="achievement-meta" style="margin-top: 12px;">老师/家长反馈：{{ item.feedback || '暂未反馈' }}</div>
            <div class="achievement-meta">分数：{{ item.score ?? '待评分' }}</div>
          </template>
        </el-card>
      </div>
    </el-card>
  </div>
</template>
