<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import { useAuthStore } from '../../stores/auth'
import {
  getTelegramConfig,
  saveTelegramConfig,
  sendTestNotification,
  getTelegramDeepLink,
  checkForTelegramPairing,
  getUserTelegramChatId,
  linkTelegramChatIdToUser,
  BOT_USERNAME,
} from '../../services/telegramService'

const authStore = useAuthStore()

// State
const telegramForm = ref(getTelegramConfig())
const userChatId = ref('')
const isPairingPolling = ref(false)
const pairingSuccess = ref(false)
const manualInput = ref('')
const isManualLinking = ref(false)

const isTestingTelegram = ref(false)
const testTelegramResult = ref(null)
const isSaving = ref(false)
const showSavedToast = ref(false)

let pollTimer = null

const userId = computed(() => authStore.user?.id || '')
const deepLinkUrl = computed(() => getTelegramDeepLink(userId.value))

const isConnected = computed(() => {
  return !!userChatId.value || !!telegramForm.value.chatId
})

const displayChatId = computed(() => {
  return userChatId.value || telegramForm.value.chatId || ''
})

async function loadUserTelegram() {
  if (userId.value) {
    const id = await getUserTelegramChatId(userId.value)
    if (id) {
      userChatId.value = id
      telegramForm.value.chatId = id
    }
  }
}

function handleSave() {
  isSaving.value = true
  if (userChatId.value) {
    telegramForm.value.chatId = userChatId.value
  }
  saveTelegramConfig(telegramForm.value)
  if (userId.value && userChatId.value) {
    linkTelegramChatIdToUser(userId.value, userChatId.value)
  }

  setTimeout(() => {
    isSaving.value = false
    showSavedToast.value = true
    setTimeout(() => {
      showSavedToast.value = false
    }, 3000)
  }, 400)
}

function openTelegramDeepLink() {
  window.open(deepLinkUrl.value, '_blank')
  startPairingPoll()
}

function startPairingPoll() {
  if (isPairingPolling.value) return
  isPairingPolling.value = true
  pairingSuccess.value = false

  let attempts = 0
  const maxAttempts = 20 // Poll for 60 seconds (20 * 3s)

  if (pollTimer) clearInterval(pollTimer)

  pollTimer = setInterval(async () => {
    attempts++
    const result = await checkForTelegramPairing(userId.value)
    if (result.paired) {
      clearInterval(pollTimer)
      isPairingPolling.value = false
      pairingSuccess.value = true
      userChatId.value = result.chatId
      telegramForm.value.chatId = result.chatId
      saveTelegramConfig(telegramForm.value)
      testTelegramResult.value = {
        success: true,
        message: `🎉 Successfully connected to Telegram (${result.title || result.username || result.chatId})!`,
      }
    } else if (attempts >= maxAttempts) {
      clearInterval(pollTimer)
      isPairingPolling.value = false
    }
  }, 3000)
}

async function linkManualUsernameOrId() {
  if (!manualInput.value.trim()) return
  isManualLinking.value = true
  testTelegramResult.value = null
  try {
    const raw = manualInput.value.trim()
    userChatId.value = raw
    telegramForm.value.chatId = raw
    if (userId.value) {
      await linkTelegramChatIdToUser(userId.value, raw)
    }
    saveTelegramConfig(telegramForm.value)
    testTelegramResult.value = {
      success: true,
      message: `Linked to "${raw}". Click "Send Test Notification" below to verify!`,
    }
    manualInput.value = ''
  } catch (err) {
    testTelegramResult.value = {
      success: false,
      message: `Failed to link: ${err.message}`,
    }
  } finally {
    isManualLinking.value = false
  }
}

async function handleUnlink() {
  if (confirm('Are you sure you want to disconnect Telegram notifications?')) {
    userChatId.value = ''
    telegramForm.value.chatId = ''
    if (userId.value) {
      await linkTelegramChatIdToUser(userId.value, '')
    }
    saveTelegramConfig(telegramForm.value)
    testTelegramResult.value = null
  }
}

