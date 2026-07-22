<template>
  <div class="login-page">
    <div class="login-container">
      <div class="login-left">
        <div class="brand-section">
          <div class="logo">
            <svg viewBox="0 0 40 40" width="36" height="36">
              <rect width="40" height="40" rx="8" fill="white" opacity="0.2" />
              <path d="M12 20L18 26L28 14" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none" />
            </svg>
          </div>
          <h1 class="brand-title">Welcome Back</h1>
          <p class="brand-subtitle">Creative Asset Approval System</p>
        </div>
        <div class="illustration">
          <svg viewBox="0 0 200 150" width="200" height="150">
            <ellipse cx="100" cy="130" rx="80" ry="18" fill="rgba(255,255,255,0.08)" />
            <rect x="80" y="30" width="55" height="70" rx="4" fill="white" opacity="0.9" />
            <rect x="86" y="38" width="43" height="6" rx="2" fill="#a5b4fc" opacity="0.6" />
            <rect x="86" y="48" width="36" height="6" rx="2" fill="#a5b4fc" opacity="0.5" />
            <rect x="86" y="58" width="40" height="6" rx="2" fill="#a5b4fc" opacity="0.5" />
            <circle cx="107" cy="78" r="7" fill="#4f46e5" />
            <rect x="92" y="85" width="30" height="14" rx="2" fill="#6366f1" opacity="0.3" />
            <circle cx="55" cy="65" r="12" fill="#fde68a" />
            <rect x="43" y="77" width="24" height="28" rx="4" fill="#f59e0b" opacity="0.5" />
            <circle cx="145" cy="60" r="12" fill="#a7f3d0" />
            <rect x="133" y="72" width="24" height="28" rx="4" fill="#10b981" opacity="0.5" />
          </svg>
        </div>
        <p class="login-quote">Sign in to manage your creative approvals.</p>
      </div>
      <div class="login-right">
        <div class="login-form-wrapper">
          <div class="login-header">
            <h2 class="form-title">Sign In</h2>
            <p class="form-subtitle">Welcome back! Please enter your credentials</p>
          </div>
          
          <form @submit.prevent="handleLogin" class="login-form">
            <div v-if="loginError" class="form-error-banner">{{ loginError }}</div>
            <div class="form-group">
              <label for="email">Email Address</label>
              <div class="input-wrapper">
                <input v-model="form.email" type="email" id="email" placeholder="you@example.com" required :class="{ 'input-error': errors.email }" />
              </div>
              <span v-if="errors.email" class="error-text">{{ errors.email }}</span>
            </div>

            <div class="form-group">
              <div class="password-label-row">
                <label for="password">Password</label>
                <a href="#" class="forgot-link">Forgot?</a>
              </div>
              <div class="input-wrapper">
                <input v-model="form.password" :type="showPassword ? 'text' : 'password'" id="password" placeholder="••••••••" required :class="{ 'input-error': errors.password }" />
                <button type="button" class="toggle-password" @click="showPassword = !showPassword">
                  <svg v-if="!showPassword" viewBox="0 0 20 20" width="16" height="16"><path d="M10 4C5 4 1 10 1 10C1 10 5 16 10 16C15 16 19 10 19 10C19 10 15 4 10 4Z" stroke="#9ca3af" stroke-width="1.5" fill="none"/><circle cx="10" cy="10" r="3" stroke="#9ca3af" stroke-width="1.5" fill="none"/></svg>
                  <svg v-else viewBox="0 0 20 20" width="16" height="16"><path d="M4 4L16 16" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round"/><path d="M10 4C5 4 1 10 1 10C1 10 3 13.5 6.5 15.5" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round" fill="none"/><path d="M19 1L13.5 6.5" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round"/><path d="M1 10C1 10 5 4 10 4C12 4 14 5 16 6.5" stroke="#9ca3af" stroke-width="1.5" stroke-linecap="round" fill="none"/></svg>
                </button>
              </div>
              <span v-if="errors.password" class="error-text">{{ errors.password }}</span>
            </div>

            <div class="form-group remember-group">
              <label class="checkbox-label">
                <input type="checkbox" v-model="form.rememberMe" />
                <span class="checkbox-custom"></span>
                <span class="checkbox-text">Remember me</span>
              </label>
            </div>

            <button type="submit" class="login-btn" :disabled="isLoading">
              <span v-if="!isLoading">Sign In</span>
              <span v-else class="loading-spinner"></span>
            </button>
          </form>

          <div class="divider">
            <span>or continue with</span>
          </div>

          <div class="social-login">
            <button class="social-btn">
              <svg viewBox="0 0 24 24" width="16" height="16"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
              Google
            </button>
            <button class="social-btn">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="#333"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.44 9.8 8.2 11.39.6.11.82-.26.82-.58 0-.28-.01-1.04-.02-2.05-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.1-.75.08-.74.08-.74 1.22.09 1.86 1.25 1.86 1.25 1.08 1.86 2.84 1.32 3.54 1.01.11-.79.42-1.32.77-1.62-2.7-.31-5.54-1.35-5.54-6.01 0-1.33.47-2.41 1.24-3.26-.12-.31-.54-1.55.12-3.23 0 0 1.01-.32 3.31 1.24.96-.27 1.99-.4 3.01-.4s2.05.13 3.01.4c2.3-1.56 3.31-1.24 3.31-1.24.66 1.68.24 2.92.12 3.23.77.85 1.24 1.93 1.24 3.26 0 4.66-2.84 5.7-5.54 6 .44.38.83 1.13.83 2.28 0 1.65-.02 2.97-.02 3.38 0 .32.22.7.83.58C20.56 21.8 24 17.3 24 12 24 5.37 18.63 0 12 0z"/></svg>
              GitHub
            </button>
          </div>

          <p class="register-link">
            Don't have an account? <router-link to="/register">Create one</router-link>
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const authStore = useAuthStore()
const isLoading = ref(false)
const showPassword = ref(false)
const loginError = ref('')

