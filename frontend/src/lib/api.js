import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '/api',
  timeout: 10000,
})

export const buildApiUrl = (path) => {
  const base = api.defaults.baseURL || '/api'
  const normalizedPath = String(path || '').startsWith('/') ? String(path || '') : `/${String(path || '')}`

  if (/^https?:\/\//i.test(base)) {
    const baseUrl = base.endsWith('/') ? base : `${base}/`
    return new URL(normalizedPath.replace(/^\//, ''), baseUrl).toString()
  }

  return `${String(base).replace(/\/$/, '')}${normalizedPath}`
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('xiaoxiong_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export default api
