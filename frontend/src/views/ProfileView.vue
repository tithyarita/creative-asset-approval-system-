<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { supabase } from '../lib/supabase'
import {
  getTelegramDeepLink,
  checkForTelegramPairing,
  linkTelegramChatIdToUser,
  sendTestNotification,
  DEFAULT_BOT_TOKEN,
  BOT_USERNAME,
} from '../services/telegramService'

const router = useRouter()
const auth = useAuthStore()

const loading = ref(false)
const saving = ref(false)
const message = ref('')
const messageType = ref('success')

// Telegram Integration State
const telegramChatId = ref('')
const isPairingPolling = ref(false)
const isTestingTelegram = ref(false)
const telegramTestResult = ref(null)
const manualTelegramInput = ref('')
const isManualLinking = ref(false)
let pollTimer = null

const profile = ref({
  name: '',
  email: '',
  role: '',
  avatar_url: '',
  active: true,
  created_at: '',
  last_sign_in_at: '',
  telegram_chat_id: '',
})

const editForm = ref({
  name: '',
  avatar_url: '',
})

const showEditModal = ref(false)

function getInitials(name) {
  if (!name) return 'U'
  return name.split(' ').map(s => s[0] || '').slice(0, 2).join('').toUpperCase()
}

const avatarUrl = computed(() => {
  return profile.value.avatar_url || null
})

const initials = computed(() => {
  return getInitials(profile.value.name || 'User')
})

const joinDate = computed(() => {
  if (!profile.value.created_at) return 'N/A'
  return new Date(profile.value.created_at).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  })
})

const lastSignIn = computed(() => {
  if (!profile.value.last_sign_in_at) return 'N/A'
  return new Date(profile.value.last_sign_in_at).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
})

async function loadProfile() {
  loading.value = true
  try {
    const userId = auth.user?.id
    if (!userId) {
      router.push({ name: 'login' })
      return
    }

    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('user_id', userId)
      .single()

    if (error) throw error

    if (data) {
      profile.value = {
        name: data.name || '',
        email: data.email || auth.user?.email || '',
        role: data.role || 'User',
        avatar_url: data.avatar_url || '',
        active: data.active !== false,
        created_at: data.created_at || '',
        last_sign_in_at: data.last_sign_in_at || '',
        telegram_chat_id: data.telegram_chat_id || '',
      }
      telegramChatId.value = data.telegram_chat_id || ''
      editForm.value = {
        name: data.name || '',
        avatar_url: data.avatar_url || '',
      }
    }
  } catch (err) {
    console.error('loadProfile error', err)
    message.value = 'Failed to load profile'
    messageType.value = 'error'
  } finally {
    loading.value = false
  }
}

function openTelegramDeepLink() {
  const userId = auth.user?.id
  if (!userId) return
  window.open(getTelegramDeepLink(userId), '_blank')
  startPairingPoll()
}

function startPairingPoll() {
  if (isPairingPolling.value) return
  isPairingPolling.value = true
  telegramTestResult.value = null

  let attempts = 0
  if (pollTimer) clearInterval(pollTimer)

  pollTimer = setInterval(async () => {
    attempts++
    const userId = auth.user?.id
    if (!userId) return
    const result = await checkForTelegramPairing(userId)
    if (result.paired) {
      clearInterval(pollTimer)
      isPairingPolling.value = false
      telegramChatId.value = result.chatId
      profile.value.telegram_chat_id = result.chatId
      telegramTestResult.value = {
        success: true,
        message: `🎉 Telegram account successfully linked (${result.title || result.username || result.chatId})!`,
      }
    } else if (attempts >= 20) {
      clearInterval(pollTimer)
      isPairingPolling.value = false
    }
  }, 3000)
}

async function linkManualTelegram() {
  if (!manualTelegramInput.value.trim()) return
  isManualLinking.value = true
  telegramTestResult.value = null
  try {
    const raw = manualTelegramInput.value.trim()
    const userId = auth.user?.id
    if (userId) {
      await linkTelegramChatIdToUser(userId, raw)
    }
    telegramChatId.value = raw
    profile.value.telegram_chat_id = raw
    telegramTestResult.value = {
      success: true,
      message: `Linked to "${raw}". Click "Send Test Alert" to verify!`,
    }
    manualTelegramInput.value = ''
  } catch (err) {
    telegramTestResult.value = {
      success: false,
      message: `Failed to link: ${err.message}`,
    }
  } finally {
    isManualLinking.value = false
  }
}

