<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import api from '../lib/api'
import { useAuthStore } from '../stores/auth'
import { useAssignmentAiStore } from '../stores/assignmentAi'

const router = useRouter()
const auth = useAuthStore()
const assignmentAi = useAssignmentAiStore()
const loading = ref(false)
const students = ref([])
const analysisResult = ref(assignmentAi.lastAnalysis)
const form = reactive({ user_id: null, image_urls_text: '', note: '' })

const isParent = computed(() => auth.user?.role === 'parent' || auth.user?.role === 'admin')

const loadStudents = async () => {
  if (!isParent.value) return
  const { data } = await api.get('/auth/students')
  students.value = data.data.students || []
  if (!form.user_id && analysisResult.value?.student?.id) form.user_id = analysisResult.value.student.id
  if (!form.user_id && students.value.length) form.user_id = students.value[0].id
}

const analyze = async () => {
  loading.value = true
  try {
    const image_urls = form.image_urls_text.split('\n').map(v => v.trim()).filter(Boolean)
    const { data } = await api.post('/homework-ai/assignment-book/analyze', {
      user_id: form.user_id,
      image_urls,
      note: form.note,
    })
    analysisResult.value = data.data
    assignmentAi.setAnalysis(data.data)
    ElMessage.success(data.data.message || '识别成功')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '识别失败')
  } finally {
    loading.value = false
  }
}

const goConfirm = () => {
  if (!analysisResult.value) return
  router.push({ path: '/assignment-confirm', query: { submission_id: analysisResult.value.submission_id, user_id: analysisResult.value.student.id } })
}

onMounted(loadStudents)
</script>

<template>
  <div class="page-stack">
    <el-alert title="V1 先用图片 URL / 路径模拟上传，后面再接真实文件上传。" type="info" show-icon :closable="false" />
    <el-card>
      <template #header>作业本识别</template>
      <el-form label-position="top">
        <el-form-item v-if="isParent" label="学生">
          <el-select v-model="form.user_id" placeholder="选择学生" style="width: 240px">
            <el-option v-for="student in students" :key="student.id" :label="student.nickname || student.username" :value="student.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="图片 URL / 路径（每行一个）">
          <el-input v-model="form.image_urls_text" type="textarea" :rows="5" placeholder="例如：/uploads/book-1.jpg" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.note" placeholder="可选备注" />
        </el-form-item>
        <el-space>
          <el-button type="primary" :loading="loading" @click="analyze">开始识别</el-button>
          <el-button v-if="analysisResult" @click="goConfirm">继续确认</el-button>
        </el-space>
      </el-form>
    </el-card>

    <el-card v-if="analysisResult">
      <template #header>识别结果预览</template>
      <div class="metric-label">学生：{{ analysisResult.student?.nickname || analysisResult.student?.username }}</div>
      <pre class="json-preview">{{ JSON.stringify(analysisResult.analysis_result, null, 2) }}</pre>
      <el-button type="success" @click="goConfirm">去确认今日作业</el-button>
    </el-card>
  </div>
</template>
