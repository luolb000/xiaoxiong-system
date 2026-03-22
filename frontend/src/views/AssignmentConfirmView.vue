<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import api from '../lib/api'
import { useAssignmentAiStore } from '../stores/assignmentAi'

const SUBJECT_OPTIONS = [
  { label: '语文', value: 'chinese' },
  { label: '数学', value: 'math' },
  { label: '英语', value: 'english' },
]

const route = useRoute()
const router = useRouter()
const assignmentAi = useAssignmentAiStore()
const loading = ref(false)
const form = reactive({ submission_id: null, user_id: null, date: new Date().toISOString().split('T')[0], subjects: [] })

const normalizeSubjects = (subjects) => {
  if (!Array.isArray(subjects)) return []
  return subjects.map(group => ({
    subject: group.subject || 'math',
    items: Array.isArray(group.items) && group.items.length
      ? group.items.map(item => ({
          title: item.title || '',
          content: item.content || '',
          assignment_type: item.assignment_type || 'written',
        }))
      : [{ title: '', content: '', assignment_type: 'written' }]
  }))
}

const addDefaultSubjects = () => {
  if (!form.subjects.length) {
    const parsed = assignmentAi.lastAnalysis?.analysis_result?.subjects
    if (Array.isArray(parsed) && parsed.length) {
      form.subjects = normalizeSubjects(JSON.parse(JSON.stringify(parsed)))
      return
    }
    form.subjects = normalizeSubjects([
      { subject: 'chinese', items: [{ title: '语文作业', content: '', assignment_type: 'written' }] },
      { subject: 'math', items: [{ title: '数学作业', content: '', assignment_type: 'written' }] },
      { subject: 'english', items: [{ title: '英语作业', content: '', assignment_type: 'written' }] },
    ])
  }
}

const addSubjectGroup = () => {
  form.subjects.push({ subject: 'math', items: [{ title: '', content: '', assignment_type: 'written' }] })
}

const removeSubjectGroup = (index) => {
  form.subjects.splice(index, 1)
}

const addItem = (group) => {
  group.items.push({ title: '', content: '', assignment_type: 'written' })
}

const removeItem = (group, idx) => {
  group.items.splice(idx, 1)
}

const buildPayload = () => ({
  submission_id: form.submission_id,
  user_id: form.user_id,
  date: form.date,
  subjects: form.subjects
    .map(group => ({
      subject: group.subject,
      items: (group.items || [])
        .map(item => ({
          title: String(item.title || '').trim(),
          content: String(item.content || '').trim(),
          assignment_type: item.assignment_type || 'written',
        }))
        .filter(item => item.title || item.content)
    }))
    .filter(group => group.items.length > 0)
})

const confirmPlan = async () => {
  const payload = buildPayload()
  if (!payload.subjects.length) {
    return ElMessage.warning('至少保留一条作业项再确认')
  }

  loading.value = true
  try {
    const { data } = await api.post('/homework-ai/assignment-book/confirm', payload)
    assignmentAi.setPlans(data.data.plans || [])
    ElMessage.success(data.data.message || '确认成功')
    router.push({ path: '/assignment-submit', query: { user_id: form.user_id } })
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '确认失败')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  form.submission_id = Number(route.query.submission_id) || assignmentAi.lastAnalysis?.submission_id || null
  form.user_id = Number(route.query.user_id) || assignmentAi.lastAnalysis?.student?.id || null
  addDefaultSubjects()
})
</script>

<template>
  <div class="page-stack">
    <el-card>
      <template #header>确认今日作业清单</template>
      <el-alert title="这一步用于家长确认 AI 识别结果。现在支持增删科目、增删作业项，再确认生成当天正式清单。" type="info" show-icon :closable="false" style="margin-bottom: 16px;" />
      <el-form label-position="top">
        <el-form-item label="日期"><el-input v-model="form.date" /></el-form-item>

        <div v-for="(group, groupIndex) in form.subjects" :key="`${group.subject}-${groupIndex}`" class="subject-block" style="margin-bottom: 16px; padding: 16px; border: 1px solid var(--el-border-color); border-radius: 12px;">
          <el-space alignment="center" wrap style="margin-bottom: 12px; width: 100%; justify-content: space-between;">
            <el-select v-model="group.subject" style="width: 160px">
              <el-option v-for="option in SUBJECT_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
            </el-select>
            <el-button type="danger" plain @click="removeSubjectGroup(groupIndex)">删除这一科</el-button>
          </el-space>

          <div v-for="(item, idx) in group.items" :key="idx" class="page-stack" style="margin-bottom: 12px; padding: 12px; background: var(--el-fill-color-light); border-radius: 10px;">
            <el-input v-model="item.title" placeholder="作业标题，例如：口算练习" />
            <el-input v-model="item.content" type="textarea" :rows="2" placeholder="作业内容" />
            <el-space>
              <el-select v-model="item.assignment_type" style="width: 160px">
                <el-option label="书面作业" value="written" />
              </el-select>
              <el-button type="danger" plain @click="removeItem(group, idx)">删除这一项</el-button>
            </el-space>
          </div>

          <el-button plain @click="addItem(group)">+ 新增作业项</el-button>
        </div>

        <el-button plain style="margin-bottom: 16px;" @click="addSubjectGroup">+ 新增科目</el-button>

        <el-space>
          <el-button @click="router.push('/assignment-book')">返回识别页</el-button>
          <el-button type="primary" :loading="loading" @click="confirmPlan">确认今日作业</el-button>
        </el-space>
      </el-form>
    </el-card>
  </div>
</template>
