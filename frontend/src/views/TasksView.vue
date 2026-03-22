<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../lib/api'
import { useUiStore } from '../stores/ui'
import { useAuthStore } from '../stores/auth'

const ui = useUiStore()
const auth = useAuthStore()

const today = new Date().toISOString().split('T')[0]
const weekdayOptions = [
  { label: '周一', value: 1 },
  { label: '周二', value: 2 },
  { label: '周三', value: 3 },
  { label: '周四', value: 4 },
  { label: '周五', value: 5 },
  { label: '周六', value: 6 },
  { label: '周日', value: 0 },
]
const monthDayOptions = Array.from({ length: 31 }, (_, index) => index + 1)

const loading = ref(false)
const templateLoading = ref(false)
const templateSaving = ref(false)
const templateDeletingId = ref(null)
const completing = ref(null)
const reviewingId = ref(null)
const tasks = ref([])
const templates = ref([])
const students = ref([])
const reviewState = reactive({})
const templateDialogVisible = ref(false)
const editingTemplateId = ref(null)

const filters = reactive({
  user_id: null,
  date: today,
})

const templateForm = reactive({
  title: '',
  description: '',
  points: 3,
  is_required: true,
  is_active: true,
  schedule_type: 'daily',
  once_date: today,
  weekly_days: [1, 2, 3, 4, 5],
  monthly_days: [1],
  schedule_start_date: '',
  schedule_end_date: '',
})

const summary = ref({
  date: today,
  pending: 0,
  submitted: 0,
  approved: 0,
  rejected: 0,
  total_count: 0,
  total_points_today: 0,
})

const isParent = computed(() => auth.user?.role === 'parent' || auth.user?.role === 'admin')
const isTodaySelected = computed(() => filters.date === today)
const selectedStudentName = computed(() => (
  students.value.find((student) => student.id === filters.user_id)?.nickname || '小熊'
))
const dialogTitle = computed(() => (editingTemplateId.value ? '编辑每日任务' : '新增每日任务'))

const reviewSummary = computed(() => ({
  total: summary.value.submitted + summary.value.approved + summary.value.rejected,
  approved: summary.value.approved,
  rejected: summary.value.rejected,
  waiting: summary.value.submitted,
}))

const studentSummary = computed(() => ({
  submitted: summary.value.submitted + summary.value.approved,
  approved: summary.value.approved,
  rejected: summary.value.rejected,
}))

const templateStats = computed(() => ({
  active: templates.value.filter((item) => item.is_active).length,
  required: templates.value.filter((item) => item.is_required && item.is_active).length,
}))

const createEmptyTemplateForm = () => ({
  title: '',
  description: '',
  points: 3,
  is_required: true,
  is_active: true,
  schedule_type: 'daily',
  once_date: today,
  weekly_days: [1, 2, 3, 4, 5],
  monthly_days: [1],
  schedule_start_date: '',
  schedule_end_date: '',
})

const resetTemplateForm = (task = null) => {
  const defaults = createEmptyTemplateForm()
  const scheduleConfig = task?.schedule_config || {}
  Object.assign(templateForm, defaults, {
    title: task?.title || defaults.title,
    description: task?.description || defaults.description,
    points: task?.points ?? defaults.points,
    is_required: task?.is_required ?? defaults.is_required,
    is_active: task?.is_active ?? defaults.is_active,
    schedule_type: task?.schedule_type || defaults.schedule_type,
    once_date: scheduleConfig.date || task?.schedule_start_date || defaults.once_date,
    weekly_days: Array.isArray(scheduleConfig.weekdays) && scheduleConfig.weekdays.length ? [...scheduleConfig.weekdays] : [...defaults.weekly_days],
    monthly_days: Array.isArray(scheduleConfig.days) && scheduleConfig.days.length ? [...scheduleConfig.days] : [...defaults.monthly_days],
    schedule_start_date: task?.schedule_start_date || '',
    schedule_end_date: task?.schedule_end_date || '',
  })
}

