import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const LoginView = () => import('../views/LoginView.vue')
const DashboardLayout = () => import('../views/DashboardLayout.vue')
const TasksView = () => import('../views/TasksView.vue')
const RewardsView = () => import('../views/RewardsView.vue')
const HomeworkView = () => import('../views/HomeworkView.vue')
const WrongQuestionsView = () => import('../views/WrongQuestionsView.vue')
const FanrenView = () => import('../views/FanrenView.vue')
const RandomTaskView = () => import('../views/RandomTaskView.vue')

const HOME_BY_ROLE = {
  parent: '/homework',
  admin: '/homework',
  student: '/tasks',
}

function getDefaultHome(role) {
  return HOME_BY_ROLE[role] || '/tasks'
}

function canAccessFanren(user) {
  return user?.role === 'student' && String(user?.username || '').trim().toLowerCase() !== 'richard'
}

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: LoginView },
    {
      path: '/',
      component: DashboardLayout,
      meta: { requiresAuth: true },
      children: [
        { path: '', name: 'home', component: TasksView },
        { path: 'tasks', name: 'tasks', component: TasksView },
        { path: 'random-task', name: 'random-task', component: RandomTaskView, meta: { roles: ['student'] } },
        { path: 'rewards', name: 'rewards', component: RewardsView },
        { path: 'fanren', name: 'fanren', component: FanrenView, meta: { roles: ['student'] } },
        { path: 'achievements', redirect: '/fanren', meta: { roles: ['student'] } },
        { path: 'homework', name: 'homework', component: HomeworkView },
        { path: 'wrong-questions', name: 'wrong-questions', component: WrongQuestionsView, meta: { roles: ['student'] } },
        { path: 'assignment-book', redirect: '/homework' },
        { path: 'assignment-confirm', redirect: '/homework' },
        { path: 'assignment-submit', redirect: '/homework' },
        { path: 'assignment-reports', redirect: '/homework' },
      ],
    },
  ],
})

router.beforeEach((to) => {
  const auth = useAuthStore()
  const role = auth.user?.role

  if (to.meta.requiresAuth && !auth.token) {
    return '/login'
  }
  if (!auth.token) return

  if (to.path === '/login') {
    return getDefaultHome(role)
  }

  if (to.name === 'home') {
    return getDefaultHome(role)
  }

  const allowedRoles = to.meta?.roles
  if (allowedRoles && role && !allowedRoles.includes(role)) {
    return getDefaultHome(role)
  }

  if ((to.path === '/fanren' || to.path === '/achievements') && !canAccessFanren(auth.user)) {
    return getDefaultHome(role)
  }
})

export default router
