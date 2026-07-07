<script setup>
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { useAuthStore } from './stores/auth'

const route = useRoute()
const authStore = useAuthStore()
const isFullPage = route.name === 'register' || route.name === 'login' || route.path.startsWith('/admin')

async function handleLogout() {
  await authStore.logout()
}
</script>

<template>
  <div class="app-shell">
    <header v-if="!isFullPage" class="app-header">
      <div class="header-inner">
        <div class="header-left">
          <router-link to="/" class="app-logo">
            <svg viewBox="0 0 40 40" width="32" height="32">
              <rect width="40" height="40" rx="8" fill="#6366f1" />
              <path d="M12 20L18 26L28 14" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none" />
            </svg>
            <span class="app-name">Creative Asset</span>
          </router-link>
        </div>
        <nav class="header-nav">
          <router-link to="/">Home</router-link>
          <router-link to="/about">About</router-link>
          <router-link to="/users">Users</router-link>
          <template v-if="authStore.isAuthenticated">
            <span class="user-email">{{ authStore.user?.email }}</span>
            <button @click="handleLogout" class="nav-logout-btn">Logout</button>
          </template>
          <template v-else>
            <router-link to="/login">Sign In</router-link>
            <router-link to="/register" class="nav-register-btn">Get Started</router-link>
          </template>
        </nav>
      </div>
    </header>

    <main class="app-main">
      <RouterView />
    </main>
  </div>
</template>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
</style>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.app-header {
  background: white;
  border-bottom: 1px solid #f0f0f0;
  position: sticky;
  top: 0;
  z-index: 100;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
}

.header-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 24px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.header-left {
  display: flex;
  align-items: center;
}

.app-logo {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: #1f2937;
}

.app-name {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.3px;
}

.header-nav {
  display: flex;
  align-items: center;
  gap: 8px;
}

.header-nav a {
  text-decoration: none;
  color: #6b7280;
  font-size: 14px;
  font-weight: 500;
  padding: 8px 16px;
  border-radius: 8px;
  transition: all 0.2s;
}

.header-nav a:hover {
  color: #6366f1;
  background: #f5f3ff;
}

.header-nav a.router-link-exact-active {
  color: #6366f1;
  background: #f5f3ff;
}

.nav-register-btn {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
  color: white !important;
  padding: 8px 20px !important;
  border-radius: 8px !important;
  font-weight: 600 !important;
  margin-left: 8px;
}

.nav-register-btn:hover {
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3) !important;
  transform: translateY(-1px);
  opacity: 0.95;
}

.user-email {
  font-size: 13px;
  color: #6b7280;
  padding: 0 8px;
  font-weight: 500;
}

.nav-logout-btn {
  background: none;
  border: 1.5px solid #e5e7eb;
  color: #6b7280;
  font-size: 13px;
  font-weight: 500;
  padding: 6px 14px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
}

.nav-logout-btn:hover {
  color: #ef4444;
  border-color: #fecaca;
  background: #fef2f2;
}

.app-main {
  flex: 1;
  display: flex;
  flex-direction: column;
}
</style>