const buildTemplatePayload = () => {
  const payload = {
    title: templateForm.title.trim(),
    description: templateForm.description.trim(),
    points: templateForm.points,
    is_required: templateForm.is_required,
    is_active: templateForm.is_active,
    schedule_type: templateForm.schedule_type,
    schedule_start_date: templateForm.schedule_start_date || null,
    schedule_end_date: templateForm.schedule_end_date || null,
    schedule_config: {},
  }

  if (templateForm.schedule_type === 'once') {
    payload.schedule_config = { date: templateForm.once_date }
    payload.schedule_start_date = templateForm.once_date
    payload.schedule_end_date = templateForm.once_date
  } else if (templateForm.schedule_type === 'weekly') {
    payload.schedule_config = { weekdays: [...templateForm.weekly_days] }
  } else if (templateForm.schedule_type === 'monthly') {
    payload.schedule_config = { days: [...templateForm.monthly_days] }
  }

  return payload
}

const statusText = (item) => {
  if (item.status === 'approved') return '家长已通过'
  if (item.status === 'rejected') return '已打回，等待重提'
  if (item.status === 'submitted') return '等待家长复核'
  return '尚未提交'
}

const loadStudents = async () => {
  if (!isParent.value) return
  const { data } = await api.get('/auth/students')
  students.value = data.data.students || []
  if (!filters.user_id && students.value.length) {
    filters.user_id = students.value[0].id
  }
}

const loadTemplates = async () => {
  if (!isParent.value) return
  templateLoading.value = true
  try {
    const { data } = await api.get('/tasks/templates')
    templates.value = data.data || []
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载任务模板失败')
  } finally {
    templateLoading.value = false
  }
}

const loadTasks = async () => {
  loading.value = true
  try {
    const params = { date: filters.date }
    if (isParent.value && filters.user_id) {
      params.user_id = filters.user_id
    }

    const { data } = await api.get('/tasks/today', { params })
    const taskSummary = data.data.summary || {}
    summary.value = {
      date: data.data.date,
      pending: taskSummary.pending || 0,
      submitted: taskSummary.submitted || 0,
      approved: taskSummary.approved || data.data.completed_count || 0,
      rejected: taskSummary.rejected || 0,
      total_count: data.data.total_count || 0,
      total_points_today: data.data.total_points_today || 0,
    }

    const rawTasks = data.data.tasks || []
    tasks.value = isParent.value
      ? rawTasks.filter((item) => item.status !== 'pending' || !isTodaySelected.value)
      : rawTasks

    Object.keys(reviewState).forEach((key) => {
      if (!tasks.value.some((item) => item.id === Number(key))) {
        delete reviewState[key]
      }
    })

    for (const item of tasks.value) {
      reviewState[item.id] = {
        note: item.review_note || '',
      }
    }
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载任务失败')
  } finally {
    loading.value = false
  }
}

const completeTask = async (task) => {
  if (!isTodaySelected.value) {
    ElMessage.info('历史日期只能查看，不能直接提交任务')
    return
  }

  completing.value = task.id
  try {
    const { data } = await api.post(`/tasks/${task.id}/complete`, {
      note: '已提交给家长复核',
    })
    ui.showAchievements(data.data.new_achievements || [])
    ElMessage.success('已提交给家长复核')
    await loadTasks()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '提交复核失败')
  } finally {
    completing.value = null
  }
}

const reviewTask = async (item, approved) => {
  if (!isTodaySelected.value) {
    ElMessage.info('历史日期只能查看，不能复核')
    return
  }

  reviewingId.value = `${item.id}-${approved ? 'pass' : 'reject'}`
  try {
    const { data } = await api.post(`/tasks/${item.id}/review`, {
      user_id: filters.user_id,
      action: approved ? 'approve' : 'reject',
      note:
        reviewState[item.id]?.note ||
        (approved ? '家长已通过，继续保持' : '先打回，补充后再提交'),
    })
    ElMessage.success(data.data.message || (approved ? '已通过本次复核' : '已打回并等待重提'))
    await loadTasks()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '提交复核结果失败')
  } finally {
    reviewingId.value = null
  }
}

const openCreateTemplate = () => {
  editingTemplateId.value = null
  resetTemplateForm()
  templateDialogVisible.value = true
}

const openEditTemplate = (task) => {
  editingTemplateId.value = task.id
  resetTemplateForm(task)
  templateDialogVisible.value = true
}