const form = reactive({
  email: '',
  password: '',
  rememberMe: false,
})

const errors = reactive({
  email: '',
  password: '',
})

function validateForm() {
  let isValid = true
  errors.email = ''
  errors.password = ''

  if (!form.email.trim()) {
    errors.email = 'Email is required'
    isValid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Please enter a valid email'
    isValid = false
  }

  if (!form.password) {
    errors.password = 'Password is required'
    isValid = false
  }

  return isValid
}

function getDashboardRoute(role) {
  switch (role) {
    case 'Admin':
      return '/admin/dashboard'
    case 'Creative Lead':
      return '/creativelead/dashboard'
    case 'Designer':
      return '/designer/dashboard'
    case 'Account Service':
    case 'Service':
      return '/service/dashboard'
    default:
      return '/admin/dashboard'
  }
}

async function handleLogin() {
  if (!validateForm()) return

  isLoading.value = true
  loginError.value = ''

  try {
    await authStore.login(form.email, form.password)
    const role = authStore.userRole
    router.push(getDashboardRoute(role))
  } catch (error) {
    console.error('Login error:', error)
    loginError.value = error.message || 'Invalid email or password'
  } finally {
    isLoading.value = false
  }
}
</script>

<style scoped>
.login-page {
  width: 100vw;
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  overflow: hidden;
}

