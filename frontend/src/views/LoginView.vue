<script setup>
import { computed, reactive, ref, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()
const loading = ref(false)
const mode = ref('parent')
const presets = {
  parent: {
    username: 'parent',
    password: '123456',
    title: '家长登录',
    subtitle: '先看待确认作业、提交复核和 AI 批改摘要。',
  },
  student: {
    username: 'xiaoxiong',
    password: '123456',
    title: '小熊登录',
    subtitle: '先提交今天任务，再去推进奖励和成就副本。',
  },
}

const form = reactive({ username: presets.parent.username, password: presets.parent.password })

const activePreset = computed(() => presets[mode.value])

const switchMode = (nextMode) => {
  mode.value = nextMode
  form.username = presets[nextMode].username
  form.password = presets[nextMode].password
}

const handleLogin = async () => {
  loading.value = true
  try {
    const user = await auth.login(form)
    ElMessage.success('登录成功')
    router.push(user.role === 'parent' || user.role === 'admin' ? '/homework' : '/tasks')
  } catch (error) {
    ElMessage.error(error?.response?.data?.error || '登录失败')
  } finally {
    loading.value = false
  }
}

watchEffect(() => {
  if (typeof document !== 'undefined') {
    document.title = `小熊学习成长计划 - ${mode.value === 'parent' ? '家长端登录' : '学生端登录'}`
  }
})
</script>

<template>
  <div class="login-page">
    <div class="login-scene">
      <div class="login-story">
        <div class="login-badge">家长优先入口</div>
        <h1 class="login-hero">小熊今天的作业、完成情况和 AI 整理结果，都从这里汇总。</h1>
        <p class="login-copy">
          家长端优先进入作业管理和今日复核。学生端则专注于提交任务、推进积分和副本成长。
        </p>
        <div class="login-preview">
          <div class="login-preview__card">
            <div class="login-preview__label">家长端</div>
            <div class="login-preview__value">确认作业 / 查看完成 / AI 错题</div>
          </div>
          <div class="login-preview__card">
            <div class="login-preview__label">学生端</div>
            <div class="login-preview__value">提交复核 / 赚积分 / 打 Boss</div>
          </div>
        </div>
      </div>

      <el-card class="login-card">
        <template #header>
          <div class="login-card__header">
            <div>
              <div class="login-title">{{ activePreset.title }}</div>
              <div class="login-subtitle">{{ activePreset.subtitle }}</div>
            </div>
          </div>
        </template>

        <div class="login-toggle">
          <button
            type="button"
            class="login-toggle__button"
            :class="{ 'is-active': mode === 'parent' }"
            @click="switchMode('parent')"
          >
            家长入口
          </button>
          <button
            type="button"
            class="login-toggle__button"
            :class="{ 'is-active': mode === 'student' }"
            @click="switchMode('student')"
          >
            小熊入口
          </button>
        </div>

        <div class="login-helper">
          默认测试账号：{{ activePreset.username }} / {{ activePreset.password }}
        </div>

        <el-form @submit.prevent="handleLogin" label-position="top">
          <el-form-item label="用户名">
            <el-input v-model="form.username" placeholder="请输入用户名" />
          </el-form-item>
          <el-form-item label="密码">
            <el-input
              v-model="form.password"
              type="password"
              show-password
              placeholder="请输入密码"
              @keyup.enter="handleLogin"
            />
          </el-form-item>
          <el-button type="primary" :loading="loading" class="full-width login-submit" @click="handleLogin">
            进入{{ mode === 'parent' ? '家长后台' : '学生训练营' }}
          </el-button>
        </el-form>
      </el-card>
    </div>
  </div>
</template>
