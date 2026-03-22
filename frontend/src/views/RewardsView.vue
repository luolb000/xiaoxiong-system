<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../lib/api'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const today = new Date().toISOString().split('T')[0]

const loading = ref(false)
const saving = ref(false)
const deletingId = ref(null)
const students = ref([])
const rewards = ref([])
const balance = ref({ current_points: 0, total_points: 0, streak_days: 0 })
const summary = ref({ count: 0, total_points: 0, exam_points: 0, other_points: 0 })
const editingRewardId = ref(null)

const filters = reactive({
  user_id: null,
  category: '',
  start_date: '',
  end_date: '',
})

const rewardForm = reactive({
  student_id: null,
  reward_category: 'exam',
  title: '',
  description: '',
  points: 20,
  reward_date: today,
  exam_subject: 'general',
  exam_score: null,
  exam_type: 'quiz',
})

const isParent = computed(() => auth.user?.role === 'parent' || auth.user?.role === 'admin')
const selectedStudentName = computed(() => (
  students.value.find((student) => student.id === filters.user_id)?.nickname || '小熊'
))
const formTitle = computed(() => (editingRewardId.value ? '编辑特定奖励' : '发放特定奖励'))
const actionButtonText = computed(() => (editingRewardId.value ? '保存修改' : '发放这次特定奖励'))
const categoryOptions = [
  { label: '考试奖励', value: 'exam' },
  { label: '其他奖励', value: 'other' },
]
const examSubjectOptions = [
  { label: '语文', value: 'chinese' },
  { label: '数学', value: 'math' },
  { label: '英语', value: 'english' },
  { label: '综合', value: 'general' },
]
const examTypeOptions = [
  { label: '小测', value: 'quiz' },
  { label: '单元测', value: 'unit' },
  { label: '月考', value: 'monthly' },
  { label: '期中/期末', value: 'major' },
]
const examSubjectLabelMap = Object.fromEntries(examSubjectOptions.map((item) => [item.value, item.label]))
const examTypeLabelMap = Object.fromEntries(examTypeOptions.map((item) => [item.value, item.label]))

const formatExamMeta = (reward) => {
  if (reward?.reward_category !== 'exam') return ''

  const parts = []
  if (reward.exam_subject) {
    parts.push(examSubjectLabelMap[reward.exam_subject] || reward.exam_subject)
  }
  if (reward.exam_type) {
    parts.push(examTypeLabelMap[reward.exam_type] || reward.exam_type)
  }
  if (reward.exam_score != null && reward.exam_score !== '') {
    parts.push(`${reward.exam_score} 分`)
  }
  return parts.join(' · ')
}

const resetRewardForm = (reward = null) => {
  const defaultStudentId = reward?.student_id ?? students.value[0]?.id ?? null
  rewardForm.student_id = defaultStudentId
  rewardForm.reward_category = reward?.reward_category || 'exam'
  rewardForm.title = reward?.title || ''
  rewardForm.description = reward?.description || ''
  rewardForm.points = reward?.points ?? (rewardForm.reward_category === 'exam' ? 20 : 10)
  rewardForm.reward_date = reward?.reward_date || today
  rewardForm.exam_subject = reward?.exam_subject || 'general'
  rewardForm.exam_score = reward?.exam_score ?? null
  rewardForm.exam_type = reward?.exam_type || 'quiz'
}

const loadStudents = async () => {
  if (!isParent.value) return
  const { data } = await api.get('/auth/students')
  students.value = data.data.students || []
  const firstStudent = students.value[0]
  if (firstStudent) {
    if (!filters.user_id) {
      filters.user_id = firstStudent.id
    }
    if (!rewardForm.student_id) {
      rewardForm.student_id = firstStudent.id
    }
  }
}