async function handleTestNotification() {
  const targetChat = displayChatId.value
  if (!targetChat) {
    testTelegramResult.value = {
      success: false,
      message: 'Please connect your Telegram account first.',
    }
    return
  }

  isTestingTelegram.value = true
  testTelegramResult.value = null
  try {
    const res = await sendTestNotification(telegramForm.value.botToken, targetChat)
    if (res.success) {
      testTelegramResult.value = {
        success: true,
        message: '✅ Test notification delivered! Check your Telegram app.',
      }
    } else {
      testTelegramResult.value = {
        success: false,
        message: `❌ ${res.error || 'Failed to send message.'}`,
      }
    }
  } catch (err) {
    testTelegramResult.value = {
      success: false,
      message: `❌ Error: ${err.message || err}`,
    }
  } finally {
    isTestingTelegram.value = false
  }
}

onMounted(() => {
  loadUserTelegram()
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <DashboardLayout>
    <div class="lead-settings-page">
      <!-- 1. Header Card -->
      <div class="settings-hero-card">
        <div class="hero-text-wrap">
          <div class="hero-badge">
            <span class="pulse-dot"></span>
            Creative Lead Workspace
          </div>
          <h1 class="hero-title">Integration Settings</h1>
          <p class="hero-subtitle">
            Receive real-time instant alerts on Telegram for your project deliverables, reviews, comments, and approvals.
          </p>
        </div>

        <div class="hero-actions">
          <button class="btn-save-primary" :disabled="isSaving" @click="handleSave">
            <svg v-if="!isSaving" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
              <path d="M17 21v-8H7v8"/>
              <path d="M7 3v5h8"/>
            </svg>
            <span v-else class="btn-spinner"></span>
            <span>{{ isSaving ? 'Saving...' : 'Save Settings' }}</span>
          </button>
        </div>
      </div>

      <!-- Save Toast Alert -->
      <transition name="toast-fade">
        <div v-if="showSavedToast" class="save-toast-badge">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
          <span>Telegram notification settings saved successfully!</span>
        </div>
      </transition>

      <!-- 2. Main Telegram Connect Card -->
      <div class="integration-main-card">
        <div class="integration-card-header">
          <div class="header-brand-wrap">
            <div class="telegram-brand-icon">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
              </svg>
            </div>
            <div>
              <div class="brand-title-row">
                <h2 class="brand-title">Telegram Notifications</h2>
                <span class="status-indicator-badge" :class="{ active: isConnected && telegramForm.enabled }">
                  <span class="dot"></span>
                  {{ isConnected && telegramForm.enabled ? 'Connected' : (telegramForm.enabled ? 'Not Linked' : 'Disabled') }}
                </span>
              </div>
              <p class="brand-subtitle">
                Bot: <strong>@{{ BOT_USERNAME }}</strong> · Instant delivery to your mobile phone or desktop.
              </p>
            </div>
          </div>

          <div class="toggle-wrap">
            <label class="switch">
              <input v-model="telegramForm.enabled" type="checkbox" />
              <span class="slider"></span>
            </label>
          </div>
        </div>

        <div v-if="telegramForm.enabled" class="integration-form-content">
          <!-- 1-Click Connect Banner -->
          <div class="connect-action-banner" :class="{ connected: isConnected }">
            <div v-if="isConnected" class="connected-state-box">
              <div class="connected-icon-wrap">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#059669" stroke-width="2.5">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              </div>
              <div class="connected-text-meta">
                <span class="connected-title">Telegram Account Linked</span>
                <span class="connected-id">Chat ID: <code>{{ displayChatId }}</code></span>
              </div>
              <div class="connected-actions">
                <button type="button" class="btn-test-quick" :disabled="isTestingTelegram" @click="handleTestNotification">
                  <span v-if="isTestingTelegram" class="btn-spinner-dark"></span>
                  <span v-else>🔔 Test Alert</span>
                </button>
                <button type="button" class="btn-unlink" @click="handleUnlink">
                  Disconnect
                </button>
              </div>
            </div>

            <div v-else class="unconnected-state-box">
              <div class="unconnected-content">
                <h3 class="unconnected-heading">Connect Your Telegram in 1 Click</h3>
                <p class="unconnected-sub">
                  Tap below to open <strong>@{{ BOT_USERNAME }}</strong> in Telegram and click <strong>START</strong>. Your account will link automatically!
                </p>
              </div>

              <div class="unconnected-btn-wrap">
                <button
                  type="button"
                  class="btn-connect-telegram-big"
                  :class="{ polling: isPairingPolling }"
                  @click="openTelegramDeepLink"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
                  </svg>
                  <span v-if="isPairingPolling" class="btn-spinner"></span>
                  <span>{{ isPairingPolling ? 'Listening for START on Telegram...' : '⚡ 1-Click Connect Telegram' }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Manual Link Fallback Option -->
          <div v-if="!isConnected" class="manual-link-section">
            <div class="manual-header-row">
              <span class="manual-label">Or link manually using your @username or Chat ID:</span>
            </div>
            <div class="manual-input-row">
              <input
                v-model="manualInput"
                type="text"
                placeholder="e.g. @your_telegram_username or 123456789"
                class="manual-input-element"
                @keyup.enter="linkManualUsernameOrId"
              />
              <button
                type="button"
                class="btn-manual-link"
                :disabled="!manualInput.trim() || isManualLinking"
                @click="linkManualUsernameOrId"
              >
                {{ isManualLinking ? 'Linking...' : 'Link Account' }}
              </button>
            </div>
          </div>

          <!-- Test Result Feedback Alert -->
          <div
            v-if="testTelegramResult"
            class="test-status-pill"
            :class="{ success: testTelegramResult.success, error: !testTelegramResult.success }"
          >
            {{ testTelegramResult.message }}
          </div>

          <div class="divider"></div>

          <!-- Notification Event Triggers -->
          <div class="events-trigger-section">
            <h3 class="events-section-title">Creative Lead Event Triggers</h3>
            <p class="events-section-sub">Select the events that should trigger a Telegram notification:</p>

            <div class="events-grid">
              <label class="event-checkbox-card">
                <input v-model="telegramForm.notifyEvents.project_assigned" type="checkbox" />
                <div class="event-info">
                  <span class="event-name">🚀 Project Assigned</span>
                  <span class="event-desc">When you are assigned as Creative Lead on a project.</span>
                </div>
              </label>

              <label class="event-checkbox-card">
                <input v-model="telegramForm.notifyEvents.asset_uploaded" type="checkbox" />
                <div class="event-info">
                  <span class="event-name">🎨 Deliverables Uploaded</span>
                  <span class="event-desc">When designers upload new files or revisions for review.</span>
                </div>
              </label>

              <label class="event-checkbox-card">
                <input v-model="telegramForm.notifyEvents.revision_requested" type="checkbox" />
                <div class="event-info">
                  <span class="event-name">🔄 Revision Requested</span>
                  <span class="event-desc">When an asset requires changes or design tweaks.</span>
                </div>
              </label>

              <label class="event-checkbox-card">
                <input v-model="telegramForm.notifyEvents.asset_approved" type="checkbox" />
                <div class="event-info">
                  <span class="event-name">✅ Asset Approved</span>
                  <span class="event-desc">When deliverables are approved and marked completed.</span>
                </div>
              </label>

              <label class="event-checkbox-card">
                <input v-model="telegramForm.notifyEvents.comment_added" type="checkbox" />
                <div class="event-info">
                  <span class="event-name">💬 Discussion Comments</span>
                  <span class="event-desc">When review comments or feedback are posted on assets.</span>
                </div>
              </label>

              <label class="event-checkbox-card">
                <input v-model="telegramForm.notifyEvents.project_completed" type="checkbox" />
                <div class="event-info">
                  <span class="event-name">🏆 Project Completed</span>
                  <span class="event-desc">When all project assets are completed and delivered.</span>
                </div>
              </label>
            </div>
          </div>

          <div class="divider"></div>

          <!-- Setup Instructions Box -->
          <div class="setup-guide-card">
            <h4 class="guide-header">💡 How Telegram Alerts Work</h4>
            <ul class="guide-steps">
              <li>Every alert comes with a <strong>direct clickable link</strong> that opens the exact project or asset in your browser.</li>
              <li>You can link a personal Telegram account or add <a :href="'https://t.me/' + BOT_USERNAME" target="_blank" class="inline-bot-link"><strong>@{{ BOT_USERNAME }}</strong></a> to your project's group chat!</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
.lead-settings-page {
  padding: 32px 40px;
  background-color: #f8fafc;
  min-height: 100vh;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
}

/* 1. Hero Card */
.settings-hero-card {
  background: #ffffff;
  border-radius: 18px;
  padding: 28px 32px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 6px 16px rgba(15, 23, 42, 0.02);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  margin-bottom: 24px;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: #eff6ff;
  color: #0152cc;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  text-transform: uppercase;
  margin-bottom: 8px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.25);
  animation: pulseAnimation 2s infinite;
}

@keyframes pulseAnimation {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.5); }
  70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(1, 82, 204, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-title {
  font-size: 26px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.5px;
}

.hero-subtitle {
  font-size: 13.5px;
  color: #64748b;
  margin: 6px 0 0;
  max-width: 620px;
  line-height: 1.5;
}

.btn-save-primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 12px 24px;
  border-radius: 10px;
  border: none;
  background: #0152cc;
  color: #ffffff;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(1, 82, 204, 0.25);
  transition: all 0.18s ease;
}

.btn-save-primary:hover:not(:disabled) {
  background: #0143a8;
  transform: translateY(-1px);
}

.btn-save-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Save Toast */
.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 0.2s, transform 0.2s;
}
.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

