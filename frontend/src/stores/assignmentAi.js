import { defineStore } from 'pinia'

export const useAssignmentAiStore = defineStore('assignment-ai', {
  state: () => ({
    lastAnalysis: JSON.parse(localStorage.getItem('xiaoxiong_assignment_analysis') || 'null'),
    lastConfirmedPlans: JSON.parse(localStorage.getItem('xiaoxiong_assignment_plans') || '[]'),
  }),
  actions: {
    setAnalysis(payload) {
      this.lastAnalysis = payload
      localStorage.setItem('xiaoxiong_assignment_analysis', JSON.stringify(payload))
    },
    setPlans(payload) {
      this.lastConfirmedPlans = payload || []
      localStorage.setItem('xiaoxiong_assignment_plans', JSON.stringify(this.lastConfirmedPlans))
    },
    clearAnalysis() {
      this.lastAnalysis = null
      localStorage.removeItem('xiaoxiong_assignment_analysis')
    },
  },
})