const saveTemplate = async () => {
  templateSaving.value = true
  try {
    const payload = buildTemplatePayload()
    const response = editingTemplateId.value
      ? await api.patch(`/tasks/templates/${editingTemplateId.value}`, payload)
      : await api.post('/tasks/templates', payload)

    ElMessage.success(response.data.data.message || '任务已保存')
    templateDialogVisible.value = false
    await loadTemplates()
    await loadTasks()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '保存任务失败')
  } finally {
    templateSaving.value = false
  }
}

const toggleTemplateActive = async (task, active) => {
  try {
    await ElMessageBox.confirm(
      active ? `启用后，小熊会再次看到「${task.title}」这项任务。` : `停用后，小熊今天之后就不会再看到「${task.title}」。`,
      active ? '启用任务' : '停用任务',
      { type: 'warning' }
    )
  } catch (_) {
    return
  }

  templateSaving.value = true
  try {
    await api.patch(`/tasks/templates/${task.id}`, {
      title: task.title,
      description: task.description || '',
      points: task.points,
      is_required: task.is_required,
      is_active: active,
      schedule_type: task.schedule_type,
      schedule_start_date: task.schedule_start_date,
      schedule_end_date: task.schedule_end_date,
      schedule_config: task.schedule_config || {},
    })
    ElMessage.success(active ? '任务已启用' : '任务已停用')
    await loadTemplates()
    await loadTasks()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '更新任务状态失败')
  } finally {
    templateSaving.value = false
  }
}

const removeTemplate = async (task) => {
  try {
    await ElMessageBox.confirm(
      `删除后，小熊之后就不会再看到「${task.title}」这项任务。`,
      '删除任务模板',
      { type: 'warning' }
    )
  } catch (_) {
    return
  }

  templateDeletingId.value = task.id
  try {
    const { data } = await api.delete(`/tasks/templates/${task.id}`)
    ElMessage.success(data.data.message || '任务模板已删除')
    if (editingTemplateId.value === task.id) {
      editingTemplateId.value = null
      resetTemplateForm()
      templateDialogVisible.value = false
    }
    await loadTemplates()
    await loadTasks()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '删除任务模板失败')
  } finally {
    templateDeletingId.value = null
  }
}

const canReview = (item) => isTodaySelected.value && (item.status === 'submitted' || item.status === 'rejected')
const canStudentSubmit = (item) => isTodaySelected.value && (item.status === 'pending' || item.status === 'rejected')

watch(
  () => templateForm.schedule_type,
  (value) => {
    if (value === 'once' && !templateForm.once_date) {
      templateForm.once_date = today
    }
    if (value === 'weekly' && !templateForm.weekly_days.length) {
      templateForm.weekly_days = [1, 2, 3, 4, 5]
    }
    if (value === 'monthly' && !templateForm.monthly_days.length) {
      templateForm.monthly_days = [1]
    }
  }
)

onMounted(async () => {
  if (isParent.value) {
    await loadStudents()
    await loadTemplates()
  }
  await loadTasks()
})
</script>