async function unlinkTelegram() {
  if (confirm('Are you sure you want to unlink Telegram notifications?')) {
    const userId = auth.user?.id
    if (userId) {
      await linkTelegramChatIdToUser(userId, '')
    }
    telegramChatId.value = ''
    profile.value.telegram_chat_id = ''
    telegramTestResult.value = null
  }
}

async function testTelegramAlert() {
  if (!telegramChatId.value) return
  isTestingTelegram.value = true
  telegramTestResult.value = null
  try {
    const res = await sendTestNotification(DEFAULT_BOT_TOKEN, telegramChatId.value)
    if (res.success) {
      telegramTestResult.value = {
        success: true,
        message: '✅ Test notification delivered to your Telegram app!',
      }
    } else {
      telegramTestResult.value = {
        success: false,
        message: `❌ ${res.error || 'Failed to deliver test message.'}`,
      }
    }
  } catch (err) {
    telegramTestResult.value = {
      success: false,
      message: `❌ Error: ${err.message || err}`,
    }
  } finally {
    isTestingTelegram.value = false
  }
}

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})

function openEditModal() {
  editForm.value = {
    name: profile.value.name,
    avatar_url: profile.value.avatar_url,
  }
  showEditModal.value = true
  message.value = ''
}

async function saveProfile() {
  if (!editForm.value.name.trim()) {
    message.value = 'Name is required'
    messageType.value = 'error'
    return
  }

  saving.value = true
  message.value = ''
  try {
    const userId = auth.user?.id
    if (!userId) throw new Error('Not authenticated')

    const { error } = await supabase
      .from('users')
      .update({
        name: editForm.value.name.trim(),
        avatar_url: editForm.value.avatar_url || null,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)

    if (error) throw error

    profile.value.name = editForm.value.name.trim()
    profile.value.avatar_url = editForm.value.avatar_url || ''

    showEditModal.value = false
    message.value = 'Profile updated successfully!'
    messageType.value = 'success'

    setTimeout(() => { message.value = '' }, 3000)
  } catch (err) {
    console.error('saveProfile error', err)
    message.value = 'Failed to update profile: ' + (err.message || err)
    messageType.value = 'error'
  } finally {
    saving.value = false
  }
}

async function handleAvatarUpload(e) {
  const file = e.target.files?.[0]
  if (!file) return

  if (!file.type.startsWith('image/')) {
    message.value = 'Please select an image file'
    messageType.value = 'error'
    return
  }

  if (file.size > 2 * 1024 * 1024) {
    message.value = 'Image must be less than 2MB'
    messageType.value = 'error'
    return
  }

  saving.value = true
  try {
    const userId = auth.user?.id
    const fileExt = file.name.split('.').pop()
    const filePath = `avatars/${userId}-${Date.now()}.${fileExt}`

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, file, {
        contentType: file.type,
        upsert: true,
      })

    if (uploadError) throw uploadError

    const { data: urlData } = supabase.storage
      .from('avatars')
      .getPublicUrl(filePath)

    const avatarUrl = urlData?.publicUrl || ''

    const { error: updateError } = await supabase
      .from('users')
      .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
      .eq('user_id', userId)

    if (updateError) throw updateError

    profile.value.avatar_url = avatarUrl
    editForm.value.avatar_url = avatarUrl
    message.value = 'Avatar updated!'
    messageType.value = 'success'
    setTimeout(() => { message.value = '' }, 3000)
  } catch (err) {
    console.error('avatar upload error', err)
    message.value = 'Failed to upload avatar: ' + (err.message || err)
    messageType.value = 'error'
  } finally {
    saving.value = false
  }
}

function goBack() {
  router.back()
}

let userRealtimeChannel = null

