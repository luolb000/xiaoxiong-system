import { defineStore } from 'pinia'
import api from '../lib/api'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem('xiaoxiong_token') || '',
    user: JSON.parse(localStorage.getItem('xiaoxiong_user') || 'null'),
  }),
  actions: {
    async login(payload) {
      const { data } = await api.post('/auth/login', payload)
      this.token = data.data.token
      this.user = data.data
      localStorage.setItem('xiaoxiong_token', this.token)
      localStorage.setItem('xiaoxiong_user', JSON.stringify(this.user))
      return data.data
    },
    async fetchMe() {
      if (!this.token) return null
      const { data } = await api.get('/auth/me')
      this.user = data.data
      localStorage.setItem('xiaoxiong_user', JSON.stringify(this.user))
      return data.data
    },
    logout() {
      this.token = ''
      this.user = null
      localStorage.removeItem('xiaoxiong_token')
      localStorage.removeItem('xiaoxiong_user')
    },
  },
})