<template>
  <div class="page-stack" v-loading="loading">
    <template v-if="isParent">
      <div class="management-hero">
        <div>
          <div class="management-hero__eyebrow">每日任务设置与复核</div>
          <h2 class="management-hero__title">先定义每天要做什么，再看小熊今天提交了哪些任务</h2>
          <p class="management-hero__copy">
            家长可以在这里直接改任务名字、积分和执行频率。学生端会按你设定的规则自动同步。
          </p>
        </div>
        <div class="management-hero__stats">
          <div class="hero-chip">
            <span>启用中</span>
            <strong>{{ templateStats.active }}</strong>
          </div>
          <div class="hero-chip">
            <span>今日待复核</span>
            <strong>{{ reviewSummary.waiting }}</strong>
          </div>
        </div>
      </div>

      <el-card class="review-panel" shadow="never">
        <template #header>
          <div class="panel-header">
            <span>每日任务模板</span>
            <el-button type="primary" @click="openCreateTemplate">新增任务</el-button>
          </div>
        </template>

        <div class="achievement-meta task-hint">
          支持单次、每天、每周指定日子、每月指定日期。停用后不会影响历史记录，但今天之后学生端不会再显示这项任务。
        </div>

        <el-table :data="templates" class="template-table" v-loading="templateLoading" empty-text="还没有任务模板">
          <el-table-column label="任务" min-width="260">
            <template #default="scope">
              <div class="template-title">{{ scope.row.title }}</div>
              <div class="template-meta">{{ scope.row.description || '未填写补充说明' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="积分" width="100">
            <template #default="scope">{{ scope.row.points }}</template>
          </el-table-column>
          <el-table-column label="频率" min-width="180">
            <template #default="scope">{{ scope.row.frequency?.label || '每天' }}</template>
          </el-table-column>
          <el-table-column label="属性" width="140">
            <template #default="scope">
              <el-tag size="small" :type="scope.row.is_required ? 'danger' : 'info'">
                {{ scope.row.is_required ? '必做' : '选做' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="110">
            <template #default="scope">
              <el-tag size="small" :type="scope.row.is_active ? 'success' : 'info'">
                {{ scope.row.is_active ? '启用中' : '已停用' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="220" fixed="right">
            <template #default="scope">
              <div class="template-actions">
                <el-button size="small" @click="openEditTemplate(scope.row)">编辑</el-button>
                <el-button
                  size="small"
                  :type="scope.row.is_active ? 'warning' : 'success'"
                  plain
                  :loading="templateSaving"
                  @click="toggleTemplateActive(scope.row, !scope.row.is_active)"
                >
                  {{ scope.row.is_active ? '停用' : '启用' }}
                </el-button>
                <el-button
                  size="small"
                  type="danger"
                  plain
                  :loading="templateDeletingId === scope.row.id"
                  @click="removeTemplate(scope.row)"
                >
                  删除
                </el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </el-card>

      <el-card class="review-panel">
        <template #header>复核筛选</template>
        <el-form inline class="filter-bar">
          <el-form-item label="学生">
            <el-select v-model="filters.user_id" placeholder="选择学生" style="width: 180px">
              <el-option
                v-for="student in students"
                :key="student.id"
                :label="student.nickname || student.username"
                :value="student.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="日期">
            <el-date-picker
              v-model="filters.date"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              style="width: 180px"
            />
          </el-form-item>
          <el-form-item>
            <el-button @click="loadTasks">刷新</el-button>
          </el-form-item>
          <el-form-item v-if="!isTodaySelected">
            <el-tag type="info">历史日期仅查看，不支持复核操作</el-tag>
          </el-form-item>
        </el-form>
      </el-card>

      <el-row :gutter="16">
        <el-col :xs="24" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">进入复核</div>
            <div class="metric-value">{{ reviewSummary.total }}</div>
          </el-card>
        </el-col>
        <el-col :xs="24" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">待复核</div>
            <div class="metric-value">{{ reviewSummary.waiting }}</div>
          </el-card>
        </el-col>
        <el-col :xs="24" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">已通过</div>
            <div class="metric-value">{{ reviewSummary.approved }}</div>
          </el-card>
        </el-col>
        <el-col :xs="24" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">已打回</div>
            <div class="metric-value">{{ reviewSummary.rejected }}</div>
          </el-card>
        </el-col>
      </el-row>

      <el-empty v-if="!tasks.length" description="当前日期没有任务数据" />

      <div v-for="item in tasks" :key="item.id" class="review-entry">
        <el-card class="review-card" shadow="never">
          <div class="review-card__head">
            <div>
              <div class="review-card__title">{{ item.title }}</div>
              <div class="review-card__meta">
                {{ selectedStudentName }} · {{ item.submitted_at || summary.date }} · {{ statusText(item) }}
              </div>
            </div>
            <el-tag
              :type="item.status === 'approved' ? 'success' : item.status === 'rejected' ? 'danger' : item.status === 'submitted' ? 'warning' : 'info'"
            >
              {{
                item.status === 'approved'
                  ? '已通过'
                  : item.status === 'rejected'
                    ? '已打回'
                    : item.status === 'submitted'
                      ? '待复核'
                      : '未提交'
              }}
            </el-tag>
          </div>

          <div class="review-card__content">{{ item.description }}</div>
          <div class="task-chip-row">
            <el-tag size="small" :type="item.is_required ? 'danger' : 'info'">
              {{ item.is_required ? '必做' : '选做' }}
            </el-tag>
            <el-tag size="small" type="success">任务积分：{{ item.points }}</el-tag>
            <el-tag size="small" effect="plain">{{ item.frequency?.label || '每天' }}</el-tag>
          </div>
          <div class="achievement-meta" v-if="item.note">学生备注：{{ item.note }}</div>
          <div class="achievement-meta" v-if="item.review_note">家长反馈：{{ item.review_note }}</div>
          <div class="achievement-meta" v-if="item.reviewed_at">复核时间：{{ item.reviewed_at }}</div>

          <div class="review-form" v-if="canReview(item)">
            <el-input
              v-model="reviewState[item.id].note"
              type="textarea"
              :rows="2"
              placeholder="给小熊留一句话"
            />
            <div class="review-form__actions">
              <el-button
                type="success"
                :loading="reviewingId === `${item.id}-pass`"
                @click="reviewTask(item, true)"
              >
                通过
              </el-button>
              <el-button
                type="danger"
                plain
                :loading="reviewingId === `${item.id}-reject`"
                @click="reviewTask(item, false)"
              >
                打回
              </el-button>
            </div>
          </div>
          <div v-else-if="!isTodaySelected" class="history-note">
            历史日期仅查看，无法在这里直接修改状态。
          </div>
        </el-card>
      </div>
    </template>

    <template v-else>
      <div class="management-hero student-hero">
        <div>
          <div class="management-hero__eyebrow">今日任务提交</div>
          <h2 class="management-hero__title">先提交给家长复核，再进入真正完成状态</h2>
          <p class="management-hero__copy">学生端会自动按家长设置的频率显示今天该做的任务，历史日期只读。</p>
        </div>
        <div class="management-hero__stats">
          <div class="hero-chip">
            <span>已提交</span>
            <strong>{{ studentSummary.submitted }}</strong>
          </div>
          <div class="hero-chip">
            <span>已通过</span>
            <strong>{{ studentSummary.approved }}</strong>
          </div>
        </div>
      </div>

      <el-card class="review-panel">
        <template #header>日期</template>
        <el-form inline class="filter-bar">
          <el-form-item label="日期">
            <el-date-picker
              v-model="filters.date"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              style="width: 180px"
            />
          </el-form-item>
          <el-form-item>
            <el-button @click="loadTasks">刷新</el-button>
          </el-form-item>
          <el-form-item v-if="!isTodaySelected">
            <el-tag type="info">历史日期只读</el-tag>
          </el-form-item>
        </el-form>
      </el-card>

      <el-row :gutter="16">
        <el-col :xs="12" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">今日日期</div>
            <div class="metric-value">{{ summary.date || '-' }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">已提交复核</div>
            <div class="metric-value">{{ studentSummary.submitted }}/{{ summary.total_count }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">已通过复核</div>
            <div class="metric-value">{{ studentSummary.approved }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">今日已获积分</div>
            <div class="metric-value">{{ summary.total_points_today }}</div>
          </el-card>
        </el-col>
      </el-row>

      <div class="task-grid">
        <el-card v-for="task in tasks" :key="task.id" class="task-card" shadow="never">
          <div class="task-card__head">
            <div>
              <div class="task-card__title">{{ task.title }}</div>
              <div class="task-card__meta">{{ task.description || '家长没有填写额外说明' }}</div>
            </div>
            <el-tag :type="task.status === 'approved' ? 'success' : task.status === 'submitted' ? 'warning' : task.status === 'rejected' ? 'danger' : 'info'">
              {{
                task.status === 'approved'
                  ? '已通过'
                  : task.status === 'submitted'
                    ? '待复核'
                    : task.status === 'rejected'
                      ? '已打回'
                      : '未提交'
              }}
            </el-tag>
          </div>

          <div class="task-card__chips">
            <el-tag size="small" :type="task.is_required ? 'danger' : 'info'">
              {{ task.is_required ? '必做' : '选做' }}
            </el-tag>
            <el-tag size="small" type="success">通过后可得 {{ task.points }} 积分</el-tag>
            <el-tag size="small" effect="plain">{{ task.frequency?.label || '每天' }}</el-tag>
          </div>

          <div class="achievement-meta" v-if="task.review_note" style="margin: 10px 0 0;">家长反馈：{{ task.review_note }}</div>

          <el-button
            type="primary"
            class="full-width"
            :disabled="!canStudentSubmit(task)"
            :loading="completing === task.id"
            @click="completeTask(task)"
          >
            {{
              !isTodaySelected
                ? '历史记录'
                : task.status === 'approved'
                  ? '已通过复核'
                  : task.status === 'submitted'
                    ? '等待家长复核'
                    : task.status === 'rejected'
                      ? '重新提交给家长复核'
                      : '提交给家长复核'
            }}
          </el-button>
        </el-card>
      </div>
    </template>
  </div>

  <el-dialog v-model="templateDialogVisible" :title="dialogTitle" width="620px">
    <el-form label-position="top" class="template-form">
      <el-row :gutter="16">
        <el-col :xs="24" :sm="14">
          <el-form-item label="任务名字">
            <el-input v-model="templateForm.title" maxlength="40" show-word-limit placeholder="例如：晚饭前整理书包" />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="10">
          <el-form-item label="完成奖励积分">
            <el-input-number v-model="templateForm.points" :min="0" :max="100" style="width: 100%" />
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item label="补充说明">
        <el-input v-model="templateForm.description" type="textarea" :rows="2" placeholder="可以写得更具体一点，让小熊知道怎么做" />
      </el-form-item>

      <el-row :gutter="16">
        <el-col :xs="24" :sm="12">
          <el-form-item label="频率">
            <el-select v-model="templateForm.schedule_type" style="width: 100%">
              <el-option label="每天" value="daily" />
              <el-option label="每周指定日子" value="weekly" />
              <el-option label="每月指定日期" value="monthly" />
              <el-option label="单次任务" value="once" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="12" :sm="6">
          <el-form-item label="必做任务">
            <el-switch v-model="templateForm.is_required" />
          </el-form-item>
        </el-col>
        <el-col :xs="12" :sm="6">
          <el-form-item label="启用中">
            <el-switch v-model="templateForm.is_active" />
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item v-if="templateForm.schedule_type === 'once'" label="单次日期">
        <el-date-picker
          v-model="templateForm.once_date"
          type="date"
          value-format="YYYY-MM-DD"
          placeholder="选择日期"
          style="width: 100%"
        />
      </el-form-item>

      <el-form-item v-else-if="templateForm.schedule_type === 'weekly'" label="每周哪些日子出现">
        <el-checkbox-group v-model="templateForm.weekly_days" class="schedule-checkboxes">
          <el-checkbox v-for="item in weekdayOptions" :key="item.value" :label="item.value">
            {{ item.label }}
          </el-checkbox>
        </el-checkbox-group>
      </el-form-item>

      <el-form-item v-else-if="templateForm.schedule_type === 'monthly'" label="每月哪些日期出现">
        <el-select v-model="templateForm.monthly_days" multiple collapse-tags collapse-tags-tooltip style="width: 100%">
          <el-option v-for="day in monthDayOptions" :key="day" :label="`${day}日`" :value="day" />
        </el-select>
      </el-form-item>

      <template v-if="templateForm.schedule_type !== 'once'">
        <el-row :gutter="16">
          <el-col :xs="24" :sm="12">
            <el-form-item label="开始生效日期（可选）">
              <el-date-picker
                v-model="templateForm.schedule_start_date"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="不填则立即生效"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item label="结束日期（可选）">
              <el-date-picker
                v-model="templateForm.schedule_end_date"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="不填则长期有效"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </template>
    </el-form>

    <template #footer>
      <el-button @click="templateDialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="templateSaving" @click="saveTemplate">保存</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.task-hint {
  margin-bottom: 14px;
}

.template-table {
  width: 100%;
}

.template-title {
  font-weight: 700;
  color: #133b6f;
}

.template-meta {
  margin-top: 4px;
  color: #6f7f94;
  font-size: 13px;
}

.template-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.task-chip-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0;
}

.template-form :deep(.el-input-number) {
  width: 100%;
}

.schedule-checkboxes {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
}

@media (max-width: 768px) {
  .panel-header {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
