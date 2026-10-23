<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import DashboardLayout from '../components/DashboardLayout.vue'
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
import { deleteAvatarStorage } from '../utils/storageCleanup'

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
  return name
    .split(' ')
    .map(s => s[0] || '')
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

const avatarUrl = computed(() => {
  return profile.value.avatar_url || null
})

const initials = computed(() => {
  return getInitials(profile.value.name || auth.userName || 'User')
})

const joinDate = computed(() => {
  if (!profile.value.created_at) return 'Recently'
  return new Date(profile.value.created_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
})

const lastSignIn = computed(() => {
  if (!profile.value.last_sign_in_at) return 'Active now'
  return new Date(profile.value.last_sign_in_at).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
})

const roleBadgeInfo = computed(() => {
  const r = (profile.value.role || auth.userRole || 'User').toLowerCase()
  if (r.includes('admin')) {
    return {
      name: 'Administrator',
      color: '#4f46e5',
      bg: '#eef2ff',
      icon: '🛡️',
      scope: 'Full workspace administration and security control',
    }
  }
  if (r.includes('lead')) {
    return {
      name: 'Creative Lead',
      color: '#0152cc',
      bg: '#eff6ff',
      icon: '🎯',
      scope: 'Design review, client approvals, and task coordination',
    }
  }
  if (r.includes('designer')) {
    return {
      name: 'Designer',
      color: '#059669',
      bg: '#ecfdf5',
      icon: '🎨',
      scope: 'Deliverable execution, asset creation, and versioning',
    }
  }
  if (r.includes('service')) {
    return {
      name: 'Account Service',
      color: '#d97706',
      bg: '#fffbeb',
      icon: '💼',
      scope: 'Client management, project briefings, and feedback relay',
    }
  }
  return {
    name: profile.value.role || 'Team Member',
    color: '#0284c7',
    bg: '#f0f9ff',
    icon: '👤',
    scope: 'Workspace team collaborator',
  }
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
        role: data.role || auth.userRole || 'User',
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

    setTimeout(() => {
      message.value = ''
    }, 3000)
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
    const oldAvatarUrl = profile.value.avatar_url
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

    // Clean up previous avatar file from storage if present
    if (oldAvatarUrl && oldAvatarUrl !== avatarUrl) {
      deleteAvatarStorage(oldAvatarUrl).catch(e => console.warn('Clean old avatar error:', e))
    }

    profile.value.avatar_url = avatarUrl
    editForm.value.avatar_url = avatarUrl
    message.value = 'Avatar updated!'
    messageType.value = 'success'
    setTimeout(() => {
      message.value = ''
    }, 3000)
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users', filter: `user_id=eq.${userId}` },
        () => {
          loadProfile()
        }
      )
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
  <DashboardLayout>
    <div class="profile-viewport">
      <!-- 1. Header Bar -->
      <div class="profile-top-header">
        <div class="header-left">
          <button class="btn-back-nav" @click="goBack" title="Go back to previous page">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            <span>Back</span>
          </button>
          <div class="header-title-wrap">
            <h1 class="header-title">User Profile</h1>
            <span class="header-chip">Account & Preferences</span>
          </div>
        </div>

        <div class="header-right">
          <button class="btn-quick-edit" @click="openEditModal">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            <span>Edit Profile</span>
          </button>
        </div>
      </div>

      <!-- Toast Feedback Message -->
      <transition name="toast-slide">
        <div v-if="message" class="toast-banner" :class="messageType">
          <span class="toast-indicator"></span>
          <span>{{ message }}</span>
        </div>
      </transition>

      <!-- 2. Loading State -->
      <div v-if="loading" class="profile-loading-panel">
        <div class="modern-spinner"></div>
        <p>Loading your profile...</p>
      </div>

      <!-- 3. Main Modern 2-Column Split Workspace (Zero Scrolling) -->
      <div v-else class="profile-grid-layout">
        <!-- LEFT COLUMN: User Identity Hero Card -->
        <div class="identity-card">
          <!-- Ambient Card Banner Header -->
          <div class="card-ambient-banner">
            <div class="ambient-glow"></div>
          </div>

          <!-- Avatar with Camera Upload Icon -->
          <div class="identity-avatar-container">
            <div class="avatar-ring-wrap">
              <img v-if="avatarUrl" :src="avatarUrl" :alt="profile.name" class="avatar-photo" />
              <div v-else class="avatar-initials-badge">{{ initials }}</div>

              <label class="camera-upload-overlay" title="Upload new avatar image">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
                <input type="file" accept="image/*" @change="handleAvatarUpload" class="file-input-hidden" />
              </label>
            </div>
          </div>

          <!-- Name & Core Info -->
          <div class="identity-main-info">
            <h2 class="identity-name" :title="profile.name">{{ profile.name || 'Unnamed User' }}</h2>
            <p class="identity-email" :title="profile.email">{{ profile.email }}</p>

            <div class="identity-badges-row">
              <span class="role-badge-pill" :style="{ backgroundColor: roleBadgeInfo.bg, color: roleBadgeInfo.color }">
                <span class="role-emoji">{{ roleBadgeInfo.icon }}</span>
                <span>{{ roleBadgeInfo.name }}</span>
              </span>
              <span class="status-badge-pill" :class="{ active: profile.active }">
                <span class="status-pulse-dot"></span>
                <span>{{ profile.active ? 'Active' : 'Inactive' }}</span>
              </span>
            </div>
          </div>

          <!-- Timeline Metrics -->
          <div class="identity-timeline-box">
            <div class="timeline-metric-row">
              <div class="metric-meta-label">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>Joined Workspace</span>
              </div>
              <span class="metric-meta-value">{{ joinDate }}</span>
            </div>

            <div class="timeline-metric-row">
              <div class="metric-meta-label">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span>Last Session</span>
              </div>
              <span class="metric-meta-value">{{ lastSignIn }}</span>
            </div>
          </div>

          <!-- Quick Action -->
          <div class="identity-bottom-action">
            <button class="btn-primary-action-full" @click="openEditModal">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
              <span>Edit Account Details</span>
            </button>
          </div>
        </div>

        <!-- RIGHT COLUMN: Account Information + Telegram Notifications Cards -->
        <div class="details-column">
          <!-- CARD 1: Account Information & Scope -->
          <div class="modern-surface-card">
            <div class="surface-card-header">
              <div class="header-icon-square blue">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </div>
              <div>
                <h3 class="surface-card-title">Account Details</h3>
                <p class="surface-card-sub">Your personal credentials and workspace role scope</p>
              </div>
            </div>

            <div class="info-tiles-grid">
              <div class="info-tile">
                <span class="tile-label">Full Name</span>
                <span class="tile-value">{{ profile.name || 'Not configured' }}</span>
              </div>

              <div class="info-tile">
                <span class="tile-label">Email Address</span>
                <div class="tile-value-wrap">
                  <span class="tile-value text-ellipsis">{{ profile.email }}</span>
                  <span class="verified-tag">Verified</span>
                </div>
              </div>

              <div class="info-tile full-span">
                <div class="tile-split-row">
                  <div>
                    <span class="tile-label">Assigned Role & Responsibilities</span>
                    <span class="tile-value highlight">{{ roleBadgeInfo.name }}</span>
                  </div>
                  <span class="role-desc-chip">{{ roleBadgeInfo.scope }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- CARD 2: Telegram Notifications Integration -->
          <div class="modern-surface-card telegram-surface">
            <div class="surface-card-header space-between">
              <div class="header-title-flex">
                <div class="header-icon-square telegram">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                  </svg>
                </div>
                <div>
                  <h3 class="surface-card-title">Telegram Notifications</h3>
                  <p class="surface-card-sub">Receive instant mobile alerts for assignments, approvals & reviews</p>
                </div>
              </div>

              <span class="tg-status-chip" :class="{ connected: !!telegramChatId }">
                <span class="tg-status-dot"></span>
                <span>{{ telegramChatId ? 'Connected' : 'Not Linked' }}</span>
              </span>
            </div>

            <!-- Connected View -->
            <div v-if="telegramChatId" class="tg-connected-content">
              <div class="tg-chatid-pill">
                <div class="tg-chatid-label">Chat ID:</div>
                <code class="tg-code-value">{{ telegramChatId }}</code>
                <span class="active-badge">Syncing alerts</span>
              </div>

              <div class="tg-action-buttons">
                <button
                  type="button"
                  class="btn-tg-action test"
                  :disabled="isTestingTelegram"
                  @click="testTelegramAlert"
                >
                  <span v-if="isTestingTelegram" class="btn-spinner-sm"></span>
                  <svg v-else viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  <span>{{ isTestingTelegram ? 'Sending Test...' : 'Send Test Alert' }}</span>
                </button>

                <button type="button" class="btn-tg-action disconnect" @click="unlinkTelegram">
                  <span>Disconnect</span>
                </button>
              </div>
            </div>

            <!-- Not Connected View -->
            <div v-else class="tg-unconnected-content">
              <div class="tg-connect-actions-grid">
                <button
                  type="button"
                  class="btn-tg-oneclick"
                  :class="{ polling: isPairingPolling }"
                  @click="openTelegramDeepLink"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                  </svg>
                  <span v-if="isPairingPolling" class="btn-spinner-sm"></span>
                  <span>{{ isPairingPolling ? 'Waiting for /start in Telegram...' : '1-Click Connect Telegram' }}</span>
                </button>

                <div class="tg-manual-input-wrap">
                  <input
                    v-model="manualTelegramInput"
                    type="text"
                    placeholder="Or enter @username / Chat ID"
                    class="tg-input"
                    @keyup.enter="linkManualTelegram"
                  />
                  <button
                    type="button"
                    class="btn-tg-link-inline"
                    :disabled="!manualTelegramInput.trim() || isManualLinking"
                    @click="linkManualTelegram"
                  >
                    {{ isManualLinking ? '...' : 'Link' }}
                  </button>
                </div>
              </div>
            </div>

            <!-- Result Feedback Toast -->
            <transition name="fade">
              <div v-if="telegramTestResult" class="tg-inline-alert" :class="{ success: telegramTestResult.success, error: !telegramTestResult.success }">
                <span class="tg-alert-text">{{ telegramTestResult.message }}</span>
              </div>
            </transition>
          </div>
        </div>
      </div>
    </div>

    <!-- ====== EDIT PROFILE MODAL ====== -->
    <Teleport to="body">
      <Transition name="modal-fade">
        <div v-if="showEditModal" class="modal-backdrop-overlay" @click.self="showEditModal = false">
          <div class="modal-compact-card">
            <div class="modal-card-header">
              <div class="modal-header-icon">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              </div>
              <div class="modal-header-text">
                <h3>Edit Profile</h3>
                <p>Update your display name and avatar photo</p>
              </div>
              <button class="btn-modal-close" @click="showEditModal = false">✕</button>
            </div>

            <form @submit.prevent="saveProfile" class="modal-form-content">
              <div class="form-field-group">
                <label class="field-label">Display Name <span class="required">*</span></label>
                <input
                  v-model="editForm.name"
                  type="text"
                  placeholder="Enter full display name"
                  class="field-input"
                  required
                />
              </div>

              <div class="form-field-group">
                <label class="field-label">Avatar Image URL</label>
                <input
                  v-model="editForm.avatar_url"
                  type="url"
                  placeholder="https://example.com/avatar.jpg"
                  class="field-input"
                />
                <span class="field-hint">You can also upload an image directly via the camera icon on your avatar.</span>
              </div>

              <div class="form-field-row">
                <div class="form-field-group flex-1">
                  <label class="field-label">Email (Read Only)</label>
                  <input :value="profile.email" type="email" disabled class="field-input disabled" />
                </div>
                <div class="form-field-group flex-1">
                  <label class="field-label">Role (Assigned)</label>
                  <input :value="roleBadgeInfo.name" type="text" disabled class="field-input disabled" />
                </div>
              </div>

              <div class="modal-card-footer">
                <button type="button" class="btn-modal-cancel" @click="showEditModal = false">Cancel</button>
                <button type="submit" class="btn-modal-save" :disabled="saving">
                  <span v-if="saving" class="btn-spinner-sm"></span>
                  <span>{{ saving ? 'Saving Changes...' : 'Save Profile' }}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </Transition>
    </Teleport>
  </DashboardLayout>
</template>

<style scoped>
/* Viewport Layout: Strict 100vh constraint, no vertical scrollbar on desktop */
.profile-viewport {
  height: calc(100vh - 64px);
  max-height: calc(100vh - 64px);
  display: flex;
  flex-direction: column;
  padding: 16px 28px 20px;
  background-color: #f8fafc;
  box-sizing: border-box;
  overflow: hidden;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
}

/* 1. Header Bar */
.profile-top-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 14px;
}

.btn-back-nav {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-back-nav:hover {
  background: #f1f5f9;
  color: #0f172a;
  border-color: #cbd5e1;
}

.header-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.header-title {
  font-size: 21px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.4px;
}

.header-chip {
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 999px;
  background: #eff6ff;
  color: #0152cc;
}

.btn-quick-edit {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0152cc;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}

.btn-quick-edit:hover {
  background: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}

/* Toast Message */
.toast-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 12px;
  flex-shrink: 0;
}

.toast-banner.success {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}

.toast-banner.error {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}

.toast-indicator {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.toast-slide-enter-active,
.toast-slide-leave-active {
  transition: all 0.2s ease;
}

.toast-slide-enter-from,
.toast-slide-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

/* Loading Panel */
.profile-loading-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: #64748b;
  font-size: 13.5px;
}

.modern-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e2e8f0;
  border-top-color: #0152cc;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* 2-Column Balanced Grid Layout (Zero Scrolling) */
.profile-grid-layout {
  flex: 1;
  display: grid;
  grid-template-columns: 320px 1fr;
  gap: 20px;
  min-height: 0;
  box-sizing: border-box;
}

/* LEFT COLUMN: User Identity Card */
.identity-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 8px 24px rgba(15, 23, 42, 0.03);
  position: relative;
}

.card-ambient-banner {
  height: 80px;
  background: linear-gradient(135deg, #0152cc 0%, #4338ca 50%, #6366f1 100%);
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
}

.ambient-glow {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 80% 20%, rgba(255, 255, 255, 0.25) 0%, transparent 60%);
}

.identity-avatar-container {
  display: flex;
  justify-content: center;
  margin-top: -46px;
  position: relative;
  z-index: 2;
  flex-shrink: 0;
}

.avatar-ring-wrap {
  position: relative;
  width: 90px;
  height: 90px;
}

.avatar-photo {
  width: 90px;
  height: 90px;
  border-radius: 50%;
  object-fit: cover;
  border: 4px solid #ffffff;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
}

.avatar-initials-badge {
  width: 90px;
  height: 90px;
  border-radius: 50%;
  background: linear-gradient(135deg, #0152cc 0%, #4338ca 100%);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32px;
  font-weight: 800;
  border: 4px solid #ffffff;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
}

.camera-upload-overlay {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #0152cc;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 2px solid #ffffff;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
  transition: all 0.15s ease;
}

.camera-upload-overlay:hover {
  background: #0143a8;
  transform: scale(1.08);
}

.file-input-hidden {
  display: none;
}

.identity-main-info {
  text-align: center;
  padding: 10px 18px 0;
  flex-shrink: 0;
}

.identity-name {
  font-size: 17px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.identity-email {
  font-size: 12px;
  color: #64748b;
  margin: 2px 0 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.identity-badges-row {
  display: flex;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
}

.role-badge-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.status-badge-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: #f1f5f9;
  color: #64748b;
}

.status-badge-pill.active {
  background: #ecfdf5;
  color: #047857;
}

.status-pulse-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.25);
}

.identity-timeline-box {
  margin: 14px 16px 0;
  padding: 12px 14px;
  background: #f8fafc;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  flex: 1;
  justify-content: center;
}

.timeline-metric-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
}

