<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElImageViewer, ElMessage, ElMessageBox } from 'element-plus'
import { Delete, ZoomIn } from '@element-plus/icons-vue'
import api, { buildApiUrl } from '../lib/api'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()

const loading = ref(false)
const students = ref([])
const draggingImage = ref(null)
const hoverPlanId = ref(null)
const savingGroupKey = ref(null)
const completingGroupKey = ref(null)
const gradingSubmissionId = ref(null)
const confirmingSubmissionId = ref(null)
const creatingManualPlan = ref(false)
const deletingGroupKey = ref(null)
const deletingImageKey = ref('')

const today = new Date().toISOString().split('T')[0]

const filters = reactive({
  user_id: null,
  date: today,
})

const dashboard = ref({
  source: 'fallback',
  summary: {},
  assignmentBooks: [],
  pendingConfirmations: [],
  plans: [],
  submissions: [],
  groups: [],
  wrongQuestions: [],
})

const groupTitleDrafts = reactive({})
const groupSubjectDrafts = reactive({})
const imageViewer = reactive({
  visible: false,
  images: [],
  index: 0,
})
const pendingConfirmDialog = reactive({
  visible: false,
  submissionId: null,
  userId: null,
  date: '',
  title: '',
  imageUrls: [],
  subjects: [],
})
const manualPlanDialog = reactive({
  visible: false,
  userId: null,
  date: '',
  subjects: [],
})

const subjectOptions = [
  { label: '语文', value: 'chinese' },
  { label: '数学', value: 'math' },
  { label: '英语', value: 'english' },
  { label: '综合', value: 'general' },
]

const subjectOrderMap = Object.fromEntries(subjectOptions.map((item, index) => [item.value, index]))
const subjectLabelMap = Object.fromEntries(subjectOptions.map((item) => [item.value, item.label]))
const cleanSubjectLabelMap = {
  chinese: '语文',
  math: '数学',
  english: '英语',
  general: '综合',
  '璇枃': '语文',
  '鏁板': '数学',
  '鑻辫': '英语',
  '缁煎悎': '综合',
}

const isParent = computed(() => auth.user?.role === 'parent' || auth.user?.role === 'admin')
const isTodaySelected = computed(() => filters.date === today)

const pageSummary = computed(() => ({
  assignmentBookCount: dashboard.value.assignmentBooks.length,
  pendingCount: dashboard.value.pendingConfirmations.length,
  planCount: dashboard.value.groups.reduce((count, group) => count + (group.plan_count || 0), 0),
  completedCount: dashboard.value.submissions.length,
  gradedCount: dashboard.value.submissions.filter((item) => item.grading_status === 'graded' || item.grading_status === 'reviewed').length,
  wrongQuestionCount: dashboard.value.wrongQuestions.length,
}))

const studentSummary = computed(() => ({
  assignmentBookCount: dashboard.value.assignmentBooks.length,
  uploadCount: dashboard.value.submissions.length,
  gradedCount: dashboard.value.submissions.filter((item) => item.grading_status === 'graded' || item.grading_status === 'reviewed').length,
}))

const normalizeImageUrl = (value) => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^(https?:)?\/\//i.test(raw) || raw.startsWith('data:') || raw.startsWith('/api/')) {
    return raw
  }
  return buildApiUrl(`/media?path=${encodeURIComponent(raw)}`)
}

const toArray = (value) => (Array.isArray(value) ? value : [])

const safeString = (value, fallback = '') => {
  const text = String(value || '').trim()
  return text || fallback
}

const displaySubjectLabel = (value, fallback = '综合') => {
  const subject = safeString(value)
  if (!subject) return cleanSubjectLabelMap[fallback] || fallback || '综合'
  return cleanSubjectLabelMap[subject] || subjectLabelMap[subject] || subject
}

const formatSubjectLabel = (value, fallback = '综合') => {
  const subject = safeString(value)
  if (!subject) return fallback
  return subjectLabelMap[subject] || subject
}

const buildGroupFallbackKey = (group = {}) => {
  const date = safeString(group.date || filters.date, 'unknown-date')
  const subject = safeString(group.subject || 'general', 'general')
  const title = safeString(group.title || group.plan_title || '', 'untitled')
  const content = safeString(group.content || group.plan_content || '', 'no-content')
  return [date, subject, title, content.slice(0, 40)].join('|')
}

const normalizeGroupItem = (item = {}) => ({
  ...item,
  image_url: normalizeImageUrl(item.image_url),
})

const normalizeAssignmentBook = (item = {}) => ({
  ...item,
  image_urls: toArray(item.image_urls).map(normalizeImageUrl).filter(Boolean),
  linked_plans: toArray(item.linked_plans).map((plan) => ({ ...plan })),
  recognized_subjects: toArray(item.recognized_subjects).map((subject) => ({
    ...subject,
    items: toArray(subject.items).map((value) => safeString(value)).filter(Boolean),
  })),
})

const normalizeRecognizedItem = (value) => {
  if (value && typeof value === 'object') {
    return {
      title: safeString(value.title, '未命名作业'),
      content: safeString(value.content),
      assignment_type: safeString(value.assignment_type, 'written'),
    }
  }

  return {
    title: safeString(value, '未命名作业'),
    content: '',
    assignment_type: 'written',
  }
}

const normalizeRecognizedSubject = (subject = {}) => ({
  subject: safeString(subject.subject, 'general'),
  subject_label: safeString(subject.subject_label),
  items: toArray(subject.items).map(normalizeRecognizedItem).filter((item) => item.title || item.content),
})

const normalizePendingConfirmation = (item = {}) => ({
  ...item,
  image_urls: toArray(item.image_urls).map(normalizeImageUrl).filter(Boolean),
  recognized_subjects: toArray(item.recognized_subjects).map(normalizeRecognizedSubject).filter((subject) => subject.items.length),
})

const normalizeGroup = (group = {}) => {
  const plans = toArray(group.plans).map((plan) => ({ ...plan }))
  const submissions = toArray(group.submissions).map((submission) => ({
    ...submission,
    image_items: toArray(submission.image_items).map(normalizeGroupItem),
    image_urls: toArray(submission.image_urls).map(normalizeImageUrl).filter(Boolean),
  }))
  const imageItems = toArray(group.image_items).map(normalizeGroupItem)
  const groupKey = group.group_key || buildGroupFallbackKey(group)

  return {
    ...group,
    group_key: groupKey,
    plans,
    submissions,
    image_items: imageItems,
    plan_ids: toArray(group.plan_ids).length ? toArray(group.plan_ids) : plans.map((plan) => plan.id),
    submission_ids: toArray(group.submission_ids).length ? toArray(group.submission_ids) : submissions.map((submission) => submission.id),
    image_count: Number.isInteger(group.image_count) ? group.image_count : imageItems.length,
    plan_count: Number.isInteger(group.plan_count) ? group.plan_count : plans.length,
    submission_count: Number.isInteger(group.submission_count) ? group.submission_count : submissions.length,
  }
}