const loadData = async () => {
  loading.value = true
  try {
    const params = {}
    if (isParent.value && filters.user_id) {
      params.user_id = filters.user_id
    }
    if (filters.category) {
      params.category = filters.category
    }
    if (filters.start_date) {
      params.start_date = filters.start_date
    }
    if (filters.end_date) {
      params.end_date = filters.end_date
    }

    const requests = [api.get('/rewards/custom', { params })]
    if (!isParent.value) {
      requests.push(api.get('/points/balance'))
    }

    const [rewardResponse, balanceResponse] = await Promise.all(requests)
    rewards.value = rewardResponse.data.data.rewards || []
    summary.value = rewardResponse.data.data.summary || summary.value
    if (!isParent.value && balanceResponse) {
      balance.value = balanceResponse.data.data || balance.value
    }
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载特定奖励失败')
  } finally {
    loading.value = false
  }
}

const saveReward = async () => {
  saving.value = true
  try {
    const payload = {
      student_id: rewardForm.student_id,
      reward_category: rewardForm.reward_category,
      title: rewardForm.title.trim(),
      description: rewardForm.description.trim(),
      points: rewardForm.points,
      reward_date: rewardForm.reward_date,
      exam_subject: rewardForm.reward_category === 'exam' ? rewardForm.exam_subject : null,
      exam_score: rewardForm.reward_category === 'exam' ? rewardForm.exam_score : null,
      exam_type: rewardForm.reward_category === 'exam' ? rewardForm.exam_type : null,
    }

    const { data } = editingRewardId.value
      ? await api.patch(`/rewards/custom/${editingRewardId.value}`, payload)
      : await api.post('/rewards/custom', payload)

    ElMessage.success(data.data.message || '特定奖励已保存')
    editingRewardId.value = null
    resetRewardForm()
    await loadData()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '保存特定奖励失败')
  } finally {
    saving.value = false
  }
}

const startEditReward = (reward) => {
  editingRewardId.value = reward.id
  resetRewardForm(reward)
}

const cancelEditReward = () => {
  editingRewardId.value = null
  resetRewardForm()
}

const removeReward = async (reward) => {
  try {
    await ElMessageBox.confirm(
      `删除后会同时回退这笔奖励对应的积分：${reward.title}`,
      '删除特定奖励',
      { type: 'warning' }
    )
  } catch (_) {
    return
  }

  deletingId.value = reward.id
  try {
    const { data } = await api.delete(`/rewards/custom/${reward.id}`)
    ElMessage.success(data.data.message || '特定奖励已删除')
    if (editingRewardId.value === reward.id) {
      cancelEditReward()
    }
    await loadData()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '删除特定奖励失败')
  } finally {
    deletingId.value = null
  }
}

watch(
  () => rewardForm.reward_category,
  (value) => {
    if (!editingRewardId.value) {
      rewardForm.points = value === 'exam' ? 20 : 10
    }
    if (value !== 'exam') {
      rewardForm.exam_subject = 'general'
      rewardForm.exam_score = null
      rewardForm.exam_type = 'quiz'
    }
  }
)

onMounted(async () => {
  if (isParent.value) {
    await loadStudents()
    resetRewardForm()
  }
  await loadData()
})
</script>