.metric-meta-label {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #64748b;
  font-weight: 600;
}

.metric-meta-value {
  color: #0f172a;
  font-weight: 700;
}

.identity-bottom-action {
  padding: 14px 16px;
  flex-shrink: 0;
}

.btn-primary-action-full {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 10px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  box-shadow: 0 2px 6px rgba(1, 82, 204, 0.2);
}

.btn-primary-action-full:hover {
  background: #0143a8;
}

/* RIGHT COLUMN: Stack of 2 Compact Cards */
.details-column {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
}

.modern-surface-card {
  background: #ffffff;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 6px 18px rgba(15, 23, 42, 0.02);
  flex: 1;
  min-height: 0;
  justify-content: space-between;
}

.surface-card-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
  flex-shrink: 0;
}

.surface-card-header.space-between {
  justify-content: space-between;
}

.header-title-flex {
  display: flex;
  align-items: center;
  gap: 12px;
}

.header-icon-square {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.header-icon-square.blue {
  background: #eff6ff;
  color: #0152cc;
}

.header-icon-square.telegram {
  background: #f0f9ff;
  color: #0284c7;
}

.surface-card-title {
  font-size: 14.5px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  line-height: 1.25;
}

.surface-card-sub {
  font-size: 11.5px;
  color: #64748b;
  margin: 1px 0 0;
}

/* Info Tiles Grid */
.info-tiles-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  flex: 1;
}

