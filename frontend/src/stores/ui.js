import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', {
  state: () => ({
    achievementDialogVisible: false,
    newAchievements: [],
  }),
  actions: {
    showAchievements() {
      this.newAchievements = []
      this.achievementDialogVisible = false
    },
    closeAchievements() {
      this.achievementDialogVisible = false
      this.newAchievements = []
    },
  },
})