<template>
  <div class="page-stack" v-loading="loading">
    <template v-if="isParent">
      <div class="management-hero">
        <div>
          <div class="management-hero__eyebrow">特定奖励</div>
          <h2 class="management-hero__title">家长可以在这里一次性发放、修改或删除特殊奖励积分</h2>
          <p class="management-hero__copy">
            先支持两类：考试奖励、其他奖励。它们都会直接进入积分体系，后续游戏模块也会直接复用这些积分。
          </p>
        </div>
        <div class="management-hero__stats">
          <div class="hero-chip">
            <span>累计发放积分</span>
            <strong>{{ summary.total_points }}</strong>
          </div>
          <div class="hero-chip">
            <span>考试奖励积分</span>
            <strong>{{ summary.exam_points }}</strong>
          </div>
        </div>
      </div>

      <el-row :gutter="16">
        <el-col :xs="24" :lg="10">
          <el-card class="review-panel" shadow="never">
            <template #header>
              <div class="panel-header">
                <span>{{ formTitle }}</span>
                <el-button v-if="editingRewardId" text @click="cancelEditReward">取消编辑</el-button>
              </div>
            </template>
            <el-form label-position="top" class="reward-form">
              <el-form-item label="学生">
                <el-select v-model="rewardForm.student_id" style="width: 100%">
                  <el-option
                    v-for="student in students"
                    :key="student.id"
                    :label="student.nickname || student.username"
                    :value="student.id"
                  />
                </el-select>
              </el-form-item>
              <el-form-item label="奖励类别">
                <el-radio-group v-model="rewardForm.reward_category">
                  <el-radio-button label="exam">考试奖励</el-radio-button>
                  <el-radio-button label="other">其他奖励</el-radio-button>
                </el-radio-group>
              </el-form-item>
              <el-form-item label="奖励名字">
                <el-input
                  v-model="rewardForm.title"
                  maxlength="40"
                  show-word-limit
                  :placeholder="rewardForm.reward_category === 'exam' ? '例如：数学月考 96 分' : '例如：主动帮家里整理房间'"
                />
              </el-form-item>
              <el-row v-if="rewardForm.reward_category === 'exam'" :gutter="12">
                <el-col :xs="24" :sm="8">
                  <el-form-item label="考试科目">
                    <el-select v-model="rewardForm.exam_subject" style="width: 100%">
                      <el-option v-for="item in examSubjectOptions" :key="item.value" :label="item.label" :value="item.value" />
                    </el-select>
                  </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="8">
                  <el-form-item label="考试类型">
                    <el-select v-model="rewardForm.exam_type" style="width: 100%">
                      <el-option v-for="item in examTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
                    </el-select>
                  </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="8">
                  <el-form-item label="考试分数">
                    <el-input-number v-model="rewardForm.exam_score" :min="0" :max="100" style="width: 100%" />
                  </el-form-item>
                </el-col>
              </el-row>
              <el-row :gutter="12">
                <el-col :xs="24" :sm="12">
                  <el-form-item label="奖励积分">
                    <el-input-number v-model="rewardForm.points" :min="1" :max="500" style="width: 100%" />
                  </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="12">
                  <el-form-item label="奖励日期">
                    <el-date-picker
                      v-model="rewardForm.reward_date"
                      type="date"
                      value-format="YYYY-MM-DD"
                      style="width: 100%"
                    />
                  </el-form-item>
                </el-col>
              </el-row>
              <el-form-item label="补充说明">
                <el-input
                  v-model="rewardForm.description"
                  type="textarea"
                  :rows="3"
                  placeholder="可选，例如：阶段测进步明显、主动分享学习笔记"
                />
              </el-form-item>
              <el-button type="primary" class="full-width" :loading="saving" @click="saveReward">
                {{ actionButtonText }}
              </el-button>
            </el-form>
          </el-card>
        </el-col>

        <el-col :xs="24" :lg="14">
          <el-card class="review-panel" shadow="never">
            <template #header>奖励记录筛选</template>
            <el-form inline class="filter-bar">
              <el-form-item label="学生">
                <el-select v-model="filters.user_id" style="width: 180px">
                  <el-option
                    v-for="student in students"
                    :key="student.id"
                    :label="student.nickname || student.username"
                    :value="student.id"
                  />
                </el-select>
              </el-form-item>
              <el-form-item label="类别">
                <el-select v-model="filters.category" clearable placeholder="全部类别" style="width: 140px">
                  <el-option v-for="item in categoryOptions" :key="item.value" :label="item.label" :value="item.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="开始">
                <el-date-picker v-model="filters.start_date" type="date" value-format="YYYY-MM-DD" style="width: 160px" />
              </el-form-item>
              <el-form-item label="结束">
                <el-date-picker v-model="filters.end_date" type="date" value-format="YYYY-MM-DD" style="width: 160px" />
              </el-form-item>
              <el-form-item>
                <el-button @click="loadData">刷新</el-button>
              </el-form-item>
            </el-form>
          </el-card>

          <el-row :gutter="16">
            <el-col :xs="8">
              <el-card class="summary-card">
                <div class="metric-label">奖励次数</div>
                <div class="metric-value">{{ summary.count }}</div>
              </el-card>
            </el-col>
            <el-col :xs="8">
              <el-card class="summary-card">
                <div class="metric-label">考试奖励</div>
                <div class="metric-value">{{ summary.exam_points }}</div>
              </el-card>
            </el-col>
            <el-col :xs="8">
              <el-card class="summary-card">
                <div class="metric-label">其他奖励</div>
                <div class="metric-value">{{ summary.other_points }}</div>
              </el-card>
            </el-col>
          </el-row>

          <el-empty v-if="!rewards.length" description="这个学生还没有特定奖励记录" />
          <div v-for="reward in rewards" :key="reward.id" class="review-entry">
            <el-card class="review-card" shadow="never">
              <div class="review-card__head">
                <div>
                  <div class="review-card__title">{{ reward.title }}</div>
                  <div class="review-card__meta">{{ reward.student_name || selectedStudentName }} · {{ reward.reward_date }} · {{ reward.reward_category_label }}</div>
                </div>
                <el-tag :type="reward.reward_category === 'exam' ? 'warning' : 'success'">
                  +{{ reward.points }} 积分
                </el-tag>
              </div>
              <div class="review-card__content">{{ reward.description || '这次奖励没有补充说明。' }}</div>
              <div class="achievement-meta">发放人：{{ reward.awarded_by_name || '家长' }}</div>
              <div class="reward-actions">
                <el-button size="small" @click="startEditReward(reward)">编辑</el-button>
                <el-button
                  size="small"
                  type="danger"
                  plain
                  :loading="deletingId === reward.id"
                  @click="removeReward(reward)"
                >
                  删除
                </el-button>
              </div>
            </el-card>
          </div>
        </el-col>
      </el-row>
    </template>

    <template v-else>
      <div class="management-hero student-hero">
        <div>
          <div class="management-hero__eyebrow">特定奖励</div>
          <h2 class="management-hero__title">这里会展示家长额外发放给你的特殊奖励积分</h2>
          <p class="management-hero__copy">考试进步、主动表现或其他一次性奖励，都会记在这里，也会同步到总积分里。</p>
        </div>
        <div class="management-hero__stats">
          <div class="hero-chip">
            <span>当前积分</span>
            <strong>{{ balance.current_points }}</strong>
          </div>
          <div class="hero-chip">
            <span>累计积分</span>
            <strong>{{ balance.total_points }}</strong>
          </div>
        </div>
      </div>

      <el-row :gutter="16">
        <el-col :xs="12" :sm="6">
          <el-card class="summary-card">
            <div class="metric-label">奖励次数</div>
            <div class="metric-value">{{ summary.count }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="6">
          <el-card class="summary-card">
            <div class="metric-label">额外积分</div>
            <div class="metric-value">{{ summary.total_points }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="6">
          <el-card class="summary-card">
            <div class="metric-label">考试奖励</div>
            <div class="metric-value">{{ summary.exam_points }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="6">
          <el-card class="summary-card">
            <div class="metric-label">其他奖励</div>
            <div class="metric-value">{{ summary.other_points }}</div>
          </el-card>
        </el-col>
      </el-row>

      <el-empty v-if="!rewards.length" description="家长还没有给你发放过额外积分奖励" />
      <div class="task-grid" v-else>
        <el-card v-for="reward in rewards" :key="reward.id" class="task-card" shadow="never">
          <div class="task-card__head">
            <div>
              <div class="task-card__title">{{ reward.title }}</div>
              <div class="task-card__meta">{{ reward.reward_date }} · {{ reward.reward_category_label }}</div>
            </div>
            <el-tag :type="reward.reward_category === 'exam' ? 'warning' : 'success'">+{{ reward.points }} 积分</el-tag>
          </div>

          <div class="task-card__chips">
            <el-tag size="small" :type="reward.reward_category === 'exam' ? 'warning' : 'info'">
              {{ reward.reward_category_label }}
            </el-tag>
            <el-tag size="small" effect="plain">来自 {{ reward.awarded_by_name || '家长' }}</el-tag>
          </div>

          <div class="achievement-meta" style="margin-top: 10px;">{{ reward.description || '这次奖励没有额外备注。' }}</div>
        </el-card>
      </div>
    </template>
  </div>
</template>

<style scoped>
.reward-form :deep(.el-input-number) {
  width: 100%;
}

.panel-header {
  align-items: center;
  display: flex;
  gap: 12px;
  justify-content: space-between;
}

.reward-actions {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}
</style>
