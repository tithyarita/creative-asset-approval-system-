<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const authStore = useAuthStore()

const isDark = ref(false)
const isChecking = ref(true)
const hasValidSession = ref(false)
const linkError = ref('')

const isSubmitting = ref(false)
const isSuccess = ref(false)
const submitError = ref('')

const showPassword = ref(false)
const showConfirmPassword = ref(false)

const form = reactive({
  password: '',
  confirmPassword: '',
})

const errors = reactive({
  password: '',
  confirmPassword: '',
})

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

onMounted(async () => {
  initTheme()

  // 1. Check if the URL hash contains an error from Supabase
  const hash = window.location.hash
  if (hash && hash.includes('error=')) {
    const params = new URLSearchParams(hash.replace(/^#/, ''))
    const desc = params.get('error_description') || 'This password reset link is invalid or has expired.'
    linkError.value = desc.replace(/\+/g, ' ')
    isChecking.value = false
    return
  }

  // 2. Listen to Supabase auth state changes for PASSWORD_RECOVERY
  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'PASSWORD_RECOVERY' || session) {
      hasValidSession.value = true
      linkError.value = ''
      isChecking.value = false
    }
  })

  // 3. Check current session in case token was already exchanged
  try {
    const { data: { session }, error } = await supabase.auth.getSession()
    if (error) throw error
    if (session) {
      hasValidSession.value = true
    } else {
      // Small timeout to allow hash parsing by Supabase client
      setTimeout(async () => {
        const { data: { session: retrySession } } = await supabase.auth.getSession()
        if (retrySession) {
          hasValidSession.value = true
        } else if (!hasValidSession.value && !linkError.value) {
          linkError.value = 'No active reset session found. Please request a new password reset link.'
        }
        isChecking.value = false
      }, 800)
      return
    }
  } catch (err) {
    console.error('Session check error:', err)
    linkError.value = 'Failed to verify reset link: ' + (err.message || err)
  } finally {
    isChecking.value = false
  }
})

function validate() {
  let valid = true
  errors.password = ''
  errors.confirmPassword = ''

  if (!form.password) {
    errors.password = 'New password is required'
    valid = false
  } else if (form.password.length < 6) {
    errors.password = 'Password must be at least 6 characters'
    valid = false
  }

  if (!form.confirmPassword) {
    errors.confirmPassword = 'Please confirm your new password'
    valid = false
  } else if (form.password !== form.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match'
    valid = false
  }

  return valid
}

async function handleResetPassword() {
  if (!validate()) return

  isSubmitting.value = true
  submitError.value = ''

  try {
    const { error } = await supabase.auth.updateUser({
      password: form.password,
    })

    if (error) throw error

    isSuccess.value = true

    // Clean up session and redirect to login after 3 seconds
    setTimeout(async () => {
      await supabase.auth.signOut()
      router.push({ name: 'login' })
    }, 3500)
  } catch (err) {
    console.error('Password reset update error:', err)
    submitError.value = err.message || 'Failed to update password. Please try again.'
  } finally {
    isSubmitting.value = false
  }
}

function goToLogin() {
  router.push({ name: 'login' })
}

function requestNewLink() {
  router.push({ path: '/login', query: { forgot: 'true' } })
}
</script>