.save-toast-badge {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 18px;
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 700;
  margin-bottom: 20px;
}

/* 2. Main Card */
.integration-main-card {
  background: #ffffff;
  border-radius: 18px;
  border: 1px solid #eef2f6;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02), 0 6px 16px rgba(15, 23, 42, 0.02);
  padding: 30px 34px;
}

.integration-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin-bottom: 24px;
}

.header-brand-wrap {
  display: flex;
  align-items: center;
  gap: 18px;
}

.telegram-brand-icon {
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: #0088cc;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 6px 16px rgba(0, 136, 204, 0.3);
}

.brand-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-title {
  font-size: 18px;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
}

.status-indicator-badge {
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

.status-indicator-badge .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #94a3b8;
}

.status-indicator-badge.active {
  background: #ecfdf5;
  color: #065f46;
}

.status-indicator-badge.active .dot {
  background: #10b981;
}

.brand-subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 4px 0 0;
}

/* Switch */
.switch {
  position: relative;
  display: inline-block;
  width: 46px;
  height: 24px;
}

.switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider {
  position: absolute;
  cursor: pointer;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #cbd5e1;
  transition: 0.2s;
  border-radius: 24px;
}

.slider:before {
  position: absolute;
  content: "";
  height: 18px;
  width: 18px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  transition: 0.2s;
  border-radius: 50%;
}