const mergeGroups = (groups = []) => {
  const map = new Map()

  for (const rawGroup of groups) {
    const group = normalizeGroup(rawGroup)
    const current = map.get(group.group_key)
    if (!current) {
      map.set(group.group_key, group)
      continue
    }

    const planMap = new Map(current.plans.map((plan) => [plan.id, plan]))
    group.plans.forEach((plan) => planMap.set(plan.id, plan))

    const submissionMap = new Map(current.submissions.map((submission) => [submission.id, submission]))
    group.submissions.forEach((submission) => submissionMap.set(submission.id, submission))

    const imageMap = new Map(
      current.image_items.map((image) => [
        `${image.submission_id || 'x'}-${image.image_index ?? 'x'}-${image.plan_id || 'x'}-${image.image_url || ''}`,
        image,
      ])
    )
    group.image_items.forEach((image) => {
      imageMap.set(
        `${image.submission_id || 'x'}-${image.image_index ?? 'x'}-${image.plan_id || 'x'}-${image.image_url || ''}`,
        image
      )
    })

    map.set(group.group_key, {
      ...current,
      ...group,
      plans: Array.from(planMap.values()).sort((a, b) => Number(a.id) - Number(b.id)),
      submissions: Array.from(submissionMap.values()).sort((a, b) => Number(b.id) - Number(a.id)),
      image_items: Array.from(imageMap.values()).sort((a, b) => Number(a.image_index || 0) - Number(b.image_index || 0)),
      plan_ids: Array.from(new Set([...(current.plan_ids || []), ...(group.plan_ids || [])])),
      submission_ids: Array.from(new Set([...(current.submission_ids || []), ...(group.submission_ids || [])])),
    })
  }

  return Array.from(map.values()).sort((a, b) => {
    if ((a.subject || '') !== (b.subject || '')) {
      return String(a.subject || '').localeCompare(String(b.subject || ''))
    }
    return String(a.title || a.plan_title || '').localeCompare(String(b.title || b.plan_title || ''))
  })
}

const formatPlanStatus = (value) =>
  ({
    pending: '待确认',
    confirmed: '已确认',
    completed: '已完成',
  }[value] || value || '待确认')

const formatSubmissionStatus = (item = {}) => {
  if (item.grading_status === 'graded') return '已批改'
  if (item.grading_status === 'reviewed') return '家长已复核'
  if (item.completion_status === 'completed' && item.grading_status === 'pending') return '已完成，未批改'
  if (item.completion_status === 'completed') return '已完成'
  if (item.completion_status === 'pending') return '待确认'
  return '待确认'
}

const submissionStatusTone = (item = {}) => {
  if (item.grading_status === 'graded' || item.grading_status === 'reviewed') return 'success'
  if (item.completion_status === 'completed') return 'info'
  return 'warning'
}

const submissionStatusHint = (item = {}) => {
  if (item.grading_status === 'graded') return 'AI 已批改完成'
  if (item.grading_status === 'reviewed') return '家长已复核'
  if (item.completion_status === 'completed') return '目前只做完成登记，后续可再批改'
  return '等待家长确认'
}

const groupStatusTone = (group = {}) => {
  if (group.status === 'completed') return 'success'
  if (group.status === 'confirmed') return 'warning'
  return 'info'
}

const groupStatusText = (group = {}) => formatPlanStatus(group.status)

const groupTitle = (group = {}) => safeString(group.title || group.plan_title || group.subject || '未命名作业', '未命名作业')

const groupSubtitle = (group = {}) => {
  const subject = displaySubjectLabel(group.subject, '综合')
  const countText = `${group.plan_count || 0} 项作业 · ${group.image_count || 0} 张图片`
  return `${subject} · ${countText}`
}

const groupContent = (group = {}) => safeString(group.content || group.plan_content || '', '暂无作业说明')

const displayGroupTitle = (group = {}) =>
  safeString(group.title || group.plan_title || displaySubjectLabel(group.subject, '综合'), '未命名作业')

const displayGroupSubtitle = (group = {}) => {
  const subject = displaySubjectLabel(group.subject, '综合')
  const countText = `${group.plan_count || 0} 项作业 · ${group.image_count || 0} 张图片`
  return `${subject} · ${countText}`
}

const groupImages = (group = {}) => toArray(group.image_items).map(normalizeGroupItem)
const previewImages = (group = {}) => groupImages(group).map((image) => image.image_url).filter(Boolean)
const assignmentBooks = computed(() =>
  toArray(dashboard.value.assignmentBooks)
    .map(normalizeAssignmentBook)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
)
const gradedSubmissions = computed(() =>
  toArray(dashboard.value.submissions).filter((item) => item.grading_status === 'graded' || item.grading_status === 'reviewed')
)

const groupPrimaryPlan = (group = {}) => toArray(group.plans)[0] || null

const groupDate = (group = {}) => safeString(group.date || filters.date, filters.date)

const homeworkGroups = computed(() => mergeGroups(dashboard.value.groups || []))

const compactGroupMeta = (group = {}) => {
  const parts = [
    `${group.plan_count || 0} 项`,
    `${group.image_count || 0} 张图`,
  ]
  if (group.submission_count) {
    parts.push(`${group.submission_count} 份提交`)
  }
  parts.push(groupDate(group))
  return parts.join(' · ')
}

const homeworkSubjectSections = computed(() => {
  const sectionMap = new Map()

  for (const group of homeworkGroups.value) {
    const subject = safeString(group.subject || groupPrimaryPlan(group)?.subject, 'general')
    if (!sectionMap.has(subject)) {
      sectionMap.set(subject, {
        subject,
        label: displaySubjectLabel(subject, '综合'),
        groups: [],
        planCount: 0,
        imageCount: 0,
        submissionCount: 0,
        completedCount: 0,
      })
    }

    const section = sectionMap.get(subject)
    section.groups.push(group)
    section.planCount += group.plan_count || 0
    section.imageCount += group.image_count || 0
    section.submissionCount += group.submission_count || 0
    if (group.status === 'completed') {
      section.completedCount += 1
    }
  }

  return Array.from(sectionMap.values())
    .map((section) => ({
      ...section,
      groups: section.groups.sort((a, b) => {
        const dateDiff = String(b.date || '').localeCompare(String(a.date || ''))
        if (dateDiff !== 0) return dateDiff
        return displayGroupTitle(a).localeCompare(displayGroupTitle(b))
      }),
    }))
    .sort((a, b) => {
      const orderA = subjectOrderMap[a.subject] ?? 999
      const orderB = subjectOrderMap[b.subject] ?? 999
      if (orderA !== orderB) return orderA - orderB
      return a.label.localeCompare(b.label)
    })
})