.login-container {
  display: flex;
  width: 880px;
  height: 520px;
  background: white;
  border-radius: 20px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
  overflow: hidden;
  animation: slideUp 0.4s ease-out;
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Left Side */
.login-left {
  flex: 1;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 36px 32px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: white;
  position: relative;
  overflow: hidden;
}

.login-left::before {
  content: '';
  position: absolute;
  top: -60%;
  left: -60%;
  width: 220%;
  height: 220%;
  background: radial-gradient(circle, rgba(255,255,255,0.04) 0%, transparent 50%);
  pointer-events: none;
}

.brand-section {
  position: relative;
  z-index: 1;
}

.logo {
  margin-bottom: 12px;
}

.brand-title {
  font-size: 24px;
  font-weight: 700;
  margin: 0;
  letter-spacing: -0.3px;
}

.brand-subtitle {
  font-size: 11px;
  opacity: 0.7;
  margin: 6px 0 0;
  font-weight: 300;
  letter-spacing: 1px;
  text-transform: uppercase;
}

.illustration {
  margin: 12px 0;
  position: relative;
  z-index: 1;
}

.login-quote {
  font-size: 13px;
  opacity: 0.7;
  margin: 4px 0 0;
  max-width: 220px;
  line-height: 1.5;
  position: relative;
  z-index: 1;
}

/* Right Side */
.login-right {
  flex: 1.4;
  padding: 28px 36px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.login-form-wrapper {
  width: 100%;
  max-width: 380px;
}

.login-header {
  margin-bottom: 24px;
  text-align: center;
}

.form-title {
  font-size: 24px;
  font-weight: 700;
  color: #1f2937;
  margin: 0;
}

.form-subtitle {
  color: #9ca3af;
  font-size: 13px;
  margin: 6px 0 0;
}

/* Form */
.login-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-error-banner {
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #dc2626;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 13px;
  text-align: center;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group label {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
}

.password-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.forgot-link {
  font-size: 12px;
  color: #6366f1;
  text-decoration: none;
  font-weight: 600;
}

.forgot-link:hover {
  text-decoration: underline;
}

.input-wrapper {
  position: relative;
  display: flex;
  align-items: center;
}

.toggle-password {
  position: absolute;
  right: 10px;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  z-index: 1;
}

.input-wrapper input {
  width: 100%;
  padding: 11px 36px 11px 14px;
  border: 1.5px solid #e5e7eb;
  border-radius: 10px;
  font-size: 14px;
  color: #1f2937;
  background: #f9fafb;
  transition: all 0.2s;
  outline: none;
}

.input-wrapper input:focus {
  border-color: #6366f1;
  background: white;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.1);
}

.input-wrapper input::placeholder {
  color: #b0b8c4;
  font-size: 14px;
}

.input-wrapper input.input-error {
  border-color: #ef4444;
  background: #fef2f2;
}

.error-text {
  font-size: 12px;
  color: #ef4444;
  margin: 0;
}

/* Checkbox */
.remember-group {
  gap: 0;
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  position: relative;
  width: fit-content;
}

.checkbox-label input[type="checkbox"] {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}

.checkbox-custom {
  width: 16px;
  height: 16px;
  min-width: 16px;
  border: 2px solid #d1d5db;
  border-radius: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.checkbox-label input:checked ~ .checkbox-custom {
  background: #6366f1;
  border-color: #6366f1;
}

.checkbox-label input:checked ~ .checkbox-custom::after {
  content: '✓';
  color: white;
  font-size: 11px;
  font-weight: 700;
}

.checkbox-text {
  font-size: 13px;
  color: #6b7280;
}

/* Submit Button */
.login-btn {
  width: 100%;
  padding: 12px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  border: none;
  border-radius: 10px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 44px;
}

.login-btn:hover:not(:disabled) {
  box-shadow: 0 4px 15px rgba(102, 126, 234, 0.35);
  transform: translateY(-1px);
}

.login-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.loading-spinner {
  width: 20px;
  height: 20px;
  border: 2.5px solid rgba(255, 255, 255, 0.3);
  border-top-color: white;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* Divider */
.divider {
  display: flex;
  align-items: center;
  margin: 20px 0;
  gap: 16px;
}

.divider::before,
.divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: #e5e7eb;
}

.divider span {
  font-size: 12px;
  color: #9ca3af;
  white-space: nowrap;
}

/* Social Login */
.social-login {
  display: flex;
  gap: 12px;
}

.social-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 9px;
  border: 1.5px solid #e5e7eb;
  border-radius: 10px;
  background: white;
  font-size: 13px;
  font-weight: 600;
  color: #374151;
  cursor: pointer;
  transition: all 0.2s;
}

.social-btn:hover {
  background: #f9fafb;
  border-color: #d1d5db;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

/* Register Link */
.register-link {
  text-align: center;
  margin: 20px 0 0;
  font-size: 14px;
  color: #6b7280;
}

.register-link a {
  color: #6366f1;
  text-decoration: none;
  font-weight: 600;
}

.register-link a:hover {
  text-decoration: underline;
}

/* Responsive */
@media (max-width: 768px) {
  .login-container {
    flex-direction: column;
    width: 100%;
    height: 100vh;
    border-radius: 0;
  }

  .login-left {
    padding: 24px 20px;
  }

  .login-left .illustration {
    display: none;
  }

  .login-left .login-quote {
    display: none;
  }

  .login-right {
    padding: 28px 24px;
  }

  .login-form-wrapper {
    max-width: 100%;
  }
}
</style>