input:checked + .slider {
  background-color: #0088cc;
}

input:checked + .slider:before {
  transform: translateX(22px);
}

/* 1-Click Banner */
.connect-action-banner {
  background: linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%);
  border: 1px solid #bae6fd;
  border-radius: 16px;
  padding: 24px;
  margin-bottom: 20px;
}

.connect-action-banner.connected {
  background: #f0fdf4;
  border-color: #bbf7d0;
}

.unconnected-state-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}

.unconnected-heading {
  font-size: 16px;
  font-weight: 800;
  color: #0369a1;
  margin: 0 0 4px;
}

.unconnected-sub {
  font-size: 13px;
  color: #0c4a6e;
  margin: 0;
  max-width: 500px;
  line-height: 1.4;
}

.btn-connect-telegram-big {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 13px 24px;
  border-radius: 12px;
  border: none;
  background: #0088cc;
  color: white;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(0, 136, 204, 0.3);
  transition: all 0.18s ease;
}

.btn-connect-telegram-big:hover {
  background: #0077b5;
  transform: translateY(-2px);
}

.btn-connect-telegram-big.polling {
  background: #0284c7;
}

/* Connected State */
.connected-state-box {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.connected-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: #dcfce7;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.connected-text-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
}

.connected-title {
  font-size: 15px;
  font-weight: 800;
  color: #065f46;
}