const normalizedManagementPayload = (payload = {}) => {
  const groups = mergeGroups(payload.groups || payload.homework_groups || [])
  return {
    source: 'management',
    summary: payload.summary || payload.overview || {},
    assignmentBooks: payload.assignment_books || payload.assignmentBooks || payload.assignment_images || [],
    pendingConfirmations: (payload.pending_confirmations || payload.pendingConfirmations || payload.awaiting_confirmation || [])
      .map(normalizePendingConfirmation),
    plans: payload.plans || payload.today_plans || payload.daily_plans || [],
    submissions: payload.submissions || payload.completed_homework || payload.records || [],
    groups,
    wrongQuestions: payload.wrong_questions || payload.ai_wrong_questions || [],
  }
}

const loadStudents = async () => {
  if (!isParent.value) return
  const { data } = await api.get('/auth/students')
  students.value = data.data.students || []
  if (!filters.user_id && students.value.length) {
    filters.user_id = students.value[0].id
  }
}

const syncGroupDrafts = (groups = []) => {
  for (const group of groups) {
    if (!group.plans.length) continue
    groupTitleDrafts[group.group_key] = displayGroupTitle(group)
    groupSubjectDrafts[group.group_key] = safeString(group.subject || groupPrimaryPlan(group)?.subject, 'general')
  }
}

const fetchFallbackData = async () => {
  const requestParams = { date: filters.date }
  if (isParent.value && filters.user_id) {
    requestParams.user_id = filters.user_id
  }

  const [plansRes, submissionsRes, wrongRes] = await Promise.all([
    api.get('/homework-ai/plans', { params: requestParams }),
    api.get('/homework-ai/submissions', { params: requestParams }),
    api.get('/wrong-questions', { params: isParent.value ? { user_id: filters.user_id } : {} }),
  ])

  const mergedGroups = mergeGroups([
    ...(plansRes?.data?.data?.groups || []),
    ...(submissionsRes?.data?.data?.groups || []),
  ])

  dashboard.value = {
    source: 'fallback',
    summary: {
      management_date: filters.date,
      student_total_points: null,
    },
    assignmentBooks: plansRes?.data?.data?.assignment_books || [],
    pendingConfirmations: [],
    plans: plansRes?.data?.data?.plans || [],
    submissions: submissionsRes?.data?.data?.submissions || [],
    groups: mergedGroups,
    wrongQuestions: wrongRes?.data?.data?.questions || [],
  }
  syncGroupDrafts(mergedGroups)
}

const loadDashboard = async () => {
  if (isParent.value && !filters.user_id) {
    return
  }

  loading.value = true
  try {
    if (!isParent.value) {
      await fetchFallbackData()
      return
    }

    const params = { date: filters.date }
    if (filters.user_id) {
      params.user_id = filters.user_id
    }

    try {
      const { data } = await api.get('/homework-ai/management', { params })
      const normalized = normalizedManagementPayload(data.data || {})
      dashboard.value = normalized
      syncGroupDrafts(normalized.groups)
    } catch (error) {
      const status = error?.response?.status
      if (status && status !== 404) {
        throw error
      }
      await fetchFallbackData()
    }
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '加载作业管理失败')
  } finally {
    loading.value = false
  }
}

const createPendingDraftItem = (item = {}) => ({
  title: safeString(item.title, ''),
  content: safeString(item.content, ''),
  assignment_type: safeString(item.assignment_type, 'written'),
})

const createPendingDraftSubject = (subject = 'general', items = []) => ({
  subject: safeString(subject, 'general'),
  items: (items.length ? items : [createPendingDraftItem()]).map((item) => createPendingDraftItem(item)),
})

const openPendingConfirmation = (item) => {
  const subjects = toArray(item?.recognized_subjects).map((subject) =>
    createPendingDraftSubject(subject.subject, toArray(subject.items))
  )

  pendingConfirmDialog.submissionId = item?.submission_id || null
  pendingConfirmDialog.userId = item?.user_id || filters.user_id || null
  pendingConfirmDialog.date = filters.date
  pendingConfirmDialog.title = item?.title || '待确认作业'
  pendingConfirmDialog.imageUrls = toArray(item?.image_urls)
  pendingConfirmDialog.subjects = subjects.length ? subjects : [createPendingDraftSubject()]
  pendingConfirmDialog.visible = true
}

const closePendingConfirmation = () => {
  pendingConfirmDialog.visible = false
  pendingConfirmDialog.submissionId = null
  pendingConfirmDialog.userId = null
  pendingConfirmDialog.date = ''
  pendingConfirmDialog.title = ''
  pendingConfirmDialog.imageUrls = []
  pendingConfirmDialog.subjects = []
}

const addPendingSubject = () => {
  pendingConfirmDialog.subjects.push(createPendingDraftSubject())
}

const removePendingSubject = (subjectIndex) => {
  pendingConfirmDialog.subjects.splice(subjectIndex, 1)
  if (!pendingConfirmDialog.subjects.length) {
    pendingConfirmDialog.subjects.push(createPendingDraftSubject())
  }
}

const addPendingItem = (subjectIndex) => {
  pendingConfirmDialog.subjects[subjectIndex]?.items.push(createPendingDraftItem())
}

const removePendingItem = (subjectIndex, itemIndex) => {
  const items = pendingConfirmDialog.subjects[subjectIndex]?.items || []
  items.splice(itemIndex, 1)
  if (!items.length) {
    items.push(createPendingDraftItem())
  }
}

const normalizeDraftSubjects = (subjects = []) =>
  subjects
    .map((subject) => ({
      subject: safeString(subject.subject, 'general'),
      items: toArray(subject.items)
        .map((item) => ({
          title: safeString(item.title),
          content: safeString(item.content),
          assignment_type: safeString(item.assignment_type, 'written'),
        }))
        .filter((item) => item.title || item.content),
    }))
    .filter((subject) => subject.items.length)

const submitPendingConfirmation = async () => {
  const subjects = normalizeDraftSubjects(pendingConfirmDialog.subjects)

  if (!pendingConfirmDialog.submissionId || !pendingConfirmDialog.userId) {
    ElMessage.error('待确认记录缺少必要信息')
    return
  }
  if (!subjects.length) {
    ElMessage.warning('请至少保留一条确认后的作业')
    return
  }

  confirmingSubmissionId.value = pendingConfirmDialog.submissionId
  try {
    await api.post('/homework-ai/assignment-book/confirm', {
      submission_id: pendingConfirmDialog.submissionId,
      user_id: pendingConfirmDialog.userId,
      date: pendingConfirmDialog.date || filters.date,
      subjects,
    })
    ElMessage.success('已确认并替换今天的作业清单')
    closePendingConfirmation()
    await loadDashboard()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '确认失败')
  } finally {
    confirmingSubmissionId.value = null
  }
}

const openManualPlanDialog = () => {
  manualPlanDialog.userId = filters.user_id || auth.user?.id || null
  manualPlanDialog.date = filters.date
  manualPlanDialog.subjects = [createPendingDraftSubject()]
  manualPlanDialog.visible = true
}

const closeManualPlanDialog = () => {
  manualPlanDialog.visible = false
  manualPlanDialog.userId = null
  manualPlanDialog.date = ''
  manualPlanDialog.subjects = []
}

const addManualSubject = () => {
  manualPlanDialog.subjects.push(createPendingDraftSubject())
}