.info-tile {
  background: #f8fafc;
  border: 1px solid #eef2f6;
  border-radius: 10px;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}

.info-tile.full-span {
  grid-column: span 2;
}

.tile-label {
  font-size: 10.5px;
  font-weight: 700;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  margin-bottom: 3px;
}

.tile-value {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.tile-value.highlight {
  color: #0152cc;
}

.tile-value-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.text-ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.verified-tag {
  font-size: 9.5px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: 4px;
  background: #dcfce7;
  color: #15803d;
  text-transform: uppercase;
}

.tile-split-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.role-desc-chip {
  font-size: 11px;
  font-weight: 600;
  color: #475569;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  padding: 4px 10px;
  border-radius: 6px;
}

/* Telegram Surface */
.tg-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: #f1f5f9;
  color: #64748b;
}

.tg-status-chip.connected {
  background: #ecfdf5;
  color: #059669;
}

.tg-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.tg-connected-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  padding: 10px 14px;
  background: #f8fafc;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  flex: 1;
}

.tg-chatid-pill {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tg-chatid-label {
  font-size: 11.5px;
  font-weight: 700;
  color: #64748b;
}

.tg-code-value {
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  background: #eff6ff;
  padding: 2px 7px;
  border-radius: 5px;
}

.active-badge {
  font-size: 10.5px;
  font-weight: 600;
  color: #059669;
}

.tg-action-buttons {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-tg-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-tg-action.test {
  border: 1px solid #bfdbfe;
  background: #eff6ff;
  color: #0152cc;
}

.btn-tg-action.test:hover {
  background: #0152cc;
  color: #ffffff;
  border-color: #0152cc;
}

.btn-tg-action.disconnect {
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
}

.btn-tg-action.disconnect:hover {
  background: #fee2e2;
  color: #dc2626;
  border-color: #fca5a5;
}

/* Telegram Unconnected View */
.tg-unconnected-content {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  justify-content: center;
}

.tg-connect-actions-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.btn-tg-oneclick {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 9px 14px;
  border-radius: 9px;
  border: none;
  background: #0284c7;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
  box-shadow: 0 2px 6px rgba(2, 132, 199, 0.2);
}

.btn-tg-oneclick:hover {
  background: #0369a1;
}

.btn-tg-oneclick.polling {
  background: #0369a1;
  opacity: 0.9;
}

.tg-manual-input-wrap {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 9px;
  padding: 2px 4px 2px 10px;
}

.tg-input {
  flex: 1;
  border: none;
  background: transparent;
  font-size: 11.5px;
  color: #0f172a;
  outline: none;
  min-width: 0;
}

.btn-tg-link-inline {
  padding: 5px 10px;
  border-radius: 6px;
  border: none;
  background: #0f172a;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-tg-link-inline:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.tg-inline-alert {
  margin-top: 6px;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
}

.tg-inline-alert.success {
  background: #f0fdf4;
  color: #16a34a;
  border: 1px solid #bbf7d0;
}

.tg-inline-alert.error {
  background: #fef2f2;
  color: #dc2626;
  border: 1px solid #fecaca;
}

.btn-spinner-sm {
  width: 12px;
  height: 12px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

/* ====== MODAL DIALOG ====== */
.modal-backdrop-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  font-family: 'Quicksand', system-ui, sans-serif;
}

.modal-compact-card {
  background: #ffffff;
  border-radius: 18px;
  width: 100%;
  max-width: 480px;
  overflow: hidden;
  box-shadow: 0 20px 40px -10px rgba(0, 0, 0, 0.25);
  animation: modalScale 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes modalScale {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}

.modal-card-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 22px;
  background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);
  border-bottom: 1px solid #edf0f4;
}

.modal-header-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: #eff6ff;
  color: #0152cc;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.modal-header-text {
  flex: 1;
}