onMounted(() => {
  loadProfile()

  const userId = auth.user?.id
  if (userId) {
    userRealtimeChannel = supabase
      .channel(`profile-sync-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users', filter: `user_id=eq.${userId}` }, () => {
        loadProfile()
      })
      .subscribe()
  }
})

onBeforeUnmount(() => {
  if (userRealtimeChannel) {
    supabase.removeChannel(userRealtimeChannel)
    userRealtimeChannel = null
  }
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
})
</script>

<template>
  <div class="profile-page">
    <div class="profile-container">
      <!-- Header -->
      <div class="profile-header">
        <button class="back-btn" @click="goBack">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
          Back
        </button>
        <h1 class="page-title">My Profile</h1>
      </div>

      <!-- Message -->
      <div v-if="message" class="message-banner" :class="messageType">
        {{ message }}
      </div>

      <!-- Loading -->
      <div v-if="loading" class="loading-state">
        <div class="spinner"></div>
        <p>Loading profile...</p>
      </div>

      <!-- Profile Card -->
      <div v-else class="profile-card">
        <!-- Avatar Section -->
        <div class="avatar-section">
          <div class="avatar-wrapper">
            <img v-if="avatarUrl" :src="avatarUrl" :alt="profile.name" class="profile-avatar" />
            <div v-else class="profile-avatar-fallback">{{ initials }}</div>
            <label class="avatar-upload-btn" title="Change avatar">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                <circle cx="12" cy="13" r="4"/>
              </svg>
              <input type="file" accept="image/*" @change="handleAvatarUpload" class="avatar-input" />
            </label>
          </div>
          <h2 class="profile-name">{{ profile.name || 'No Name' }}</h2>
          <span class="profile-role-badge">{{ profile.role }}</span>
        </div>

        <!-- Profile Details -->
        <div class="profile-details">
          <div class="detail-section">
            <h3 class="section-title">Account Information</h3>
            <div class="detail-grid">
              <div class="detail-item">
                <span class="detail-label">Full Name</span>
                <span class="detail-value">{{ profile.name || 'Not set' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Email</span>
                <span class="detail-value">{{ profile.email || auth.user?.email || 'Not set' }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Role</span>
                <span class="detail-value">{{ profile.role }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Status</span>
                <span class="detail-value">
                  <span class="status-dot" :class="{ active: profile.active }"></span>
                  {{ profile.active ? 'Active' : 'Inactive' }}
                </span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Member Since</span>
                <span class="detail-value">{{ joinDate }}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Last Sign In</span>
                <span class="detail-value">{{ lastSignIn }}</span>
              </div>
            </div>
          </div>

          <!-- Telegram Notification Integration Section -->
          <div class="detail-section telegram-profile-section">
            <div class="section-title-row">
              <div class="tg-title-brand">
                <div class="tg-mini-icon">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
                  </svg>
                </div>
                <h3 class="section-title">Telegram Notifications</h3>
              </div>
              <span class="tg-status-tag" :class="{ connected: !!telegramChatId }">
                <span class="dot"></span>
                {{ telegramChatId ? 'Connected' : 'Not Linked' }}
              </span>
            </div>

            <!-- If Connected -->
            <div v-if="telegramChatId" class="tg-connected-box">
              <div class="tg-connected-info">
                <span class="tg-connected-txt">Connected: <code>{{ telegramChatId }}</code></span>
                <p class="tg-sub-txt">You will receive instant alerts for your projects, assignments, and review feedback.</p>
              </div>
              <div class="tg-connected-btns">
                <button type="button" class="btn-tg-test" :disabled="isTestingTelegram" @click="testTelegramAlert">
                  <span v-if="isTestingTelegram" class="btn-spinner-sm"></span>
                  <span v-else>🔔 Test Alert</span>
                </button>
                <button type="button" class="btn-tg-unlink" @click="unlinkTelegram">
                  Disconnect
                </button>
              </div>
            </div>

            <!-- If Not Connected -->
            <div v-else class="tg-connect-box">
              <p class="tg-connect-desc">
                Link your Telegram account in 1 click to get instant alerts on your phone whenever tasks or reviews are assigned to you.
              </p>

              <div class="tg-actions-row">
                <button
                  type="button"
                  class="btn-tg-connect-main"
                  :class="{ polling: isPairingPolling }"
                  @click="openTelegramDeepLink"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
                  </svg>
                  <span v-if="isPairingPolling" class="btn-spinner-sm"></span>
                  <span>{{ isPairingPolling ? 'Waiting for START on Telegram...' : '⚡ 1-Click Connect Telegram' }}</span>
                </button>
              </div>

              <!-- Manual Fallback -->
              <div class="tg-manual-row">
                <input
                  v-model="manualTelegramInput"
                  type="text"
                  placeholder="Or enter @username or Chat ID"
                  class="tg-manual-input"
                  @keyup.enter="linkManualTelegram"
                />
                <button
                  type="button"
                  class="btn-tg-manual-link"
                  :disabled="!manualTelegramInput.trim() || isManualLinking"
                  @click="linkManualTelegram"
                >
                  {{ isManualLinking ? 'Linking...' : 'Link' }}
                </button>
              </div>
            </div>

            <!-- Result Feedback -->
            <div v-if="telegramTestResult" class="tg-result-msg" :class="{ success: telegramTestResult.success, error: !telegramTestResult.success }">
              {{ telegramTestResult.message }}
            </div>
          </div>
        </div>

        <!-- Actions -->
        <div class="profile-actions">
          <button class="btn-primary" @click="openEditModal">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
            Edit Profile
          </button>
        </div>
      </div>
    </div>

    <!-- ====== EDIT PROFILE MODAL ====== -->
    <div v-if="showEditModal" class="modal-overlay" @click.self="showEditModal = false">
      <div class="modal-card">
        <div class="modal-header">
          <h2>Edit Profile</h2>
          <button class="modal-close" @click="showEditModal = false">✕</button>
        </div>
        <form @submit.prevent="saveProfile" class="modal-body-form">
          <div class="form-group">
            <label>Full Name <span class="req">*</span></label>
            <input v-model="editForm.name" type="text" placeholder="Enter your full name" required />
          </div>
          <div class="form-group">
            <label>Avatar URL</label>
            <input v-model="editForm.avatar_url" type="url" placeholder="https://example.com/avatar.jpg" />
            <p class="form-hint">Or upload an image using the camera icon on your profile avatar.</p>
          </div>
          <div class="form-group">
            <label>Email</label>
            <input :value="profile.email || auth.user?.email || ''" type="email" disabled class="input-disabled" />
            <p class="form-hint">Email cannot be changed here.</p>
          </div>
          <div class="form-group">
            <label>Role</label>
            <input :value="profile.role" type="text" disabled class="input-disabled" />
            <p class="form-hint">Role is assigned by an administrator.</p>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn-cancel" @click="showEditModal = false">Cancel</button>
            <button type="submit" class="btn-primary" :disabled="saving">
              {{ saving ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.profile-page {
  min-height: 100vh;
  background: #f5f7fa;
  display: flex;
  justify-content: center;
  padding: 40px 20px;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

.profile-container {
  width: 100%;
  max-width: 640px;
}

.profile-header {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: white;
  border: 1px solid #e2e8f0;
  padding: 8px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  font-family: inherit;
  transition: all 0.15s;
}

.back-btn:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
}

.page-title {
  font-size: 22px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.message-banner {
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  margin-bottom: 20px;
}

.message-banner.success {
  background: #f0fdf4;
  color: #16a34a;
  border: 1px solid #bbf7d0;
}

.message-banner.error {
  background: #fef2f2;
  color: #dc2626;
  border: 1px solid #fecaca;
}

.loading-state {
  text-align: center;
  padding: 60px;
  color: #64748b;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  margin: 0 auto 12px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.profile-card {
  background: white;
  border-radius: 16px;
  border: 1px solid #edf0f4;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0,0,0,0.04);
}

.avatar-section {
  text-align: center;
  padding: 40px 24px 24px;
  background: linear-gradient(180deg, #f0f7ff 0%, #ffffff 100%);
  border-bottom: 1px solid #f1f5f9;
}

.avatar-wrapper {
  position: relative;
  display: inline-block;
  margin-bottom: 16px;
}

.profile-avatar {
  width: 96px;
  height: 96px;
  border-radius: 50%;
  object-fit: cover;
  border: 4px solid white;
  box-shadow: 0 4px 12px rgba(0,0,0,0.1);
}

.profile-avatar-fallback {
  width: 96px;
  height: 96px;
  border-radius: 50%;
  background: linear-gradient(135deg, #0152cc, #4f46e5);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32px;
  font-weight: 700;
  border: 4px solid white;
  box-shadow: 0 4px 12px rgba(0,0,0,0.1);
}

.avatar-upload-btn {
  position: absolute;
  bottom: 4px;
  right: 4px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 2px solid white;
  box-shadow: 0 2px 6px rgba(0,0,0,0.15);
  transition: background 0.15s;
}

.avatar-upload-btn:hover {
  background: #0043aa;
}

.avatar-input {
  display: none;
}

.profile-name {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 8px;
}

.profile-role-badge {
  display: inline-block;
  padding: 4px 12px;
  border-radius: 12px;
  background: #eff6ff;
  color: #0152cc;
  font-size: 12px;
  font-weight: 600;
}

.profile-details {
  padding: 24px;
}

.section-title {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 16px;
  padding-bottom: 8px;
  border-bottom: 1px solid #f1f5f9;
}

.detail-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.detail-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.detail-label {
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.detail-value {
  font-size: 14px;
  font-weight: 500;
  color: #334155;
  display: flex;
  align-items: center;
  gap: 6px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #94a3b8;
}

.status-dot.active {
  background: #22c55e;
}

.profile-actions {
  padding: 0 24px 24px;
  display: flex;
  justify-content: center;
}

.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #0152cc;
  color: white;
  border: none;
  padding: 10px 20px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.15s;
}

.btn-primary:hover {
  background: #0043aa;
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* ===== MODAL ===== */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-card {
  background: white;
  border-radius: 14px;
  width: 480px;
  max-width: 90vw;
  max-height: 85vh;
  overflow-y: auto;
  box-shadow: 0 25px 50px rgba(0,0,0,0.15);
  animation: slideUp 0.25s ease;
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px 24px;
  border-bottom: 1px solid #f1f5f9;
}

.modal-header h2 {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.modal-close {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: none;
  background: #f3f4f6;
  color: #6b7280;
  cursor: pointer;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-close:hover {
  background: #e5e7eb;
}

.modal-body-form {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}

.req {
  color: #ef4444;
}

.form-group input {
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px 12px;
  font-size: 13px;
  outline: none;
  font-family: inherit;
  width: 100%;
  box-sizing: border-box;
}

.form-group input:focus {
  border-color: #0152cc;
}

.input-disabled {
  background: #f8fafc;
  color: #94a3b8;
  cursor: not-allowed;
}

.form-hint {
  font-size: 11px;
  color: #94a3b8;
  margin: 0;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 8px;
  padding-top: 16px;
  border-top: 1px solid #f1f5f9;
}

.btn-cancel {
  padding: 10px 20px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: white;
  color: #64748b;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}

.btn-cancel:hover {
  background: #f8fafc;
}

@media (max-width: 640px) {
  .profile-page {
    padding: 20px 16px;
  }
  .detail-grid {
    grid-template-columns: 1fr;
  }
}

/* Telegram Profile Section */
.telegram-profile-section {
  border-top: 1px solid #f1f5f9;
  padding-top: 24px;
  margin-top: 12px;
}

.section-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.tg-title-brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.tg-mini-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: #0088cc;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
}

.tg-status-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  background: #f1f5f9;
  color: #64748b;
}

.tg-status-tag .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #94a3b8;
}

.tg-status-tag.connected {
  background: #ecfdf5;
  color: #065f46;
}

.tg-status-tag.connected .dot {
  background: #10b981;
}

.tg-connected-box {
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  border-radius: 12px;
  padding: 16px 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.tg-connected-txt {
  font-size: 13.5px;
  font-weight: 700;
  color: #065f46;
}

.tg-connected-txt code {
  background: #dcfce7;
  padding: 2px 6px;
  border-radius: 4px;
  font-family: monospace;
}

.tg-sub-txt {
  font-size: 12px;
  color: #047857;
  margin: 4px 0 0;
}

.tg-connected-btns {
  display: flex;
  gap: 8px;
}

.btn-tg-test {
  padding: 6px 14px;
  border-radius: 8px;
  border: 1px solid #a7f3d0;
  background: white;
  color: #065f46;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.btn-tg-test:hover:not(:disabled) {
  background: #dcfce7;
}

.btn-tg-unlink {
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid #fecaca;
  background: white;
  color: #dc2626;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.btn-tg-unlink:hover {
  background: #fee2e2;
}

.tg-connect-box {
  background: #f0f9ff;
  border: 1px solid #bae6fd;
  border-radius: 12px;
  padding: 18px 20px;
}

.tg-connect-desc {
  font-size: 12.5px;
  color: #0369a1;
  margin: 0 0 14px;
  line-height: 1.4;
}

.tg-actions-row {
  margin-bottom: 12px;
}

.btn-tg-connect-main {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px;
  border-radius: 10px;
  border: none;
  background: #0088cc;
  color: white;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(0, 136, 204, 0.25);
  transition: all 0.15s ease;
}

.btn-tg-connect-main:hover {
  background: #0077b5;
  transform: translateY(-1px);
}

.btn-tg-connect-main.polling {
  background: #0284c7;
}

.tg-manual-row {
  display: flex;
  gap: 8px;
}

.tg-manual-input {
  flex: 1;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  background: white;
  font-size: 12px;
  font-family: inherit;
  outline: none;
}

.tg-manual-input:focus {
  border-color: #0088cc;
}

.btn-tg-manual-link {
  padding: 8px 14px;
  border-radius: 8px;
  border: none;
  background: #334155;
  color: white;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.btn-tg-manual-link:hover:not(:disabled) {
  background: #0f172a;
}

.btn-tg-manual-link:disabled {
  opacity: 0.6;
}

.tg-result-msg {
  margin-top: 12px;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 700;
}

.tg-result-msg.success {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}

.tg-result-msg.error {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}

.btn-spinner-sm {
  width: 12px;
  height: 12px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: white;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>