const removeManualSubject = (subjectIndex) => {
  manualPlanDialog.subjects.splice(subjectIndex, 1)
  if (!manualPlanDialog.subjects.length) {
    manualPlanDialog.subjects.push(createPendingDraftSubject())
  }
}

const addManualItem = (subjectIndex) => {
  manualPlanDialog.subjects[subjectIndex]?.items.push(createPendingDraftItem())
}

const removeManualItem = (subjectIndex, itemIndex) => {
  const items = manualPlanDialog.subjects[subjectIndex]?.items || []
  items.splice(itemIndex, 1)
  if (!items.length) {
    items.push(createPendingDraftItem())
  }
}

const submitManualPlan = async () => {
  const subjects = normalizeDraftSubjects(manualPlanDialog.subjects)
  if (!manualPlanDialog.userId) {
    ElMessage.error('缺少学生信息，暂时无法添加作业')
    return
  }
  if (!subjects.length) {
    ElMessage.warning('请至少添加一条作业')
    return
  }

  creatingManualPlan.value = true
  try {
    await api.post('/homework-ai/plans', {
      user_id: manualPlanDialog.userId,
      date: manualPlanDialog.date || filters.date,
      subjects,
    })
    ElMessage.success('作业已添加')
    closeManualPlanDialog()
    await loadDashboard()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '添加作业失败')
  } finally {
    creatingManualPlan.value = false
  }
}

const saveGroupMeta = async (group) => {
  const primaryPlan = groupPrimaryPlan(group)
  if (!primaryPlan) {
    ElMessage.info('这组作业暂时没有可编辑的计划项')
    return
  }

  const title = safeString(groupTitleDrafts[group.group_key], '')
  const subject = safeString(groupSubjectDrafts[group.group_key], '')
  if (!title) {
    ElMessage.warning('请输入作业名称')
    return
  }
  if (!subject) {
    ElMessage.warning('请选择学科')
    return
  }

  savingGroupKey.value = group.group_key
  try {
    await api.patch(`/homework-ai/plans/${primaryPlan.id}`, {
      subject,
      title,
      content: primaryPlan.content || '',
    })
    ElMessage.success('作业信息已更新')
    await loadDashboard()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '更新作业信息失败')
  } finally {
    savingGroupKey.value = null
  }
}