.connected-id {
  font-size: 12.5px;
  color: #047857;
}

.connected-id code {
  background: #dcfce7;
  padding: 1px 6px;
  border-radius: 4px;
  font-family: monospace;
}

.connected-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.btn-test-quick {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-radius: 8px;
  border: 1px solid #a7f3d0;
  background: #ffffff;
  color: #065f46;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-test-quick:hover:not(:disabled) {
  background: #dcfce7;
}

.btn-unlink {
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid #fecaca;
  background: #ffffff;
  color: #dc2626;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-unlink:hover {
  background: #fee2e2;
}

/* Manual Link Section */
.manual-link-section {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px 18px;
  margin-bottom: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.manual-label {
  font-size: 12px;
  font-weight: 700;
  color: #475569;
}

.manual-input-row {
  display: flex;
  gap: 10px;
}

.manual-input-element {
  flex: 1;
  padding: 9px 14px;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  font-size: 13px;
  font-family: inherit;
  outline: none;
}

.manual-input-element:focus {
  border-color: #0088cc;
  box-shadow: 0 0 0 3px rgba(0, 136, 204, 0.1);
}

.btn-manual-link {
  padding: 9px 18px;
  border-radius: 8px;
  border: none;
  background: #334155;
  color: white;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-manual-link:hover:not(:disabled) {
  background: #0f172a;
}

.btn-manual-link:disabled {
  opacity: 0.6;
}

.test-status-pill {
  font-size: 13px;
  font-weight: 700;
  padding: 10px 16px;
  border-radius: 10px;
  margin-bottom: 16px;
}

.test-status-pill.success {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}

.test-status-pill.error {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}

.divider {
  height: 1px;
  background: #f1f5f9;
  margin: 24px 0;
}

/* Events Section */
.events-section-title {
  font-size: 14.5px;
  font-weight: 800;
  color: #0f172a;
  margin: 0 0 4px;
}

.events-section-sub {
  font-size: 12.5px;
  color: #64748b;
  margin: 0 0 16px;
}

.events-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}

.event-checkbox-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #f8fafc;
  cursor: pointer;
  transition: all 0.15s ease;
}

.event-checkbox-card:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}

.event-checkbox-card input[type="checkbox"] {
  margin-top: 3px;
  accent-color: #0088cc;
  width: 16px;
  height: 16px;
  cursor: pointer;
}

.event-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.event-name {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.event-desc {
  font-size: 11.5px;
  color: #64748b;
  line-height: 1.35;
}

/* Setup Guide Card */
.setup-guide-card {
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 14px;
  padding: 18px 22px;
}

.guide-header {
  font-size: 13px;
  font-weight: 700;
  color: #334155;
  margin: 0 0 8px;
}

.guide-steps {
  margin: 0;
  padding-left: 20px;
  font-size: 12.5px;
  color: #64748b;
  line-height: 1.6;
}

.inline-bot-link {
  color: #0088cc;
  text-decoration: none;
}

.inline-bot-link:hover {
  text-decoration: underline;
}

.btn-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: white;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

.btn-spinner-dark {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(0, 0, 0, 0.2);
  border-top-color: #065f46;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 900px) {
  .events-grid {
    grid-template-columns: 1fr;
  }
  .settings-hero-card {
    flex-direction: column;
    align-items: flex-start;
  }
  .lead-settings-page {
    padding: 20px 16px;
  }
  .unconnected-state-box {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