<template>
  <div class="reset-page-container" :class="{ 'dark-mode': isDark }">
    <div class="reset-card-wrapper">
      <!-- Brand Logo Header -->
      <router-link to="/" class="reset-logo-wrap">
        <svg viewBox="0 0 36 36" width="36" height="36" fill="none">
          <rect width="36" height="36" rx="10" fill="#0152cc" />
          <path d="M10 18.5L15.5 24L26.5 12" stroke="white" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span class="reset-brand-title">AssetFlow</span>
      </router-link>

      <!-- Main Card -->
      <div class="reset-card">
        <!-- 1. Checking link token state -->
        <div v-if="isChecking" class="reset-state-box">
          <div class="reset-spinner"></div>
          <p class="reset-state-text">Verifying your secure password reset link...</p>
        </div>

        <!-- 2. Error state (Expired or Invalid Link) -->
        <div v-else-if="linkError && !hasValidSession" class="reset-state-box">
          <div class="reset-icon-circle error">
            <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h2 class="reset-card-title">Reset Link Expired</h2>
          <p class="reset-card-desc">{{ linkError }}</p>

          <div class="reset-btn-row">
            <button class="btn-primary-reset" @click="requestNewLink">
              Request New Link
            </button>
            <button class="btn-secondary-reset" @click="goToLogin">
              Back to Sign In
            </button>
          </div>
        </div>

        <!-- 3. Success state -->
        <div v-else-if="isSuccess" class="reset-state-box">
          <div class="reset-icon-circle success">
            <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.5">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <h2 class="reset-card-title">Password Updated!</h2>
          <p class="reset-card-desc">
            Your password has been securely updated. You will be redirected to the sign in page in a moment.
          </p>

          <button class="btn-primary-reset" @click="goToLogin">
            Sign In Now
          </button>
        </div>

        <!-- 4. Reset Form -->
        <div v-else>
          <div class="reset-card-header">
            <h2 class="reset-card-title">Set New Password</h2>
            <p class="reset-card-desc">
              Please choose a new, strong password to secure your AssetFlow account.
            </p>
          </div>

          <!-- Alert banner -->
          <div v-if="submitError" class="reset-alert-error" role="alert">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{{ submitError }}</span>
          </div>

          <form @submit.prevent="handleResetPassword" class="reset-form" novalidate>
            <!-- New Password -->
            <div class="reset-field-wrap" :class="{ 'has-error': errors.password }">
              <label for="password" class="reset-label">New Password</label>
              <div class="reset-input-box">
                <input
                  id="password"
                  v-model="form.password"
                  :type="showPassword ? 'text' : 'password'"
                  placeholder="Enter new password (min. 6 characters)"
                  required
                  :disabled="isSubmitting"
                  class="reset-input"
                  @input="errors.password = ''"
                />
                <button
                  type="button"
                  class="reset-eye-btn"
                  @click="showPassword = !showPassword"
                  :title="showPassword ? 'Hide password' : 'Show password'"
                  tabindex="-1"
                >
                  <svg v-if="!showPassword" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                </button>
              </div>
              <span v-if="errors.password" class="reset-error-text">{{ errors.password }}</span>
            </div>

            <!-- Confirm Password -->
            <div class="reset-field-wrap" :class="{ 'has-error': errors.confirmPassword }">
              <label for="confirmPassword" class="reset-label">Confirm New Password</label>
              <div class="reset-input-box">
                <input
                  id="confirmPassword"
                  v-model="form.confirmPassword"
                  :type="showConfirmPassword ? 'text' : 'password'"
                  placeholder="Re-enter your new password"
                  required
                  :disabled="isSubmitting"
                  class="reset-input"
                  @input="errors.confirmPassword = ''"
                />
                <button
                  type="button"
                  class="reset-eye-btn"
                  @click="showConfirmPassword = !showConfirmPassword"
                  :title="showConfirmPassword ? 'Hide password' : 'Show password'"
                  tabindex="-1"
                >
                  <svg v-if="!showConfirmPassword" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                </button>
              </div>
              <span v-if="errors.confirmPassword" class="reset-error-text">{{ errors.confirmPassword }}</span>
            </div>

            <!-- Submit Button -->
            <button
              type="submit"
              class="btn-primary-reset"
              :disabled="isSubmitting"
            >
              <span v-if="!isSubmitting">Save New Password</span>
              <span v-else class="reset-spinner-sm"></span>
            </button>

            <!-- Back to login link -->
            <div class="reset-bottom-link-row">
              <button type="button" class="btn-text-link" @click="goToLogin">
                ← Back to Sign In
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- Footer Note -->
      <p class="reset-footer-note">
        AssetFlow Security &bull; Connected with Supabase Authentication
      </p>
    </div>
  </div>
</template>

<style scoped>
.reset-page-container {
  min-height: 100vh;
  width: 100%;
  background: #f4f1eb;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 20px;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
  box-sizing: border-box;
  position: relative;
  overflow: hidden;
}

.reset-page-container::before {
  content: '';
  position: absolute;
  width: 520px;
  height: 520px;
  border: 1px solid rgba(1, 82, 204, 0.12);
  border-radius: 50%;
  top: -240px;
  right: -120px;
  pointer-events: none;
}

.reset-page-container.dark-mode {
  background-color: #0f172a;
  color: #f8fafc;
}

.reset-card-wrapper {
  width: 100%;
  max-width: 440px;
  display: flex;
  flex-direction: column;
  align-items: center;
  position: relative;
  z-index: 1;
}