.modal-header-text h3 {
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.modal-header-text p {
  font-size: 11.5px;
  color: #64748b;
  margin: 1px 0 0;
}

.btn-modal-close {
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
}

.btn-modal-close:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.modal-form-content {
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.form-field-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.form-field-row {
  display: flex;
  gap: 12px;
}

.flex-1 {
  flex: 1;
}

.field-label {
  font-size: 11.5px;
  font-weight: 700;
  color: #334155;
}

.required {
  color: #ef4444;
}

.field-input {
  width: 100%;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #fcfdfe;
  font-size: 12.5px;
  color: #0f172a;
  font-family: inherit;
  outline: none;
  box-sizing: border-box;
}

.field-input:focus {
  border-color: #0152cc;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.field-input.disabled {
  background: #f1f5f9;
  color: #64748b;
  cursor: not-allowed;
}

.field-hint {
  font-size: 10.5px;
  color: #94a3b8;
}

.modal-card-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
  margin-top: 4px;
}

.btn-modal-cancel {
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.btn-modal-cancel:hover {
  background: #f8fafc;
}

.btn-modal-save {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 16px;
  border-radius: 8px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.btn-modal-save:hover:not(:disabled) {
  background: #0143a8;
}

.btn-modal-save:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Modal Animations */
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.2s ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}

/* Responsive adjustment for small laptop/mobile */
@media (max-height: 640px), (max-width: 900px) {
  .profile-viewport {
    height: auto !important;
    max-height: none !important;
    overflow-y: auto !important;
  }
  .profile-grid-layout {
    grid-template-columns: 1fr;
  }
}
</style>