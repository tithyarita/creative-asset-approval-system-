<script setup>
import { ref, reactive, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { supabase } from '../lib/supabase'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

// State
const isLoading = ref(false)
const showPassword = ref(false)
const loginError = ref('')
const isDark = ref(false)

// Form
const form = reactive({
  email: '',
  password: '',
})

const errors = reactive({
  email: '',
  password: '',
})

// Forgot Password Modal State
const showForgotModal = ref(false)
const forgotEmail = ref('')
const isForgotLoading = ref(false)
const forgotError = ref('')
const forgotSuccess = ref(false)

function initTheme() {
  const stored = localStorage.getItem('theme')
  if (stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    isDark.value = true
    document.documentElement.classList.add('dark')
  } else {
    isDark.value = false
    document.documentElement.classList.remove('dark')
  }
}

onMounted(() => {
  initTheme()
  if (route.query.forgot === 'true') {
    openForgotPasswordModal()
  }
})

function validateForm() {
  let isValid = true
  errors.email = ''
  errors.password = ''

  if (!form.email.trim()) {
    errors.email = 'Email address is required'
    isValid = false
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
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
    case 'Lead':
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
    const cleanEmail = form.email.trim().toLowerCase()
    await authStore.login(cleanEmail, form.password)
    const role = authStore.userRole
    router.push(getDashboardRoute(role))
  } catch (error) {
    console.error('Login error:', error)
    if (error.message?.includes('Invalid login credentials') || error.status === 400) {
      loginError.value = 'Invalid email or password. Please check your credentials or click "Forgot your password?" below.'
    } else {
      loginError.value = error.message || 'Invalid email or password'
    }
  } finally {
    isLoading.value = false
  }
}

function openForgotPasswordModal() {
  forgotEmail.value = (form.email || '').trim().toLowerCase()
  forgotError.value = ''
  forgotSuccess.value = false
  showForgotModal.value = true
}

async function handleForgotPasswordSubmit() {
  const cleanEmail = forgotEmail.value.trim().toLowerCase()
  if (!cleanEmail) {
    forgotError.value = 'Please enter your email address'
    return
  }

  isForgotLoading.value = true
  forgotError.value = ''

  try {
    await authStore.resetPasswordForEmail(cleanEmail)
    forgotSuccess.value = true
  } catch (err) {
    console.error('Password reset request error:', err)
    if (
      err?.status === 500 ||
      err?.name === 'AuthRetryableFetchError' ||
      !err?.message ||
      err?.message === '{}' ||
      err?.message?.includes('500')
    ) {
      forgotError.value = 'Supabase email service error (HTTP 500). Please check your Supabase SMTP configuration or Auth Logs.'
    } else if (err?.code === 'email_address_invalid' || err?.message?.toLowerCase().includes('invalid')) {
      forgotError.value = 'This email address cannot receive automated reset emails. Please ask your administrator to reset or re-create your account.'
    } else {
      forgotError.value = err.message || 'Failed to send reset link. Please try again.'
    }
  } finally {
    isForgotLoading.value = false
  }
}
</script>

<template>
  <div class="fb-login-container" :class="{ 'dark-mode': isDark }">
    <div class="fb-login-content">
      
      <div class="fb-brand-section">
        <router-link to="/" class="fb-logo-wrap">
          <svg viewBox="0 0 36 36" width="38" height="38" fill="none">
            <rect width="36" height="36" rx="10" fill="#0152cc" />
            <path d="M10 18.5L15.5 24L26.5 12" stroke="white" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span class="fb-brand-title">AssetFlow</span>
        </router-link>
        <p class="fb-brand-kicker">CREATIVE OPERATIONS / 2026</p>
        <h1 class="fb-brand-tagline">Bring every creative decision into focus.</h1>
        <p class="fb-brand-copy">Review work, gather clear feedback, and move the next great idea forward from one calm workspace.</p>

        <div class="fb-preview" aria-hidden="true">
          <div class="fb-preview-topline">
            <span>Campaign / Spring launch</span>
            <span class="fb-preview-status"><i></i> In review</span>
          </div>
          <div class="fb-preview-artboard">
            <div class="fb-artboard-sun"></div>
            <div class="fb-artboard-line fb-artboard-line-one"></div>
            <div class="fb-artboard-line fb-artboard-line-two"></div>
            <div class="fb-artboard-stamp">AF<br><small>approved thinking</small></div>
          </div>
        </div>
      </div>

      <div class="fb-form-wrapper">
        <div class="fb-card">
          <div class="fb-form-heading">
            <p class="fb-form-eyebrow">Welcome back</p>
            <h2>Sign in to your workspace</h2>
            <p>Use your work account to continue.</p>
          </div>

          <!-- Error banner -->
          <div v-if="loginError" class="fb-alert" role="alert">
            <span>{{ loginError }}</span>
            <button type="button" class="fb-alert-close" @click="loginError = ''">✕</button>
          </div>

          <form @submit.prevent="handleLogin" class="fb-form" novalidate>
            <div class="fb-field-wrap" :class="{ 'fb-has-error': errors.email }">
              <label for="email" class="fb-label">Work email</label>
              <input
                id="email"
                v-model="form.email"
                type="email"
                placeholder="you@company.com"
                required
                :disabled="isLoading"
                class="fb-input"
                @input="errors.email = ''"
              />
              <span v-if="errors.email" class="fb-error-text">{{ errors.email }}</span>
            </div>

            <div class="fb-field-wrap" :class="{ 'fb-has-error': errors.password }">
              <label for="password" class="fb-label">Password</label>
              <div class="fb-password-box">
                <input
                  id="password"
                  v-model="form.password"
                  :type="showPassword ? 'text' : 'password'"
                  placeholder="Enter your password"
                  required
                  :disabled="isLoading"
                  class="fb-input fb-password-input"
                  @input="errors.password = ''"
                />
                <button
                  type="button"
                  class="fb-eye-btn"
                  @click="showPassword = !showPassword"
                  :title="showPassword ? 'Hide password' : 'Show password'"
                  tabindex="-1"
                >
                  <svg v-if="!showPassword" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                  <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                </button>
              </div>
              <span v-if="errors.password" class="fb-error-text">{{ errors.password }}</span>
            </div>

            <button
              type="submit"
              class="fb-submit-btn"
              :disabled="isLoading"
            >
              <span v-if="!isLoading">Continue to AssetFlow</span>
              <span v-else class="fb-spinner"></span>
            </button>

            <div class="fb-forgot-row">
              <button
                type="button"
                class="fb-forgot-link"
                @click="openForgotPasswordModal"
              >
                Forgot your password?
              </button>
            </div>

            <div class="fb-divider"></div>

            <div class="fb-admin-notice">
              <p class="fb-notice-title">Private workspace</p>
              <p class="fb-notice-desc">
                Accounts are provisioned by your system administrator.
              </p>
            </div>
          </form>
        </div>

        <!-- Small footer note -->
        <p class="fb-page-footer">
          <router-link to="/" class="fb-home-link">AssetFlow Enterprise</router-link>
          <span>&bull; Creative Approval Platform</span>
        </p>
      </div>

    </div>

    <!-- Forgot Password Modal -->
    <Teleport to="body">
      <div v-if="showForgotModal" class="fb-modal-backdrop" @click.self="showForgotModal = false">
        <div class="fb-modal-box" :class="{ 'dark-mode': isDark }">
          <div class="fb-modal-header">
            <div class="fb-modal-header-icon">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
              </svg>
            </div>
            <div class="fb-modal-header-text">
              <h3>Reset Password</h3>
              <p>We'll send a secure password reset link to your email</p>
            </div>
            <button type="button" class="fb-modal-x" @click="showForgotModal = false">✕</button>
          </div>

          <!-- Success State -->
          <div v-if="forgotSuccess" class="fb-modal-success-box">
            <div class="fb-success-icon-circle">
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#10b981" stroke-width="2.5">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
            <h4>Check Your Email</h4>
            <p>
              We've sent a password reset link to <strong>{{ forgotEmail }}</strong>. Click the link in the email to set a new password.
            </p>
            <button type="button" class="fb-modal-btn-confirm" @click="showForgotModal = false">
              Back to Sign In
            </button>
          </div>

          <!-- Form State -->
          <form v-else @submit.prevent="handleForgotPasswordSubmit" class="fb-modal-form">
            <div v-if="forgotError" class="fb-modal-error-banner">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <span>{{ forgotError }}</span>
            </div>

            <div class="fb-modal-input-group">
              <label for="forgotEmailInput" class="fb-modal-input-label">Work Email Address</label>
              <input
                id="forgotEmailInput"
                name="forgotEmail"
                v-model="forgotEmail"
                type="email"
                placeholder="name@company.com"
                required
                class="fb-input"
                :disabled="isForgotLoading"
              />
            </div>

            <div class="fb-modal-actions">
              <button
                type="button"
                class="fb-modal-btn-cancel"
                @click="showForgotModal = false"
                :disabled="isForgotLoading"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="fb-modal-btn-search"
                :disabled="isForgotLoading || !forgotEmail.trim()"
              >
                <span v-if="!isForgotLoading">Send Reset Link</span>
                <span v-else class="fb-spinner-sm"></span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
:global(body) {
  background: #f4f1eb;
}

.fb-login-container {
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  width: 100%;
  background: #f4f1eb;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 28px;
  font-family: 'Quicksand', sans-serif;
  color: #18221e;
  box-sizing: border-box;
  position: relative;
  overflow: hidden;
}

.fb-login-container::before {
  content: '';
  position: absolute;
  width: 560px;
  height: 560px;
  border: 1px solid rgba(1, 82, 204, 0.13);
  border-radius: 50%;
  top: -280px;
  right: -140px;
}

/* Dark mode support */
.fb-login-container.dark-mode {
  background-color: #0f172a;
  color: #f8fafc;
}

.fb-login-content {
  width: 100%;
  max-width: 1120px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 96px;
  position: relative;
  z-index: 1;
}

/* ── LEFT: Brand & Tagline ────────────────────────────── */
.fb-brand-section {
  flex: 1;
  max-width: 580px;
  padding: 20px 0 40px;
}

.fb-logo-wrap {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  text-decoration: none;
  margin-bottom: 48px;
}

.fb-brand-title {
  font-size: 32px;
  font-weight: 800;
  color: #0152cc;
  letter-spacing: 0;
}

.dark-mode .fb-brand-title {
  color: #3b82f6;
}

.fb-brand-tagline {
  font-size: clamp(42px, 5vw, 68px);
  font-weight: 600;
  line-height: 0.98;
  max-width: 560px;
  color: #18221e;
  margin: 8px 0 20px;
  letter-spacing: 0;
}

.fb-brand-kicker,
.fb-form-eyebrow {
  color: #0152cc;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1.6px;
  margin: 0;
  text-transform: uppercase;
}

.fb-brand-copy {
  color: #65716a;
  font-size: 16px;
  line-height: 1.6;
  max-width: 430px;
  margin: 0;
}

.fb-preview {
  background: #e7e2d9;
  border: 1px solid #d5cec1;
  margin-top: 42px;
  max-width: 500px;
  padding: 16px;
  transform: rotate(-2deg);
  box-shadow: 14px 18px 0 rgba(24, 34, 30, 0.06);
}

.fb-preview-topline {
  color: #68736d;
  display: flex;
  font-size: 10px;
  font-weight: 700;
  justify-content: space-between;
  letter-spacing: 0.5px;
  text-transform: uppercase;
}

.fb-preview-status { color: #087c60; }
.fb-preview-status i { background: #19a980; border-radius: 50%; display: inline-block; height: 6px; margin-right: 5px; width: 6px; }
.fb-preview-artboard { background: #c7d2cc; height: 150px; margin: 14px 0 12px; overflow: hidden; position: relative; }
.fb-artboard-sun { background: #f7c36b; border-radius: 50%; height: 180px; position: absolute; right: 26px; top: -72px; width: 180px; }
.fb-artboard-line { background: #172b26; height: 10px; left: 24px; position: absolute; transform: rotate(-5deg); width: 46%; }
.fb-artboard-line-one { top: 53px; }
.fb-artboard-line-two { top: 76px; width: 30%; }
.fb-artboard-stamp { border: 1px solid #0152cc; color: #0152cc; font-size: 20px; font-weight: 800; line-height: 0.7; padding: 10px; position: absolute; right: 24px; top: 78px; transform: rotate(8deg); }
.fb-artboard-stamp small { font-size: 6px; font-weight: 700; letter-spacing: 1px; }

.dark-mode .fb-brand-tagline {
  color: #e2e8f0;
}

/* ── RIGHT: Form Card ─────────────────────────────────── */
.fb-form-wrapper {
  width: 100%;
  max-width: 430px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.fb-card {
  width: 100%;
  background: #fffdf9;
  border: 1px solid #e5dfd5;
  border-radius: 2px;
  box-shadow: 14px 16px 0 rgba(24, 34, 30, 0.07);
  padding: 42px 40px 34px;
  box-sizing: border-box;
  transition: background-color 0.2s, box-shadow 0.2s;
}

.fb-form-heading { margin-bottom: 32px; }
.fb-form-heading h2 { color: #18221e; font-size: 28px; font-weight: 600; line-height: 1.1; margin: 8px 0 10px; }
.fb-form-heading p:last-child { color: #7a847e; font-size: 14px; margin: 0; }

.dark-mode .fb-card {
  background: #1e293b;
  border: 1px solid #334155;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
}

/* Alerts */
.fb-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #ffebe8;
  border: 1px solid #dd3c10;
  color: #b02a06;
  border-radius: 8px;
  padding: 10px 14px;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 14px;
}

.dark-mode .fb-alert {
  background: rgba(239, 68, 68, 0.15);
  border-color: rgba(239, 68, 68, 0.3);
  color: #fca5a5;
}

.fb-alert-close {
  background: transparent;
  border: none;
  color: inherit;
  font-size: 14px;
  cursor: pointer;
}

/* Form inputs */
.fb-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.fb-field-wrap {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.fb-label { color: #536059; font-size: 12px; font-weight: 700; }

.fb-input {
  width: 100%;
  height: 54px;
  padding: 14px 15px;
  font-size: 14px;
  border: 1px solid #d9ded9;
  border-radius: 2px;
  color: #18221e;
  background: #fffdf9;
  outline: none;
  box-sizing: border-box;
  transition: border-color 0.15s, box-shadow 0.15s;
  font-family: inherit;
}

.dark-mode .fb-input {
  background: #0f172a;
  border-color: #334155;
  color: #f8fafc;
}

.fb-input:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.12);
}

.dark-mode .fb-input:focus {
  border-color: #3b82f6;
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.3);
}

.fb-has-error .fb-input {
  border-color: #e41e3f !important;
}

.fb-error-text {
  font-size: 12px;
  color: #e41e3f;
  font-weight: 600;
  padding-left: 2px;
}

/* Password wrapper with eye toggle */
.fb-password-box {
  position: relative;
  display: flex;
  align-items: center;
}

.fb-password-input {
  padding-right: 46px;
}

.fb-eye-btn {
  position: absolute;
  right: 12px;
  background: transparent;
  border: none;
  color: #8a8d91;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
}

.fb-eye-btn:hover {
  color: #1c1e21;
}

.dark-mode .fb-eye-btn:hover {
  color: #f8fafc;
}

/* Submit Button */
.fb-submit-btn {
  width: 100%;
  height: 54px;
  background-color: #0152cc;
  border: none;
  border-radius: 2px;
  color: #ffffff;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.15s ease;
  font-family: inherit;
}

.fb-submit-btn:hover:not(:disabled) {
  background-color: #0043aa;
}

.dark-mode .fb-submit-btn {
  background-color: #2563eb;
}

.dark-mode .fb-submit-btn:hover:not(:disabled) {
  background-color: #1d4ed8;
}

.fb-submit-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.fb-spinner {
  width: 22px;
  height: 22px;
  border: 3px solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: fbSpin 0.6s linear infinite;
}

@keyframes fbSpin {
  to { transform: rotate(360deg); }
}

/* Forgot link */
.fb-forgot-row {
  text-align: center;
  padding: 2px 0;
}

.fb-forgot-link {
  background: transparent;
  border: none;
  color: #0152cc;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  font-family: inherit;
}

.dark-mode .fb-forgot-link {
  color: #60a5fa;
}

.fb-forgot-link:hover {
  text-decoration: underline;
}

/* Divider */
.fb-divider {
  height: 1px;
  background-color: #e3e4de;
  margin: 14px 0 8px;
}

.dark-mode .fb-divider {
  background-color: #334155;
}

/* Admin Notice Box */
.fb-admin-notice {
  text-align: center;
  padding: 4px 10px 0;
}

.fb-notice-title {
  font-size: 12px;
  font-weight: 700;
  color: #536059;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin: 0 0 2px;
}

.dark-mode .fb-notice-title {
  color: #94a3b8;
}

.fb-notice-desc {
  font-size: 12px;
  color: #8a938d;
  margin: 0;
  line-height: 1.4;
}

.dark-mode .fb-notice-desc {
  color: #64748b;
}

/* Footer note below card */
.fb-page-footer {
  margin-top: 24px;
  font-size: 13px;
  color: #7d877f;
  text-align: center;
}

.dark-mode .fb-page-footer {
  color: #94a3b8;
}

.fb-home-link {
  color: inherit;
  font-weight: 700;
  text-decoration: none;
}

.fb-home-link:hover {
  text-decoration: underline;
}

/* =========================================================
   MODAL
   ========================================================= */
.fb-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 16px;
}

.fb-modal-box {
  width: 100%;
  max-width: 440px;
  background: #ffffff;
  border-radius: 12px;
  box-shadow: 0 12px 28px 0 rgba(0, 0, 0, 0.2);
  padding: 22px 24px;
  box-sizing: border-box;
  color: #1c1e21;
}

.fb-modal-box.dark-mode {
  background: #1e293b;
  border: 1px solid #334155;
  color: #f8fafc;
}

.fb-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #dadde1;
  padding-bottom: 12px;
  margin-bottom: 14px;
}

.dark-mode .fb-modal-header {
  border-color: #334155;
}

.fb-modal-header h3 {
  font-size: 18px;
  font-weight: 700;
  margin: 0;
}

.fb-modal-x {
  background: transparent;
  border: none;
  font-size: 16px;
  color: #8a8d91;
  cursor: pointer;
}

.fb-modal-sub {
  font-size: 14px;
  color: #65676b;
  margin: 0 0 16px;
  line-height: 1.4;
}

.dark-mode .fb-modal-sub {
  color: #94a3b8;
}

.fb-modal-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.fb-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 8px;
}

.fb-modal-btn-cancel {
  height: 38px;
  padding: 0 18px;
  background: #e4e6eb;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  font-weight: 700;
  color: #4b4f56;
  cursor: pointer;
}

.dark-mode .fb-modal-btn-cancel {
  background: #334155;
  color: #f1f5f9;
}

.fb-modal-btn-search {
  height: 38px;
  padding: 0 20px;
  background: #0152cc;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  font-weight: 700;
  color: #ffffff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.dark-mode .fb-modal-btn-search {
  background: #2563eb;
}

.fb-spinner-sm {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: fbSpin 0.6s linear infinite;
}

.fb-modal-success {
  background: #e7f8ee;
  border: 1px solid #10b981;
  color: #065f46;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 14px;
}

.fb-modal-error {
  background: #ffebe8;
  border: 1px solid #dd3c10;
  color: #b02a06;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 14px;
}

/* =========================================================
   RESPONSIVE
   ========================================================= */
@media (max-width: 900px) {
  .fb-login-container {
    padding: 24px 18px;
  }

  .fb-login-content {
    flex-direction: column;
    text-align: center;
    gap: 18px;
    max-height: 100%;
  }

  .fb-brand-section {
    max-width: 100%;
    padding: 0;
  }

  .fb-logo-wrap {
    justify-content: center;
    margin-bottom: 18px;
  }

  .fb-brand-tagline {
    font-size: 32px;
    max-width: 440px;
    margin: 0 auto;
  }

  .fb-brand-kicker,
  .fb-brand-copy,
  .fb-preview {
    display: none;
  }

  .fb-card {
    padding: 26px 24px 22px;
  }

  .fb-form-heading {
    margin-bottom: 20px;
  }

  .fb-page-footer {
    margin-top: 12px;
  }
}

@media (max-height: 720px) and (min-width: 901px) {
  .fb-login-container {
    padding-top: 24px;
    padding-bottom: 24px;
  }

  .fb-logo-wrap {
    margin-bottom: 26px;
  }

  .fb-brand-tagline {
    font-size: 52px;
  }

  .fb-preview {
    margin-top: 24px;
  }

  .fb-card {
    padding-top: 30px;
    padding-bottom: 24px;
  }
}

/* ── FORGOT PASSWORD MODAL STYLES ──────────────────── */
.fb-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  box-sizing: border-box;
  font-family: 'Quicksand', system-ui, sans-serif;
}

.fb-modal-box {
  background: #ffffff;
  border-radius: 20px;
  width: 100%;
  max-width: 440px;
  box-shadow: 0 20px 40px -10px rgba(0, 0, 0, 0.25);
  border: 1px solid #edf0f4;
  overflow: hidden;
  animation: modalPop 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.fb-modal-box.dark-mode {
  background: #1e293b;
  border-color: #334155;
  color: #f8fafc;
}

@keyframes modalPop {
  from { opacity: 0; transform: scale(0.95); }
  to { opacity: 1; transform: scale(1); }
}

.fb-modal-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 22px;
  background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
  border-bottom: 1px solid #edf0f4;
}

.fb-modal-box.dark-mode .fb-modal-header {
  background: #0f172a;
  border-color: #334155;
}

.fb-modal-header-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: #eff6ff;
  color: #0152cc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fb-modal-box.dark-mode .fb-modal-header-icon {
  background: #1e3a8a;
  color: #60a5fa;
}

.fb-modal-header-text {
  flex: 1;
}

.fb-modal-header-text h3 {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.fb-modal-box.dark-mode .fb-modal-header-text h3 {
  color: #f8fafc;
}

.fb-modal-header-text p {
  font-size: 12px;
  color: #64748b;
  margin: 2px 0 0;
}

.fb-modal-box.dark-mode .fb-modal-header-text p {
  color: #94a3b8;
}

.fb-modal-x {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  transition: all 0.15s;
}

.fb-modal-x:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.fb-modal-box.dark-mode .fb-modal-x {
  background: #1e293b;
  border-color: #334155;
  color: #94a3b8;
}

.fb-modal-form {
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.fb-modal-input-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fb-modal-input-label {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.fb-modal-box.dark-mode .fb-modal-input-label {
  color: #cbd5e1;
}

.fb-modal-error-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 8px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #dc2626;
  font-size: 12.5px;
  font-weight: 600;
}

.fb-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 4px;
}

.fb-modal-btn-cancel {
  padding: 9px 16px;
  border-radius: 9px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
}

.fb-modal-btn-cancel:hover {
  background: #f8fafc;
}

.fb-modal-box.dark-mode .fb-modal-btn-cancel {
  background: #0f172a;
  border-color: #334155;
  color: #cbd5e1;
}

.fb-modal-btn-search {
  padding: 9px 20px;
  border-radius: 9px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.fb-modal-btn-search:hover:not(:disabled) {
  background: #0143a8;
}

.fb-modal-btn-search:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.fb-modal-success-box {
  padding: 32px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.fb-success-icon-circle {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: #ecfdf5;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 4px;
}

.fb-modal-success-box h4 {
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.fb-modal-box.dark-mode .fb-modal-success-box h4 {
  color: #f8fafc;
}

.fb-modal-success-box p {
  font-size: 13px;
  color: #64748b;
  margin: 0;
  line-height: 1.5;
  max-width: 340px;
}

.fb-modal-box.dark-mode .fb-modal-success-box p {
  color: #94a3b8;
}

.fb-modal-btn-confirm {
  margin-top: 8px;
  padding: 10px 24px;
  border-radius: 9px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.fb-modal-btn-confirm:hover {
  background: #0143a8;
}
</style>