.reset-logo-wrap {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  margin-bottom: 24px;
}

.reset-brand-title {
  font-size: 24px;
  font-weight: 800;
  color: #0152cc;
  letter-spacing: -0.3px;
}

.dark-mode .reset-brand-title {
  color: #3b82f6;
}

.reset-card {
  width: 100%;
  background: #ffffff;
  border-radius: 20px;
  padding: 32px 28px;
  box-shadow: 0 10px 30px -5px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(0, 0, 0, 0.03);
  border: 1px solid #edf0f4;
  box-sizing: border-box;
}

.dark-mode .reset-card {
  background: #1e293b;
  border-color: #334155;
  box-shadow: 0 15px 35px -5px rgba(0, 0, 0, 0.35);
}

.reset-card-header {
  margin-bottom: 22px;
}

.reset-card-title {
  font-size: 20px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 6px;
  letter-spacing: -0.3px;
}

.dark-mode .reset-card-title {
  color: #f8fafc;
}

.reset-card-desc {
  font-size: 13px;
  color: #64748b;
  margin: 0;
  line-height: 1.5;
}

.dark-mode .reset-card-desc {
  color: #94a3b8;
}

/* State Box (loading, error, success) */
.reset-state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 20px 0;
  gap: 14px;
}

.reset-spinner {
  width: 36px;
  height: 36px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

.reset-spinner-sm {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  display: inline-block;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.reset-state-text {
  font-size: 13.5px;
  color: #64748b;
  margin: 0;
}

.reset-icon-circle {
  width: 58px;
  height: 58px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 6px;
}

.reset-icon-circle.error {
  background: #fef2f2;
  color: #dc2626;
}

.reset-icon-circle.success {
  background: #ecfdf5;
  color: #059669;
}

/* Alert banner */
.reset-alert-error {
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
  margin-bottom: 18px;
}

/* Form */
.reset-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.reset-field-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.reset-label {
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}

.dark-mode .reset-label {
  color: #cbd5e1;
}

.reset-input-box {
  position: relative;
  display: flex;
  align-items: center;
}

.reset-input {
  width: 100%;
  padding: 10px 40px 10px 14px;
  border-radius: 10px;
  border: 1.5px solid #e2e8f0;
  background: #f8fafc;
  color: #0f172a;
  font-size: 13.5px;
  font-family: inherit;
  outline: none;
  transition: all 0.15s ease;
  box-sizing: border-box;
}

.reset-input:focus {
  background: #ffffff;
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.12);
}

.dark-mode .reset-input {
  background: #0f172a;
  border-color: #334155;
  color: #f8fafc;
}

.dark-mode .reset-input:focus {
  background: #1e293b;
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.2);
}

.has-error .reset-input {
  border-color: #ef4444;
  background: #fff5f5;
}

.reset-eye-btn {
  position: absolute;
  right: 12px;
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  padding: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.reset-eye-btn:hover {
  color: #475569;
}

.reset-error-text {
  font-size: 11.5px;
  color: #ef4444;
  font-weight: 600;
  margin-top: 2px;
}

.btn-primary-reset {
  width: 100%;
  padding: 11px 18px;
  border-radius: 10px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-shadow: 0 2px 8px rgba(1, 82, 204, 0.25);
  margin-top: 4px;
}

.btn-primary-reset:hover:not(:disabled) {
  background: #0143a8;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.3);
}

.btn-primary-reset:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.reset-btn-row {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
}

.btn-secondary-reset {
  width: 100%;
  padding: 10px 18px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #475569;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-secondary-reset:hover {
  background: #f1f5f9;
  color: #1e293b;
  border-color: #cbd5e1;
}

.dark-mode .btn-secondary-reset {
  background: #1e293b;
  border-color: #334155;
  color: #94a3b8;
}

.dark-mode .btn-secondary-reset:hover {
  background: #334155;
  color: #f8fafc;
}

.reset-bottom-link-row {
  display: flex;
  justify-content: center;
  margin-top: 8px;
}

.btn-text-link {
  background: none;
  border: none;
  color: #0152cc;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  padding: 4px 8px;
  transition: color 0.15s;
}

.btn-text-link:hover {
  color: #0143a8;
  text-decoration: underline;
}

.reset-footer-note {
  margin-top: 24px;
  font-size: 11.5px;
  color: #94a3b8;
  text-align: center;
}
</style>
