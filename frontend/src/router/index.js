import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { supabase } from '../lib/supabase'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('../views/AboutView.vue'),
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('../views/RegisterView.vue'),
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
    },
    {
      path: '/users',
      name: 'users',
      component: () => import('../views/UsersView.vue'),
    },
    {
      path: '/admin/dashboard',
      name: 'admin-dashboard',
      component: () => import('../views/admin/DashboardView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/assets',
      name: 'admin-assets',
      component: () => import('../views/admin/CreativeView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/assets/:assetId',
      name: 'admin-asset-detail',
      component: () => import('../views/admin/AssetDetailView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/users',
      name: 'admin-users',
      component: () => import('../views/admin/UsersView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/roles',
      name: 'admin-roles',
      component: () => import('../views/admin/DashboardView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/projects',
      name: 'admin-projects',
      component: () => import('../views/admin/ProjectView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/approval',
      name: 'admin-approval',
      component: () => import('../views/admin/CreativeView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/audit-logs',
      name: 'admin-audit-logs',
      component: () => import('../views/admin/DashboardView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/admin/settings',
      name: 'admin-settings',
      component: () => import('../views/admin/DashboardView.vue'),
      meta: { requiresAuth: true },
    },
  ],
})

router.beforeEach(async (to) => {
  const { data: { session } } = await supabase.auth.getSession()

  // If authenticated and going to home, send them straight to the users page
  if (to.name === 'home' && session) {
    return { name: 'users' }
  }
  // Protect admin routes
  if (to.path.startsWith('/admin') && !session) {
    return { name: 'login' }
  }
  // Redirect away from login/register if already logged in
  if ((to.name === 'login' || to.name === 'register') && session) {
    return { name: 'users' }
  }
  // Require auth for protected routes
  if (to.meta.requiresAuth && !session) {
    return { name: 'login' }
  }
})

export default router