const deleteGroup = async (group) => {
  const primaryPlan = groupPrimaryPlan(group)
  if (!primaryPlan) {
    ElMessage.info('这组作业暂时没有可删除的计划项')
    return
  }

  try {
    await ElMessageBox.confirm('确认删除这组作业吗？删除后会从今日作业清单中移除。', '删除作业', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch (_) {
    return
  }

  deletingGroupKey.value = group.group_key
  try {
    await api.delete(`/homework-ai/plans/${primaryPlan.id}`)
    ElMessage.success('作业已删除')
    await loadDashboard()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '删除作业失败')
  } finally {
    deletingGroupKey.value = null
  }
}

const markGroupCompleted = async (group) => {
  const primaryPlan = groupPrimaryPlan(group)
  if (!primaryPlan) {
    ElMessage.info('这组作业暂时没有可手动完成的计划项')
    return
  }

  try {
    await ElMessageBox.confirm('确认把这组作业标记为已完成吗？', '手动完成作业', {
      confirmButtonText: '确认',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch (_) {
    return
  }

  completingGroupKey.value = group.group_key
  try {
    await api.post(`/homework-ai/plans/${primaryPlan.id}/complete`, {
      note: '家长手动标记完成',
    })
    ElMessage.success('已标记完成')
    await loadDashboard()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '手动完成失败')
  } finally {
    completingGroupKey.value = null
  }
}

const bindImageToPlan = async (group, plan, image) => {
  if (!image || !plan) return
  if (!image.submission_id && !image.submissionId) {
    ElMessage.warning('当前图片缺少可绑定的提交记录')
    return
  }

  try {
    await api.post(`/homework-ai/submissions/${image.submission_id}/attach-images`, {
      plan_id: plan.id,
      image_indices: [image.image_index],
    })
    ElMessage.success('已归类到对应作业项')
    draggingImage.value = null
    hoverPlanId.value = null
    await loadDashboard()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '归类失败')
  }
}

const removeGroupImage = async (group, image) => {
  if (!image?.submission_id && !image?.submissionId) {
    ElMessage.warning('当前图片缺少可删除的提交记录')
    return
  }

  const submissionId = image.submission_id || image.submissionId
  const imageIndex = Number.isInteger(image.image_index) ? image.image_index : null
  if (imageIndex === null) {
    ElMessage.warning('当前图片缺少可删除的图片索引')
    return
  }

  try {
    await ElMessageBox.confirm('确认删除这张图片吗？删除后会从这项作业里移除。', '删除图片', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch (_) {
    return
  }

  const imageKey = `${submissionId}-${imageIndex}`
  deletingImageKey.value = imageKey
  try {
    await api.delete(`/homework-ai/submissions/${submissionId}/images/${imageIndex}`)
    ElMessage.success('图片已删除')
    if (draggingImage.value && draggingImage.value.submission_id === submissionId && draggingImage.value.image_index === imageIndex) {
      draggingImage.value = null
      hoverPlanId.value = null
    }
    await loadDashboard()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '删除图片失败')
  } finally {
    deletingImageKey.value = ''
  }
}

const startDragImage = (image) => {
  draggingImage.value = image
}

const endDragImage = () => {
  draggingImage.value = null
  hoverPlanId.value = null
}

const openImagePreview = (group, index = 0) => {
  const images = previewImages(group)
  if (!images.length) return
  imageViewer.images = images
  imageViewer.index = Math.max(0, Math.min(index, images.length - 1))
  imageViewer.visible = true
}

const openImageUrls = (images = [], index = 0) => {
  const normalized = toArray(images)
    .map((item) => (typeof item === 'string' ? normalizeImageUrl(item) : normalizeImageUrl(item?.image_url)))
    .filter(Boolean)
  if (!normalized.length) return
  imageViewer.images = normalized
  imageViewer.index = Math.max(0, Math.min(index, normalized.length - 1))
  imageViewer.visible = true
}

const closeImagePreview = () => {
  imageViewer.visible = false
  imageViewer.images = []
  imageViewer.index = 0
}

const dropImageOnPlan = async (group, plan) => {
  if (!draggingImage.value) return
  await bindImageToPlan(group, plan, draggingImage.value)
}

const clickPlanForPickedImage = async (group, plan) => {
  if (!draggingImage.value) return
  await bindImageToPlan(group, plan, draggingImage.value)
}

const formatDateTime = (value) => safeString(value, '-').replace('T', ' ').slice(0, 19)

const submissionGradingResult = (submission = {}) => submission?.parsed_result?.grading_result || null

const submissionGradeSummary = (submission = {}) => submissionGradingResult(submission)?.grading || null

const submissionWrongQuestions = (submission = {}) => toArray(submissionGradingResult(submission)?.wrong_questions)

const submissionWrongQuestionCount = (submission = {}) => {
  const generatedIds = toArray(submission?.parsed_result?.generated_wrong_question_ids)
  if (generatedIds.length) return generatedIds.length
  return submissionWrongQuestions(submission).length
}

const gradeSubmission = async (submission) => {
  if (!submission?.id) return
  gradingSubmissionId.value = submission.id
  try {
    await api.post(`/homework-ai/submissions/${submission.id}/grade`, {
      note: '家长从作业管理页发起 AI 批改',
      grant_reward: !(submission.grading_status === 'graded' || submission.grading_status === 'reviewed'),
    })
    ElMessage.success('AI 批改完成')
    await loadDashboard()
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || 'AI 批改失败')
  } finally {
    gradingSubmissionId.value = null
  }
}

onMounted(async () => {
  if (isParent.value) {
    await loadStudents()
  }
  await loadDashboard()
})
</script>

<template>
  <div class="page-stack homework-page" v-loading="loading">
    <div class="management-hero" :class="{ 'student-hero': !isParent }">
      <div>
        <div class="management-hero__eyebrow">{{ isParent ? '作业管理' : '作业进度' }}</div>
        <h2 class="management-hero__title">
          {{ isParent ? '把今日作业、完成作业、AI 批改和错题收在同一页里' : '查看今天识别到的作业和已经上传的完成情况' }}
        </h2>
        <p class="management-hero__copy">
          {{ isParent
            ? '家长可以在这里按日期查看今日作业图、拖拽图片归类到具体作业项，手动改名、手动完成并发起 AI 批改。'
            : '学生端可以查看当天识别到的今日作业图、完成作业上传记录，以及已经生成的 AI 批改结果。' }}
        </p>
      </div>

      <div class="management-hero__stats">
        <div class="hero-chip">
          <span>{{ isParent ? '待确认' : '今日作业图' }}</span>
          <strong>{{ isParent ? pageSummary.pendingCount : studentSummary.assignmentBookCount }}</strong>
        </div>
        <div class="hero-chip">
          <span>{{ isParent ? '作业分组' : 'AI 批改' }}</span>
          <strong>{{ isParent ? pageSummary.planCount : studentSummary.gradedCount }}</strong>
        </div>
      </div>
    </div>

    <el-card class="review-panel">
      <template #header>{{ isParent ? '筛选' : '日期' }}</template>
      <el-form inline class="filter-bar">
        <el-form-item v-if="isParent" label="学生">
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
          <el-button @click="loadDashboard">刷新</el-button>
        </el-form-item>
        <el-form-item v-if="isParent">
          <el-button type="primary" plain @click="openManualPlanDialog">手动添加作业</el-button>
        </el-form-item>
        <el-form-item v-if="!isTodaySelected">
          <el-tag type="info">
            {{ isParent ? '当前查看历史日期，仅查看，不影响当天提交状态' : '当前查看历史日期' }}
          </el-tag>
        </el-form-item>
      </el-form>
    </el-card>

    <template v-if="isParent">
      <el-row :gutter="16">
        <el-col :xs="12" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">今日作业图</div>
            <div class="metric-value">{{ pageSummary.assignmentBookCount }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">待确认</div>
            <div class="metric-value">{{ pageSummary.pendingCount }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">AI 批改</div>
            <div class="metric-value">{{ pageSummary.gradedCount }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="12" :lg="6">
          <el-card class="summary-card">
            <div class="metric-label">AI 错题</div>
            <div class="metric-value">{{ pageSummary.wrongQuestionCount }}</div>
          </el-card>
        </el-col>
      </el-row>

      <el-row :gutter="16" class="management-dual-pane">
        <el-col :xs="24" :lg="14">
          <el-card class="management-section">
            <template #header>
              <div class="section-head">
                <div>
                  <div class="section-title">今天的作业图</div>
                  <div class="section-subtitle">保留当天上传的原始作业本图片，方便和待确认作业并排查看。</div>
                </div>
              </div>
            </template>

            <el-empty v-if="!assignmentBooks.length" description="今天还没有识别到作业图" />
            <div v-else class="assignment-book-stack">
              <el-card
                v-for="(book, index) in assignmentBooks"
                :key="book.submission_id || index"
                shadow="never"
                class="assignment-book-card"
              >
                <div class="assignment-book-card__header">
                  <div>
                    <div class="assignment-book-card__title">{{ book.title || `今日作业图 ${index + 1}` }}</div>
                    <div class="assignment-book-card__meta">{{ book.student_name || '小熊' }} · {{ formatDateTime(book.created_at) }}</div>
                  </div>
                  <el-tag :type="book.confirmed ? 'success' : 'warning'">{{ book.status_label || (book.confirmed ? '已入今日作业' : '待确认') }}</el-tag>
                </div>

                <div v-if="book.linked_plans?.length" class="assignment-book-card__tags">
                  <el-tag v-for="plan in book.linked_plans" :key="`${book.submission_id}-${plan.id}`" size="small" effect="plain">
                    {{ displaySubjectLabel(plan.subject_label || plan.subject, '综合') }} · {{ plan.title || '未命名作业' }}
                  </el-tag>
                </div>
                <div v-else-if="book.recognized_subjects?.length" class="assignment-book-card__tags">
                  <el-tag v-for="subject in book.recognized_subjects" :key="`${book.submission_id}-${subject.subject}`" size="small" type="info" effect="plain">
                    {{ displaySubjectLabel(subject.subject_label || subject.subject, '综合') }}{{ subject.items?.length ? ` · ${subject.items.length} 项` : '' }}
                  </el-tag>
                </div>

                <div class="assignment-book-card__images">
                  <button
                    v-for="(imageUrl, imageIndex) in book.image_urls"
                    :key="`${book.submission_id}-${imageIndex}`"
                    type="button"
                    class="assignment-book-card__thumb"
                    @click="openImageUrls(book.image_urls, imageIndex)"
                  >
                    <img :src="imageUrl" alt="今日作业图片" />
                  </button>
                </div>
              </el-card>
            </div>
          </el-card>
        </el-col>

        <el-col :xs="24" :lg="10">
          <el-card class="management-section">
            <template #header>
              <div class="section-head">
                <div>
                  <div class="section-title">待确认</div>
                  <div class="section-subtitle">先处理 AI 识别出来但还没进入正式今日作业清单的内容。</div>
                </div>
              </div>
            </template>

            <el-empty v-if="!dashboard.pendingConfirmations.length" description="当前没有待确认内容" />
            <div v-else class="stack-list">
              <el-card
                v-for="(item, index) in dashboard.pendingConfirmations"
                :key="item.submission_id || index"
                shadow="never"
                class="management-item"
                @click="openPendingConfirmation(item)"
              >
                <div class="management-item__title">{{ item.title || item.subject || `待确认内容 ${index + 1}` }}</div>
                <div class="management-item__meta">{{ item.reason || item.description || 'AI 识别后等待家长确认' }}</div>
                <div v-if="item.recognized_subjects?.length" class="assignment-book-card__tags">
                  <el-tag v-for="subject in item.recognized_subjects" :key="`${item.submission_id}-${subject.subject}`" size="small" type="warning" effect="plain">
                    {{ displaySubjectLabel(subject.subject_label || subject.subject, '综合') }}{{ subject.items?.length ? ` · ${subject.items.length} 项` : '' }}
                  </el-tag>
                </div>
                <div class="management-item__actions">
                  <el-button size="small" type="primary" plain @click.stop="openPendingConfirmation(item)">
                    确认并替换
                  </el-button>
                </div>
              </el-card>
            </div>
          </el-card>
        </el-col>
      </el-row>
    </template>

    <template v-else>
      <el-row :gutter="16">
        <el-col :xs="12" :sm="12" :lg="12">
          <el-card class="summary-card">
            <div class="metric-label">今日作业图</div>
            <div class="metric-value">{{ studentSummary.assignmentBookCount }}</div>
          </el-card>
        </el-col>
        <el-col :xs="12" :sm="12" :lg="12">
          <el-card class="summary-card">
            <div class="metric-label">上传记录</div>
            <div class="metric-value">{{ studentSummary.uploadCount }}</div>
          </el-card>
        </el-col>
      </el-row>

      <el-card class="management-section">
        <template #header>
          <div class="section-head">
            <div>
              <div class="section-title">今天的作业图</div>
              <div class="section-subtitle">这里会显示当天识别到的作业本原图，方便核对今日作业。</div>
            </div>
          </div>
        </template>

        <el-empty v-if="!assignmentBooks.length" description="今天还没有识别到作业图" />
        <div v-else class="assignment-book-stack">
          <el-card
            v-for="(book, index) in assignmentBooks"
            :key="book.submission_id || index"
            shadow="never"
            class="assignment-book-card"
          >
            <div class="assignment-book-card__header">
              <div>
                <div class="assignment-book-card__title">{{ book.title || `今日作业图 ${index + 1}` }}</div>
                <div class="assignment-book-card__meta">{{ formatDateTime(book.created_at) }}</div>
              </div>
              <el-tag :type="book.confirmed ? 'success' : 'warning'">{{ book.status_label || (book.confirmed ? '已入今日作业' : '待确认') }}</el-tag>
            </div>

            <div v-if="book.linked_plans?.length" class="assignment-book-card__tags">
              <el-tag v-for="plan in book.linked_plans" :key="`${book.submission_id}-${plan.id}`" size="small" effect="plain">
                {{ displaySubjectLabel(plan.subject_label || plan.subject, '综合') }} · {{ plan.title || '未命名作业' }}
              </el-tag>
            </div>

            <div class="assignment-book-card__images">
              <button
                v-for="(imageUrl, imageIndex) in book.image_urls"
                :key="`${book.submission_id}-${imageIndex}`"
                type="button"
                class="assignment-book-card__thumb"
                @click="openImageUrls(book.image_urls, imageIndex)"
              >
                <img :src="imageUrl" alt="今日作业图片" />
              </button>
            </div>
          </el-card>
        </div>
      </el-card>

      <el-card v-if="gradedSubmissions.length" class="management-section">
        <template #header>
          <div class="section-head">
            <div>
              <div class="section-title">最近 AI 批改结果</div>
              <div class="section-subtitle">这里会优先展示已经完成批改的作业，方便学生直接查看结果。</div>
            </div>
          </div>
        </template>

        <div class="submission-review-list__grid">
          <el-card
            v-for="submission in gradedSubmissions"
            :key="`student-graded-${submission.id}`"
            shadow="never"
            class="submission-review-card"
          >
            <div class="submission-review-card__header">
              <div>
                <div class="submission-review-card__title">{{ submission.plan_title || submission.subject || '已批改作业' }}</div>
                <div class="submission-review-card__meta">{{ formatDateTime(submission.created_at) }}</div>
              </div>
              <div class="submission-review-card__tags">
                <el-tag size="small" :type="submissionStatusTone(submission)">{{ formatSubmissionStatus(submission) }}</el-tag>
                <el-tag v-if="submission.score !== null && submission.score !== undefined" size="small" type="danger">
                  {{ submission.score }} 分
                </el-tag>
              </div>
            </div>

            <div v-if="submissionGradeSummary(submission)" class="submission-review-card__stats">
              <span>总分 {{ submissionGradeSummary(submission).score }}</span>
              <span>{{ submissionGradeSummary(submission).correct_count }}/{{ submissionGradeSummary(submission).total_questions }} 正确</span>
              <span>错题 {{ submissionGradeSummary(submission).wrong_count }}</span>
            </div>

            <div class="submission-review-card__feedback">
              {{ submission.feedback || submissionStatusHint(submission) }}
            </div>

            <div v-if="submissionWrongQuestions(submission).length" class="submission-review-card__question-list">
              <div
                v-for="(question, questionIndex) in submissionWrongQuestions(submission)"
                :key="`${submission.id}-student-${questionIndex}`"
                class="submission-review-card__question"
              >
                <div class="submission-review-card__question-index">
                  {{ question.question_number || `第${questionIndex + 1}题` }}
                </div>
                <div class="submission-review-card__question-title">{{ question.question_text || 'AI 识别到一道错题' }}</div>
                <div class="submission-review-card__question-answer">学生答案：{{ question.student_answer || '-' }}</div>
                <div class="submission-review-card__question-answer">正确答案：{{ question.correct_answer || '-' }}</div>
              </div>
            </div>
          </el-card>
        </div>
      </el-card>
    </template>

    <el-card class="management-section">
      <template #header>
        <div class="section-head">
          <div>
            <div class="section-title">作业管理</div>
              <div class="section-subtitle">
              {{ isParent
                ? '先看今日作业图，再把完成作业图片归类到具体作业项，也可以直接从这里发起 AI 批改。'
                : '学生端只保留查看、放大和核对上传结果，方便确认当天作业进度。' }}
            </div>
          </div>
        </div>
      </template>

      <el-empty v-if="!homeworkSubjectSections.length" :description="isParent ? '这一天还没有作业分组' : '今天还没有识别到作业'" />
      <div v-else class="homework-board">
        <el-card
          v-for="section in homeworkSubjectSections"
          :key="section.subject"
          shadow="never"
          class="homework-subject"
        >
          <div class="homework-subject__header">
            <div>
              <div class="homework-subject__title">{{ section.label }}</div>
              <div class="homework-subject__meta">
                {{ section.planCount }} 项作业 · {{ section.imageCount }} 张图片
                <span v-if="section.submissionCount"> · {{ section.submissionCount }} 份提交</span>
              </div>
            </div>
            <div class="homework-subject__badges">
              <el-tag size="small" effect="plain">{{ section.groups.length }} 条记录</el-tag>
              <el-tag v-if="section.completedCount" size="small" type="success" effect="plain">
                {{ section.completedCount }} 条已完成
              </el-tag>
            </div>
          </div>

          <div class="homework-subject__list">
            <div
              v-for="group in section.groups"
              :key="group.group_key"
              class="homework-entry"
              :class="{ 'is-dropping': isParent && hoverPlanId && group.plan_ids.includes(hoverPlanId) }"
            >
              <div class="homework-entry__head">
                <div class="homework-entry__copy">
                  <div class="homework-entry__title">{{ displayGroupTitle(group) }}</div>
                  <div class="homework-entry__meta">{{ compactGroupMeta(group) }}</div>
                </div>
                <div class="homework-entry__actions">
                  <el-tag size="small" :type="groupStatusTone(group)">{{ groupStatusText(group) }}</el-tag>
                  <el-button
                    v-if="isParent && group.plans.length"
                    size="small"
                    type="success"
                    plain
                    :loading="completingGroupKey === group.group_key"
                    @click="markGroupCompleted(group)"
                  >
                    手动完成
                  </el-button>
                  <el-button
                    v-if="isParent && group.plans.length"
                    size="small"
                    type="danger"
                    plain
                    :loading="deletingGroupKey === group.group_key"
                    @click="deleteGroup(group)"
                  >
                    删除
                  </el-button>
                </div>
              </div>

              <div v-if="isParent && group.plans.length" class="homework-entry__toolbar">
                <el-select
                  v-model="groupSubjectDrafts[group.group_key]"
                  class="homework-group__subject-input"
                  size="small"
                  placeholder="选择学科"
                >
                  <el-option v-for="option in subjectOptions" :key="option.value" :label="option.label" :value="option.value" />
                </el-select>
                <el-input
                  v-model="groupTitleDrafts[group.group_key]"
                  class="homework-group__name-input"
                  size="small"
                  placeholder="编辑作业名称"
                />
                <el-button
                  size="small"
                  type="primary"
                  :loading="savingGroupKey === group.group_key"
                  @click="saveGroupMeta(group)"
                >
                  保存
                </el-button>
              </div>

              <div v-if="group.plans.length" class="homework-plan-chip-list">
                <button
                  v-for="plan in group.plans"
                  :key="plan.id"
                  type="button"
                  class="homework-plan-chip"
                  :class="{ 'is-drop-target': isParent && draggingImage && hoverPlanId === plan.id }"
                  @dragenter.prevent="isParent && (hoverPlanId = plan.id)"
                  @dragleave="isParent && (hoverPlanId = hoverPlanId === plan.id ? null : hoverPlanId)"
                  @dragover.prevent="isParent"
                  @drop.prevent="isParent && dropImageOnPlan(group, plan)"
                  @click="isParent && clickPlanForPickedImage(group, plan)"
                >
                  <span class="homework-plan-chip__title">{{ plan.title || '未命名作业' }}</span>
                  <span class="homework-plan-chip__meta">{{ formatPlanStatus(plan.status) }}</span>
                </button>
              </div>

              <div class="homework-entry__body">
                <div class="homework-image-grid">
                  <div
                    v-for="(image, index) in groupImages(group)"
                    :key="`${group.group_key}-${image.submission_id || 's'}-${image.image_index ?? index}`"
                    class="homework-image-grid__item"
                    :class="{
                      'is-active': isParent && draggingImage && draggingImage.submission_id === image.submission_id && draggingImage.image_index === image.image_index,
                      'is-draggable': isParent,
                      'is-static': !isParent,
                    }"
                    :draggable="isParent"
                    @dragstart="isParent && startDragImage(image)"
                    @dragend="isParent && endDragImage()"
                    @click="isParent ? startDragImage(image) : openImagePreview(group, index)"
                  >
                    <el-image
                      :src="image.image_url"
                      fit="cover"
                      class="homework-image-grid__thumb"
                    >
                      <template #error>
                        <div class="image-strip__fallback">
                          <div class="image-strip__fallback-title">图片无法预览</div>
                          <a class="image-strip__fallback-link" :href="image.image_url" target="_blank" rel="noreferrer">打开原图</a>
                        </div>
                      </template>
                    </el-image>
                    <div class="homework-image-grid__actions">
                      <el-button
                        size="small"
                        circle
                        :icon="ZoomIn"
                        class="homework-image-grid__icon-button homework-image-grid__preview"
                        aria-label="放大图片"
                        title="放大图片"
                        @click.stop="openImagePreview(group, index)"
                      >
                        放大
                      </el-button>
                      <el-button
                        v-if="isParent"
                        size="small"
                        circle
                        :icon="Delete"
                        class="homework-image-grid__icon-button homework-image-grid__delete"
                        aria-label="删除图片"
                        title="删除图片"
                        :loading="deletingImageKey === `${image.submission_id || image.submissionId}-${image.image_index}`"
                        @click.stop="removeGroupImage(group, image)"
                      >
                        删除
                      </el-button>
                    </div>
                  </div>
                </div>

                <div v-if="group.submissions.length" class="submission-review-list homework-entry__reviews">
                  <div class="submission-review-list__head">
                    <div class="submission-review-list__title">AI 批改与提交记录</div>
                    <div class="submission-review-list__hint">完成登记后可在这里发起批改并查看错题。</div>
                  </div>

                  <div class="submission-review-list__grid">
                    <el-card
                      v-for="submission in group.submissions"
                      :key="submission.id"
                      shadow="never"
                      class="submission-review-card"
                    >
                      <div class="submission-review-card__header">
                        <div>
                          <div class="submission-review-card__title">{{ submission.plan_title || displayGroupTitle(group) }}</div>
                          <div class="submission-review-card__meta">{{ formatDateTime(submission.created_at) }}</div>
                        </div>
                        <div class="submission-review-card__tags">
                          <el-tag size="small" :type="submissionStatusTone(submission)">{{ formatSubmissionStatus(submission) }}</el-tag>
                          <el-tag v-if="submission.score !== null && submission.score !== undefined" size="small" type="danger">
                            {{ submission.score }} 分
                          </el-tag>
                        </div>
                      </div>

                      <div v-if="submissionGradeSummary(submission)" class="submission-review-card__stats">
                        <span>总分 {{ submissionGradeSummary(submission).score }}</span>
                        <span>{{ submissionGradeSummary(submission).correct_count }}/{{ submissionGradeSummary(submission).total_questions }} 正确</span>
                        <span>错题 {{ submissionGradeSummary(submission).wrong_count }}</span>
                      </div>

                      <div class="submission-review-card__feedback">
                        {{ submission.feedback || submissionStatusHint(submission) }}
                      </div>

                      <div v-if="submissionWrongQuestions(submission).length" class="submission-review-card__question-list">
                        <div
                          v-for="(question, questionIndex) in submissionWrongQuestions(submission)"
                          :key="`${submission.id}-${questionIndex}`"
                          class="submission-review-card__question"
                        >
                          <div class="submission-review-card__question-index">
                            {{ question.question_number || `第${questionIndex + 1}题` }}
                          </div>
                          <div class="submission-review-card__question-title">{{ question.question_text || 'AI 识别到一道错题' }}</div>
                          <div class="submission-review-card__question-answer">学生答案：{{ question.student_answer || '-' }}</div>
                          <div class="submission-review-card__question-answer">正确答案：{{ question.correct_answer || '-' }}</div>
                          <div class="submission-review-card__question-analysis">{{ question.analysis || '暂无分析' }}</div>
                        </div>
                      </div>

                      <div v-if="submissionWrongQuestionCount(submission)" class="submission-review-card__wrong">
                        已整理 {{ submissionWrongQuestionCount(submission) }} 道错题，可在下方错题区查看。
                      </div>

                      <div v-if="isParent" class="submission-review-card__actions">
                        <el-button
                          size="small"
                          type="primary"
                          plain
                          :loading="gradingSubmissionId === submission.id"
                          @click="gradeSubmission(submission)"
                        >
                          {{ submission.grading_status === 'graded' || submission.grading_status === 'reviewed' ? '重新 AI 批改' : '开始 AI 批改' }}
                        </el-button>
                      </div>
                    </el-card>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </el-card>
      </div>
    </el-card>

    <el-card v-if="isParent" class="management-section">
      <template #header>
        <div class="section-head">
          <div>
            <div class="section-title">AI 整理错题</div>
            <div class="section-subtitle">保留题目、答案和分析，方便后续复习。</div>
          </div>
        </div>
      </template>

      <el-empty v-if="!dashboard.wrongQuestions.length" description="今天还没有整理出的错题" />
      <div v-else class="wrong-grid">
        <el-card v-for="question in dashboard.wrongQuestions" :key="question.id" shadow="never" class="wrong-card">
          <div class="wrong-card__subject">{{ displaySubjectLabel(question.subject, '综合') }}</div>
          <div class="wrong-card__title">{{ question.question_text || '未命名错题' }}</div>
          <div class="wrong-card__answer">学生答案：{{ question.wrong_answer || '-' }}</div>
          <div class="wrong-card__answer">正确答案：{{ question.answer || '-' }}</div>
          <div class="wrong-card__analysis">{{ question.analysis || '暂无分析' }}</div>
        </el-card>
      </div>
    </el-card>
    <el-dialog
      v-model="pendingConfirmDialog.visible"
      title="确认并替换今日作业"
      width="760px"
      class="pending-confirm-dialog"
      destroy-on-close
    >
      <div class="pending-confirm-dialog__intro">
        <div class="pending-confirm-dialog__title">{{ pendingConfirmDialog.title || '待确认作业' }}</div>
        <div class="pending-confirm-dialog__meta">确认后会直接覆盖当天现有的今日作业清单。</div>
      </div>

      <div v-if="pendingConfirmDialog.imageUrls.length" class="assignment-book-card__images pending-confirm-dialog__images">
        <button
          v-for="(imageUrl, imageIndex) in pendingConfirmDialog.imageUrls"
          :key="`confirm-${imageIndex}`"
          type="button"
          class="assignment-book-card__thumb"
          @click="openImageUrls(pendingConfirmDialog.imageUrls, imageIndex)"
        >
          <img :src="imageUrl" alt="待确认作业图" />
        </button>
      </div>

      <div class="pending-confirm-dialog__subjects">
        <div
          v-for="(subject, subjectIndex) in pendingConfirmDialog.subjects"
          :key="`subject-${subjectIndex}`"
          class="pending-confirm-dialog__subject-card"
        >
          <div class="pending-confirm-dialog__subject-head">
            <el-select v-model="subject.subject" class="pending-confirm-dialog__subject-select">
              <el-option v-for="option in subjectOptions" :key="option.value" :label="option.label" :value="option.value" />
            </el-select>
            <el-button text type="danger" @click="removePendingSubject(subjectIndex)">删除学科</el-button>
          </div>

          <div
            v-for="(item, itemIndex) in subject.items"
            :key="`subject-${subjectIndex}-item-${itemIndex}`"
            class="pending-confirm-dialog__item-row"
          >
            <el-input v-model="item.title" placeholder="作业名，如：预习《我的奇思妙想》" />
            <el-input v-model="item.content" placeholder="补充说明，可留空" />
            <el-button text type="danger" @click="removePendingItem(subjectIndex, itemIndex)">删除</el-button>
          </div>

          <el-button text type="primary" @click="addPendingItem(subjectIndex)">+ 添加一项作业</el-button>
        </div>
      </div>
      <el-button text type="primary" @click="addPendingSubject">+ 添加学科</el-button>

      <template #footer>
        <div class="pending-confirm-dialog__footer">
          <el-button @click="closePendingConfirmation">取消</el-button>
          <el-button
            type="primary"
            :loading="confirmingSubmissionId === pendingConfirmDialog.submissionId"
            @click="submitPendingConfirmation"
          >
            确认并替换今日作业
          </el-button>
        </div>
      </template>
    </el-dialog>
    <el-dialog
      v-model="manualPlanDialog.visible"
      title="手动添加今日作业"
      width="760px"
      class="pending-confirm-dialog"
      destroy-on-close
    >
      <div class="pending-confirm-dialog__intro">
        <div class="pending-confirm-dialog__title">补充 AI 没识别出来的作业</div>
        <div class="pending-confirm-dialog__meta">保存后会直接进入当天正式作业清单。</div>
      </div>

      <div class="pending-confirm-dialog__subjects">
        <div
          v-for="(subject, subjectIndex) in manualPlanDialog.subjects"
          :key="`manual-subject-${subjectIndex}`"
          class="pending-confirm-dialog__subject-card"
        >
          <div class="pending-confirm-dialog__subject-head">
            <el-select v-model="subject.subject" class="pending-confirm-dialog__subject-select">
              <el-option v-for="option in subjectOptions" :key="option.value" :label="option.label" :value="option.value" />
            </el-select>
            <el-button text type="danger" @click="removeManualSubject(subjectIndex)">删除学科</el-button>
          </div>

          <div
            v-for="(item, itemIndex) in subject.items"
            :key="`manual-subject-${subjectIndex}-item-${itemIndex}`"
            class="pending-confirm-dialog__item-row"
          >
            <el-input v-model="item.title" placeholder="作业名，如：订签M2U2" />
            <el-input v-model="item.content" placeholder="补充说明，可留空" />
            <el-button text type="danger" @click="removeManualItem(subjectIndex, itemIndex)">删除</el-button>
          </div>

          <el-button text type="primary" @click="addManualItem(subjectIndex)">+ 添加一项作业</el-button>
        </div>
      </div>
      <el-button text type="primary" @click="addManualSubject">+ 添加学科</el-button>

      <template #footer>
        <div class="pending-confirm-dialog__footer">
          <el-button @click="closeManualPlanDialog">取消</el-button>
          <el-button
            type="primary"
            :loading="creatingManualPlan"
            @click="submitManualPlan"
          >
            保存到今日作业
          </el-button>
        </div>
      </template>
    </el-dialog>
    <ElImageViewer
      v-if="imageViewer.visible"
      :url-list="imageViewer.images"
      :initial-index="imageViewer.index"
      @close="closeImagePreview"
    />
  </div>
</template>
