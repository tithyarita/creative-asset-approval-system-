import { createRouter, createWebHistory } from 'vue-router'
import { supabase } from '../lib/supabase'

// ==============================
// Public Routes
// ==============================
const publicRoutes = [
  {
    path: '/',
    name: 'home',
    component: () => import('../views/HomeView.vue'),
  },
  {
    path: '/about',
    name: 'about',
    component: () => import('../views/AboutView.vue'),
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
  },
  {
    path: '/reset-password',
    name: 'reset-password',
    component: () => import('../views/ResetPasswordView.vue'),
  },
  {
    path: '/register',
    name: 'register',
    redirect: { name: 'login' },
  },
  {
    path: '/users',
    name: 'users',
    component: () => import('../views/admin/UsersView.vue'),
    meta: { requiresAuth: true },
  },
]

// ==============================
// Admin Group
// ==============================
const adminRoutes = [
  {
    path: '/admin/dashboard',
    name: 'admin-dashboard',
    component: () => import('../views/admin/DashboardView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/assets',
    name: 'admin-assets',
    component: () => import('../views/admin/CreativeView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/assets/:assetId',
    name: 'admin-asset-detail',
    component: () => import('../views/creativelead/CreativeAssetDetailView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/users',
    name: 'admin-users',
    component: () => import('../views/admin/UsersView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/roles',
    name: 'admin-roles',
    redirect: { name: 'admin-users' },
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/projects',
    name: 'admin-projects',
    component: () => import('../views/admin/ProjectView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/projects/:projectId',
    name: 'admin-project-detail',
    component: () => import('../views/creativelead/CreativeProjectDetailView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/approval',
    redirect: { name: 'admin-assets' },
  },
  {
    path: '/admin/audit-logs',
    name: 'admin-audit-logs',
    component: () => import('../views/admin/AuditlogsView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/notes',
    name: 'admin-notes',
    component: () => import('../views/creativelead/CreativeNotesView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
  {
    path: '/admin/settings',
    name: 'admin-settings',
    component: () => import('../views/admin/SettingsView.vue'),
    meta: { requiresAuth: true, role: 'Admin Group' },
  },
]

// ==============================
// Creative Lead Group
// ==============================
const creativeLeadRoutes = [
  {
    path: '/creativelead/dashboard',
    name: 'creativelead-dashboard',
    component: () => import('../views/creativelead/CreativeDashboardView.vue'),
    meta: { requiresAuth: true, role: 'Creative Lead Group' },
  },
  {
    path: '/creativelead/designers',
    name: 'creativelead-designer',
    component: () => import('../views/creativelead/DesignerView.vue'),
    meta: { requiresAuth: true, role: 'Creative Lead Group' },
  },
  {
    path: '/creativelead/projects',
    name: 'creativelead-projects',
    component: () => import('../views/creativelead/CreativeProjectView.vue'),
    meta: { requiresAuth: true, role: 'Creative Lead Group' },
  },
  {
    path: '/creativelead/projects/:projectId',
    name: 'creativelead-project-detail',
    component: () => import('../views/creativelead/CreativeProjectDetailView.vue'),
    meta: { requiresAuth: true, role: 'Creative Lead Group' },
  },
  {
    path: '/creativelead/assets',
    name: 'creativelead-assets',
    component: () => import('../views/creativelead/CreativeLeadView.vue'),
    meta: { requiresAuth: true, role: 'Creative Lead Group' },
  },
  {
    path: '/creativelead/assets/:assetId',
    name: 'creativelead-asset-detail',
    component: () => import('../views/creativelead/CreativeAssetDetailView.vue'),
    meta: { requiresAuth: true, role: 'Creative Lead Group' },
  },
  {
    path: '/creativelead/notes',
    name: 'creativelead-notes',
    component: () => import('../views/creativelead/CreativeNotesView.vue'),
    meta: { requiresAuth: true, role: 'Creative Lead Group' },
  },
  {
    path: '/creativelead/settings',
    name: 'creativelead-settings',
    component: () => import('../views/creativelead/CreativeLeadSettingsView.vue'),
    meta: { requiresAuth: true, role: 'Creative Lead Group' },
  },
]

// ==============================
// Designer Group
// ==============================
const designerRoutes = [
  {
    path: '/designer/dashboard',
    name: 'designer-dashboard',
    component: () => import('../views/designer/DesignerDashboardView.vue'),
    meta: { requiresAuth: true, role: 'Designer Group' },
  },
  {
    path: '/designer/projects',
    name: 'designer-projects',
    component: () => import('../views/designer/DesignerProjectView.vue'),
    meta: { requiresAuth: true, role: 'Designer Group' },
  },
  {
    path: '/designer/assets',
    name: 'designer-assets',
    component: () => import('../views/designer/DesignerCreativeView.vue'),
    meta: { requiresAuth: true, role: 'Designer Group' },
  },
  {
    path: '/designer/assets/:assetId',
    name: 'designer-asset-detail',
    component: () => import('../views/designer/DesignerAssetsDetailView.vue'),
    meta: { requiresAuth: true, role: 'Designer Group' },
  },
  {
    path: '/designer/notes',
    name: 'designer-notes',
    component: () => import('../views/creativelead/CreativeNotesView.vue'),
    meta: { requiresAuth: true, role: 'Designer Group' },
  },
  {
    path: '/designer/settings',
    name: 'designer-settings',
    component: () => import('../views/designer/DesignerSettingsView.vue'),
    meta: { requiresAuth: true, role: 'Designer Group' },
  },
]

// ==============================
// Profile & Notifications (for all authenticated users)
// ==============================
const profileRoutes = [
  {
    path: '/profile',
    name: 'profile',
    component: () => import('../views/ProfileView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/notifications',
    name: 'notifications',
    component: () => import('../views/NotificationsView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/notes',
    name: 'personal-notes',
    component: () => import('../views/creativelead/CreativeNotesView.vue'),
    meta: { requiresAuth: true },
  },
]

// ==============================
// Account Service Group
// ==============================
const serviceRoutes = [
  {
    path: '/service/dashboard',
    name: 'service-dashboard',
    component: () => import('../views/service/Servicedashboard.vue'),
    meta: { requiresAuth: true, role: 'Account Service Group' },
  },
  {
    path: '/service/approval-projects',
    name: 'service-approval-projects',
    component: () => import('../views/service/ApprovalProjectService.vue'),
    meta: { requiresAuth: true, role: 'Account Service Group' },
  },
  {
    path: '/service/revision-requests',
    name: 'service-revision-requests',
    component: () => import('../views/service/RevisionRequestService.vue'),
    meta: { requiresAuth: true, role: 'Account Service Group' },
  },
  {
    path: '/service/assets/:assetId',
    name: 'service-asset-detail',
    component: () => import('../views/service/AssetDetailServiceView.vue'),
    meta: { requiresAuth: true, role: 'Account Service Group' },
  },
  {
    path: '/service/notes',
    name: 'service-notes',
    component: () => import('../views/creativelead/CreativeNotesView.vue'),
    meta: { requiresAuth: true, role: 'Account Service Group' },
  },
]

// ==============================
// Router
// ==============================
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    ...publicRoutes,
    ...adminRoutes,
    ...creativeLeadRoutes,
    ...designerRoutes,
    ...profileRoutes,
    ...serviceRoutes,
  ],
  scrollBehavior() {
    // Scroll to top on every page navigation
    return { top: 0 }
  },
})

// ==============================
// Navigation Guard
// ==============================
router.beforeEach(async (to) => {
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (to.meta.requiresAuth && !session) {
    return { name: 'login' }
  }

  // Role-based access control
  if (to.meta.requiresAuth && session && to.meta.role) {
    // Fetch the user's role from public.users
    const { data: userData, error } = await supabase
      .from('users')
      .select('role')
      .eq('user_id', session.user.id)
      .single()

    if (error || !userData) {
      return { name: 'login' }
    }

    const userRole = userData.role
    const routeRoleGroup = to.meta.role

    // Determine which role is allowed for this route group
    let allowed = false
    switch (routeRoleGroup) {
      case 'Admin Group':
        allowed = userRole === 'Admin'
        break
      case 'Creative Lead Group':
        allowed = userRole === 'Creative Lead'
        break
      case 'Designer Group':
        allowed = userRole === 'Designer'
        break
      case 'Account Service Group':
        allowed = userRole === 'Account Service' || userRole === 'Service'
        break
      default:
        allowed = true
    }

    if (!allowed) {
      // Redirect to the user's own dashboard based on role
      switch (userRole) {
        case 'Admin':
          return { name: 'admin-dashboard' }
        case 'Creative Lead':
          return { name: 'creativelead-dashboard' }
        case 'Designer':
          return { name: 'designer-dashboard' }
        case 'Account Service':
        case 'Service':
          return { name: 'service-dashboard' }
        default:
          return { name: 'login' }
      }
    }
  }
})

// Auto-recover from stale chunks when a new deployment invalidates old asset hashes
router.onError((error, to) => {
  const isChunkLoadFailed =
    error?.message?.includes('Failed to fetch dynamically imported module') ||
    error?.message?.includes('Importing a module script failed') ||
    error?.message?.includes('error loading dynamically imported module') ||
    error?.name === 'ChunkLoadError'

  if (isChunkLoadFailed) {
    const targetPath = to?.fullPath || window.location.pathname + window.location.search
    const reloadKey = `chunk_reload_${targetPath}`
    if (!sessionStorage.getItem(reloadKey)) {
      sessionStorage.setItem(reloadKey, 'true')
      window.location.href = targetPath
    }
  }
})

router.afterEach((to) => {
  sessionStorage.removeItem(`chunk_reload_${to.fullPath}`)
})

export default router