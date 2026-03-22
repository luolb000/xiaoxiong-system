import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', {
  state: () => ({
    achievementDialogVisible: false,
    newAchievements: [],
  }),
  actions: {
    showAchievements(list = []) {
      if (!list.length) return
      this.newAchievements = list
      this.achievementDialogVisible = true
    },
    closeAchievements() {
      this.achievementDialogVisible = false
      this.newAchievements = []
    },
  },
})
