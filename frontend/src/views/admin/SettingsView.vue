<script setup>
import { ref, computed, onMounted } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'
import Breadcrumbs from '../../components/common/Breadcrumbs.vue'
import {
  getTelegramConfig,
  saveTelegramConfig,
  sendTestNotification,
  getBotUpdates,
  DEFAULT_TELEGRAM_CONFIG,
} from '../../services/telegramService'

// ── Active Tab ─────────────────────────────────────────────────────
const activeTab = ref('general')

const tabs = [
  { id: 'general', label: 'General', icon: 'settings' },
  { id: 'security', label: 'Security', icon: 'shield' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'storage', label: 'Storage', icon: 'folder' },
  { id: 'integrations', label: 'Integrations', icon: 'link' },
]

// ── Settings Keys & Defaults ──────────────────────────────────────
const localStorageKey = 'admin_settings_flow'

const defaultGeneral = {
  appName: 'AssetFlow',
  timezone: 'Asia/Bangkok',
  language: 'en',
  dateFormat: 'MM/DD/YYYY',
  weekStartsOn: 'monday',
  enableAutoApproval: false,
  requireApprovalNotes: true,
  maxProjectsPerUser: 50,
}

const defaultSecurity = {
  passwordMinLength: 8,
  requireSpecialChars: true,
  requireNumbers: true,
  requireUppercase: true,
  sessionTimeout: 60,
  maxLoginAttempts: 5,
  twoFactorAuth: false,
  ipWhitelistEnabled: false,
  ipWhitelist: '',
  auditLogRetention: 90,
}

const defaultNotifications = {
  emailOnApproval: true,
  emailOnRejection: true,
  emailOnComment: false,
  emailOnUpload: true,
  emailOnProjectUpdate: false,
  emailDigest: 'daily',
  inAppOnApproval: true,
  inAppOnRejection: true,
  inAppOnComment: true,
  inAppOnUpload: true,
  inAppOnProjectUpdate: true,
  notifyMentionsOnly: false,
}

const defaultStorage = {
  maxFileSize: 50,
  allowedExtensions: 'jpg,jpeg,png,gif,svg,pdf,psd,ai,zip,mp4,mov',
  thumbnailQuality: 80,
  enableCompression: true,
  autoDeleteTrash: 30,
  storageProvider: 'local',
}

// ── General Settings ───────────────────────────────────────────────
const generalForm = ref({ ...defaultGeneral })

const timezoneOptions = [
  { value: 'Asia/Bangkok', label: 'Bangkok (UTC+7)' },
  { value: 'Asia/Singapore', label: 'Singapore (UTC+8)' },
  { value: 'America/New_York', label: 'New York (UTC-5)' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (UTC-8)' },
  { value: 'Europe/London', label: 'London (UTC+0)' },
  { value: 'Europe/Berlin', label: 'Berlin (UTC+1)' },
  { value: 'Asia/Tokyo', label: 'Tokyo (UTC+9)' },
  { value: 'Australia/Sydney', label: 'Sydney (UTC+11)' },
]

const languageOptions = [
  { value: 'en', label: 'English' },
  { value: 'th', label: 'ไทย (Thai)' },
  { value: 'zh', label: '中文 (Chinese)' },
  { value: 'ja', label: '日本語 (Japanese)' },
  { value: 'ko', label: '한국어 (Korean)' },
]

const dateFormatOptions = [
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY' },
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD' },
]

// ── Security Settings ──────────────────────────────────────────────
const securityForm = ref({ ...defaultSecurity })

const sessionTimeoutOptions = [
  { value: 15, label: '15 minutes' },
  { value: 30, label: '30 minutes' },
  { value: 60, label: '1 hour' },
  { value: 120, label: '2 hours' },
  { value: 240, label: '4 hours' },
  { value: 480, label: '8 hours' },
]

const retentionOptions = [
  { value: 30, label: '30 days' },
  { value: 60, label: '60 days' },
  { value: 90, label: '90 days' },
  { value: 180, label: '6 months' },
  { value: 365, label: '1 year' },
]

// ── Notification Settings ──────────────────────────────────────────
const notificationForm = ref({ ...defaultNotifications })

const digestOptions = [
  { value: 'none', label: 'No digest' },
  { value: 'daily', label: 'Daily summary' },
  { value: 'weekly', label: 'Weekly summary' },
  { value: 'instant', label: 'Instant (real-time)' },
]

// ── Storage Settings ───────────────────────────────────────────────
const storageForm = ref({ ...defaultStorage })

const storageProviderOptions = [
  { value: 'local', label: 'Local Storage' },
  { value: 's3', label: 'Amazon S3' },
  { value: 'gcs', label: 'Google Cloud Storage' },
  { value: 'azure', label: 'Azure Blob Storage' },
]

const fileSizeOptions = [
  { value: 10, label: '10 MB' },
  { value: 25, label: '25 MB' },
  { value: 50, label: '50 MB' },
  { value: 100, label: '100 MB' },
  { value: 250, label: '250 MB' },
  { value: 500, label: '500 MB' },
  { value: 1000, label: '1 GB' },
]

// ── Integration Settings ───────────────────────────────────────────
const integrations = ref([
  {
    id: 1,
    name: 'Slack',
    description: 'Receive notifications and updates directly in your Slack workspace.',
    icon: 'slack',
    connected: true,
    color: '#4A154B',
    bgColor: '#f3eef5',
  },
  {
    id: 2,
    name: 'Jira',
    description: 'Sync creative assets with Jira tickets and project management.',
    icon: 'jira',
    connected: false,
    color: '#0052CC',
    bgColor: '#eef2ff',
  },
  {
    id: 3,
    name: 'Dropbox',
    description: 'Automatically sync approved assets to your Dropbox folders.',
    icon: 'dropbox',
    connected: true,
    color: '#0061FF',
    bgColor: '#eef4ff',
  },
  {
    id: 4,
    name: 'Google Drive',
    description: 'Connect Google Drive for seamless file import and export.',
    icon: 'drive',
    connected: false,
    color: '#4285F4',
    bgColor: '#eef4ff',
  },
  {
    id: 5,
    name: 'Figma',
    description: 'Import design files directly from Figma for review.',
    icon: 'figma',
    connected: false,
    color: '#F24E1E',
    bgColor: '#fef2ee',
  },
  {
    id: 6,
    name: 'Webhook',
    description: 'Send real-time events to your own endpoints via webhooks.',
    icon: 'webhook',
    connected: false,
    color: '#6b7280',
    bgColor: '#f3f4f6',
  },
  {
    id: 7,
    name: 'Telegram Bot',
    description: 'Send real-time alerts for project assignments, asset reviews, comments, and approvals.',
    icon: 'telegram',
    connected: true,
    color: '#0088cc',
    bgColor: '#e6f4fa',
  },
])

const webhookUrl = ref('')
const webhookSecret = ref('')

// ── Telegram Bot Settings ──────────────────────────────────────────
const telegramForm = ref(getTelegramConfig())
const showBotToken = ref(false)
const isTestingTelegram = ref(false)
const testTelegramResult = ref(null)
const isDetectingChats = ref(false)
const detectedChats = ref([])
const showDetectedModal = ref(false)

async function testTelegramConnection() {
  if (!telegramForm.value.botToken || !telegramForm.value.chatId) {
    testTelegramResult.value = {
      success: false,
      message: 'Please enter both Bot Token and Chat ID before testing.',
    }
    return
  }
  isTestingTelegram.value = true
  testTelegramResult.value = null
  try {
    const res = await sendTestNotification(telegramForm.value.botToken, telegramForm.value.chatId)
    if (res.success) {
      testTelegramResult.value = {
        success: true,
        message: '✅ Test message delivered to Telegram! Check your Telegram chat.',
      }
    } else {
      testTelegramResult.value = {
        success: false,
        message: `❌ ${res.error || 'Failed to deliver test message.'}`,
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

async function autoDetectTelegramChats() {
  if (!telegramForm.value.botToken) {
    alert('Please enter a Bot Token first.')
    return
  }
  isDetectingChats.value = true
  detectedChats.value = []
  try {
    const res = await getBotUpdates(telegramForm.value.botToken)
    if (res.success && res.chats && res.chats.length > 0) {
      detectedChats.value = res.chats
      showDetectedModal.value = true
    } else if (res.success) {
      alert('No recent messages found for this bot.\n\nTip: Open your bot in Telegram, click START or send any message (like /start), then click Auto-detect again!')
    } else {
      alert('Could not fetch bot updates: ' + (res.error || 'Check your bot token'))
    }
  } catch (err) {
    alert('Error fetching updates: ' + err.message)
  } finally {
    isDetectingChats.value = false
  }
}

function applyDetectedChat(chat) {
  telegramForm.value.chatId = chat.id
  showDetectedModal.value = false
  testTelegramResult.value = {
    success: true,
    message: `Selected chat "${chat.title}" (${chat.id}). Click "Send Test Message" to verify!`,
  }
}

// ── Save State ─────────────────────────────────────────────────────
const saving = ref(false)
const saved = ref(false)
const activeSection = ref(null)

function loadSettings() {
  try {
    telegramForm.value = getTelegramConfig()
    const raw = localStorage.getItem(localStorageKey)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed.general) generalForm.value = { ...defaultGeneral, ...parsed.general }
      if (parsed.security) securityForm.value = { ...defaultSecurity, ...parsed.security }
      if (parsed.notifications) notificationForm.value = { ...defaultNotifications, ...parsed.notifications }
      if (parsed.storage) storageForm.value = { ...defaultStorage, ...parsed.storage }
      if (parsed.integrations) integrations.value = parsed.integrations
      if (parsed.webhookUrl) webhookUrl.value = parsed.webhookUrl
      if (parsed.webhookSecret) webhookSecret.value = parsed.webhookSecret
    }
  } catch (e) {
    console.error('Error loading settings from local storage:', e)
  }
}

function saveSettings() {
  saving.value = true
  saved.value = false
  
  try {
    saveTelegramConfig(telegramForm.value)
    const settingsObj = {
      general: generalForm.value,
      security: securityForm.value,
      notifications: notificationForm.value,
      storage: storageForm.value,
      integrations: integrations.value,
      webhookUrl: webhookUrl.value,
      webhookSecret: webhookSecret.value,
    }
    localStorage.setItem(localStorageKey, JSON.stringify(settingsObj))
  } catch (e) {
    console.error('Error saving settings to local storage:', e)
  }

  setTimeout(() => {
    saving.value = false
    saved.value = true
    setTimeout(() => { saved.value = false }, 3000)
  }, 800)
}

function resetDefaults() {
  if (confirm('Are you sure you want to reset all settings to their default values?')) {
    generalForm.value = { ...defaultGeneral }
    securityForm.value = { ...defaultSecurity }
    notificationForm.value = { ...defaultNotifications }
    storageForm.value = { ...defaultStorage }
    webhookUrl.value = ''
    webhookSecret.value = ''
    integrations.value = integrations.value.map(i => ({ ...i, connected: i.id === 1 || i.id === 3 }))
    saveSettings()
  }
}

function toggleIntegration(integration) {
  integration.connected = !integration.connected
}

function getTabIcon(id) {
  const icons = {
    settings: '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" stroke="currentColor" stroke-width="1.5" fill="none"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.73 21a2 2 0 0 1-3.46 0" stroke="currentColor" stroke-width="1.5" fill="none"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  }
  return icons[id] || ''
}

onMounted(() => {
  loadSettings()
})
</script>

<template>
  <DashboardLayout>
    <div class="settings-page">
      <!-- Breadcrumbs navigation -->
      <Breadcrumbs
        :items="[
          { label: 'Admin', to: '/admin/dashboard' },
          { label: 'System Settings' },
        ]"
      />

      <!-- 1. Executive Hero Header Card -->
      <div class="hero-header-card">
        <div class="hero-text-wrap">
          <div class="hero-badge">
            <span class="pulse-dot"></span>
            System Configuration & Environment Controls
          </div>
          <div class="hero-title-row">
            <h1 class="hero-main-title">System Settings</h1>
            <span class="assets-count-chip">5 Configuration Suites</span>
          </div>
          <p class="hero-subtitle">
            Configure workspace parameters, security policies, notification schedules, cloud storage quotas, and Telegram Bot dispatch services.
          </p>
        </div>

        <div class="hero-actions">
          <button class="btn btn-outline" @click="resetDefaults">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M23 4v6h-6M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span>Reset to Defaults</span>
          </button>
          <button class="btn btn-primary" @click="saveSettings" :disabled="saving">
            <svg v-if="!saving" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" class="spin">
              <circle cx="12" cy="12" r="10" stroke-dasharray="32" stroke-dashoffset="32"/>
            </svg>
            <span>{{ saving ? 'Saving...' : 'Save Changes' }}</span>
          </button>
        </div>
      </div>

      <!-- ═══ Save Toast ═══ -->
      <transition name="toast">
        <div v-if="saved" class="save-toast">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/></svg>
          Settings saved successfully
        </div>
      </transition>

      <div class="settings-container">
        <!-- ═══ Sidebar Tabs ═══ -->
        <div class="settings-sidebar">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            class="tab-btn"
            :class="{ active: activeTab === tab.id }"
            @click="activeTab = tab.id"
          >
            <span class="tab-icon" v-html="getTabIcon(tab.icon)"></span>
            {{ tab.label }}
          </button>
        </div>

        <!-- ═══ Content Panel ═══ -->
        <div class="settings-content">
          <!-- ── General ── -->
          <div v-if="activeTab === 'general'" class="settings-section">
            <h2 class="section-title">General Settings</h2>
            <p class="section-desc">Manage your workspace identity, system localization, and general workflow rules.</p>
            
            <div class="form-grid">
              <div class="form-group">
                <label>App Name</label>
                <input v-model="generalForm.appName" type="text" placeholder="e.g. AssetFlow" />
              </div>

              <div class="form-group">
                <label>System Timezone</label>
                <select v-model="generalForm.timezone">
                  <option v-for="opt in timezoneOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>

              <div class="form-group">
                <label>Default Language</label>
                <select v-model="generalForm.language">
                  <option v-for="opt in languageOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>

              <div class="form-group">
                <label>Date Format</label>
                <select v-model="generalForm.dateFormat">
                  <option v-for="opt in dateFormatOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>

              <div class="form-group">
                <label>Week Starts On</label>
                <select v-model="generalForm.weekStartsOn">
                  <option value="sunday">Sunday</option>
                  <option value="monday">Monday</option>
                </select>
              </div>

              <div class="form-group">
                <label>Max Projects Limit (Per User)</label>
                <input v-model.number="generalForm.maxProjectsPerUser" type="number" min="1" max="1000" />
              </div>
            </div>

            <div class="divider"></div>

            <h3 class="section-subtitle">Workflow Controls</h3>
            <div class="toggles-list">
              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Auto-Approve Projects</span>
                  <span class="toggle-desc">Automatically set projects status to Completed once Creative Lead finishes all approvals.</span>
                </div>
                <label class="switch">
                  <input v-model="generalForm.enableAutoApproval" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>

              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Require Review Feedback Notes</span>
                  <span class="toggle-desc">Mandate comments explaining changes whenever an asset status is updated to Revision.</span>
                </div>
                <label class="switch">
                  <input v-model="generalForm.requireApprovalNotes" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>
          </div>

          <!-- ── Security ── -->
          <div v-if="activeTab === 'security'" class="settings-section">
            <h2 class="section-title">Security & Access</h2>
            <p class="section-desc">Enforce access controls, password complexity rules, and auth session policies.</p>

            <div class="form-grid">
              <div class="form-group">
                <label>Password Minimum Length</label>
                <input v-model.number="securityForm.passwordMinLength" type="number" min="6" max="32" />
              </div>

              <div class="form-group">
                <label>Inactivity Session Timeout</label>
                <select v-model.number="securityForm.sessionTimeout">
                  <option v-for="opt in sessionTimeoutOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>

              <div class="form-group">
                <label>Max Login Attempts</label>
                <input v-model.number="securityForm.maxLoginAttempts" type="number" min="3" max="20" />
              </div>

              <div class="form-group">
                <label>Audit Log Retention Period</label>
                <select v-model.number="securityForm.auditLogRetention">
                  <option v-for="opt in retentionOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>
            </div>

            <div class="divider"></div>

            <h3 class="section-subtitle">Password Complexity Requirements</h3>
            <div class="toggles-list">
              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Require Special Characters</span>
                  <span class="toggle-desc">Passwords must contain at least one special character symbol (e.g. @, #, $, %).</span>
                </div>
                <label class="switch">
                  <input v-model="securityForm.requireSpecialChars" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>

              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Require Numbers</span>
                  <span class="toggle-desc">Passwords must contain at least one numerical digit (0-9).</span>
                </div>
                <label class="switch">
                  <input v-model="securityForm.requireNumbers" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>

              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Require Uppercase Letters</span>
                  <span class="toggle-desc">Passwords must contain at least one uppercase letter (A-Z).</span>
                </div>
                <label class="switch">
                  <input v-model="securityForm.requireUppercase" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <div class="divider"></div>

            <h3 class="section-subtitle">Multi-Factor Authentication (MFA)</h3>
            <div class="toggles-list">
              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Require MFA for All Administrators</span>
                  <span class="toggle-desc">Enforce TOTP authenticator setups for users with Admin permissions.</span>
                </div>
                <label class="switch">
                  <input v-model="securityForm.twoFactorAuth" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <div class="divider"></div>

            <h3 class="section-subtitle">IP Whitelisting</h3>
            <div class="toggles-list">
              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Enable IP Restrictions</span>
                  <span class="toggle-desc">Limit login access to specific whitelist IP addresses or ranges.</span>
                </div>
                <label class="switch">
                  <input v-model="securityForm.ipWhitelistEnabled" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <div v-if="securityForm.ipWhitelistEnabled" class="form-group mt-md">
              <label>Allowed IP Addresses (Comma-separated)</label>
              <textarea v-model="securityForm.ipWhitelist" placeholder="e.g. 192.168.1.1, 10.0.0.0/24" rows="3"></textarea>
            </div>
          </div>

          <!-- ── Notifications ── -->
          <div v-if="activeTab === 'notifications'" class="settings-section">
            <h2 class="section-title">Notification Channels</h2>
            <p class="section-desc">Manage system triggers, in-app badges, and automated email alerts.</p>

            <h3 class="section-subtitle">Email Notifications</h3>
            <div class="toggles-list">
              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Email on Asset Sign-off</span>
                  <span class="toggle-desc">Alert users immediately when an uploaded asset is approved or signed off.</span>
                </div>
                <label class="switch">
                  <input v-model="notificationForm.emailOnApproval" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>

              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Email on Revision Requests</span>
                  <span class="toggle-desc">Alert creators and designers when a case or file needs adjustments.</span>
                </div>
                <label class="switch">
                  <input v-model="notificationForm.emailOnRejection" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>

              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Email on New Comments</span>
                  <span class="toggle-desc">Receive email alerts whenever a review note or comment is added.</span>
                </div>
                <label class="switch">
                  <input v-model="notificationForm.emailOnComment" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>

              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Email on File Uploads</span>
                  <span class="toggle-desc">Alert leads when design versions or files are submitted.</span>
                </div>
                <label class="switch">
                  <input v-model="notificationForm.emailOnUpload" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <div class="divider"></div>

            <div class="form-group" style="max-width: 400px;">
              <label>System Email Digest Frequency</label>
              <select v-model="notificationForm.emailDigest">
                <option v-for="opt in digestOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
              </select>
            </div>

            <div class="divider"></div>

            <h3 class="section-subtitle">In-App Notifications</h3>
            <div class="toggles-list">
              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">In-App Alert on Asset Sign-off</span>
                  <span class="toggle-desc">Show notification badges in-app when files are approved.</span>
                </div>
                <label class="switch">
                  <input v-model="notificationForm.inAppOnApproval" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>

              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">In-App Alert on Revision Requests</span>
                  <span class="toggle-desc">Display feedback badges in the revisions drawer.</span>
                </div>
                <label class="switch">
                  <input v-model="notificationForm.inAppOnRejection" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>

              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">In-App Alert on Comments</span>
                  <span class="toggle-desc">Receive notifications for comment thread replies.</span>
                </div>
                <label class="switch">
                  <input v-model="notificationForm.inAppOnComment" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>
          </div>

          <!-- ── Storage ── -->
          <div v-if="activeTab === 'storage'" class="settings-section">
            <h2 class="section-title">Storage & Upload Limitations</h2>
            <p class="section-desc">Manage upload size thresholds, allowed extensions list, and cloud storage providers.</p>

            <div class="form-grid">
              <div class="form-group">
                <label>Storage Provider</label>
                <select v-model="storageForm.storageProvider">
                  <option v-for="opt in storageProviderOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>

              <div class="form-group">
                <label>Maximum File Size limit</label>
                <select v-model.number="storageForm.maxFileSize">
                  <option v-for="opt in fileSizeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </div>

              <div class="form-group">
                <label>Asset Thumbnail Compression Quality</label>
                <input v-model.number="storageForm.thumbnailQuality" type="number" min="10" max="100" />
              </div>

              <div class="form-group">
                <label>Auto-Empty Trash Bin</label>
                <select v-model.number="storageForm.autoDeleteTrash">
                  <option :value="0">Never (Manual)</option>
                  <option :value="7">After 7 days</option>
                  <option :value="30">After 30 days</option>
                  <option :value="90">After 90 days</option>
                </select>
              </div>
            </div>

            <div class="form-group mt-md">
              <label>Allowed File Extensions (Comma-separated)</label>
              <textarea v-model="storageForm.allowedExtensions" rows="3" placeholder="e.g. png, jpg, pdf"></textarea>
            </div>

            <div class="divider"></div>

            <h3 class="section-subtitle">Compression & Performance</h3>
            <div class="toggles-list">
              <div class="toggle-row">
                <div class="toggle-info">
                  <span class="toggle-label">Compress Design Assets Automatically</span>
                  <span class="toggle-desc">Automatically optimize preview images of PSD/AI designs to save bandwidth.</span>
                </div>
                <label class="switch">
                  <input v-model="storageForm.enableCompression" type="checkbox" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>
          </div>

          <!-- ── Integrations ── -->
          <div v-if="activeTab === 'integrations'" class="settings-section">
            <h2 class="section-title">Integrations & Hooks</h2>
            <p class="section-desc">Connect external platforms and build customized automation workflows.</p>

            <div class="integrations-list-grid">
              <div v-for="item in integrations" :key="item.id" class="integration-item-card">
                <div class="integration-header-row">
                  <div class="integration-logo-box" :style="{ background: item.bgColor, color: item.color }">
                    <span v-if="item.name === 'Slack'" class="logo-txt font-bold">SL</span>
                    <span v-else-if="item.name === 'Jira'" class="logo-txt font-bold">JR</span>
                    <span v-else-if="item.name === 'Dropbox'" class="logo-txt font-bold">DB</span>
                    <span v-else-if="item.name === 'Google Drive'" class="logo-txt font-bold">GD</span>
                    <span v-else-if="item.name === 'Figma'" class="logo-txt font-bold">FG</span>
                    <span v-else-if="item.name === 'Telegram Bot'" class="logo-txt font-bold">TG</span>
                    <span v-else class="logo-txt font-bold">WH</span>
                  </div>
                  <span class="integration-name-txt">{{ item.name }}</span>
                  <button
                    class="integration-action-btn"
                    :class="{ connected: item.connected }"
                    @click="toggleIntegration(item)"
                  >
                    {{ item.connected ? 'Connected' : 'Connect' }}
                  </button>
                </div>
                <p class="integration-description-txt">{{ item.description }}</p>
              </div>
            </div>

            <div class="divider"></div>

            <!-- Telegram Bot Dedicated Configuration -->
            <div class="telegram-section-box">
              <div class="telegram-section-header">
                <div class="telegram-title-wrap">
                  <div class="telegram-icon-circle">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
                    </svg>
                  </div>
                  <div>
                    <h3 class="section-subtitle mb-0">Telegram Bot Notifications</h3>
                    <p class="section-desc">Broadcast instant deliverables alerts and approval updates directly to Telegram chats or channels.</p>
                  </div>
                </div>
                <div class="telegram-header-toggle">
                  <label class="switch">
                    <input v-model="telegramForm.enabled" type="checkbox" />
                    <span class="slider"></span>
                  </label>
                </div>
              </div>

              <div v-if="telegramForm.enabled" class="telegram-form-body">
                <!-- Bot Token & Chat ID Inputs -->
                <div class="form-grid">
                  <div class="form-group">
                    <label class="form-label-with-hint">
                      <span>Telegram Bot Token <span class="req">*</span></span>
                      <a href="https://t.me/BotFather" target="_blank" class="field-hint-link">Get via @BotFather ↗</a>
                    </label>
                    <div class="input-with-action">
                      <input
                        v-model="telegramForm.botToken"
                        :type="showBotToken ? 'text' : 'password'"
                        placeholder="8877376213:AAG6aggmxW4fNpvyiJ5prawWrQBzRci8768"
                        class="token-input"
                      />
                      <button type="button" class="btn-input-icon" @click="showBotToken = !showBotToken" title="Toggle visibility">
                        <span v-if="showBotToken">👁️</span>
                        <span v-else>🔒</span>
                      </button>
                    </div>
                  </div>

                  <div class="form-group">
                    <label class="form-label-with-hint">
                      <span>Chat ID or Channel Username <span class="req">*</span></span>
                      <button type="button" class="field-hint-btn" :disabled="isDetectingChats" @click="autoDetectTelegramChats">
                        <span v-if="isDetectingChats">🔍 Detecting...</span>
                        <span v-else>🔍 Auto-detect Chat ID</span>
                      </button>
                    </label>
                    <div class="input-with-action">
                      <input
                        v-model="telegramForm.chatId"
                        type="text"
                        placeholder="e.g. 123456789 or -100123456789"
                      />
                    </div>
                  </div>
                </div>

                <!-- Event Notification Switches -->
                <div class="mt-md">
                  <label class="sub-label">Trigger Telegram Alerts on Events:</label>
                  <div class="events-checkbox-grid">
                    <label class="event-check-item">
                      <input v-model="telegramForm.notifyEvents.project_assigned" type="checkbox" />
                      <span>🚀 Project Assigned</span>
                    </label>
                    <label class="event-check-item">
                      <input v-model="telegramForm.notifyEvents.task_assigned" type="checkbox" />
                      <span>📋 Task Assigned</span>
                    </label>
                    <label class="event-check-item">
                      <input v-model="telegramForm.notifyEvents.asset_uploaded" type="checkbox" />
                      <span>🎨 Asset Uploaded</span>
                    </label>
                    <label class="event-check-item">
                      <input v-model="telegramForm.notifyEvents.revision_requested" type="checkbox" />
                      <span>🔄 Revision Requested</span>
                    </label>
                    <label class="event-check-item">
                      <input v-model="telegramForm.notifyEvents.asset_approved" type="checkbox" />
                      <span>✅ Asset Approved</span>
                    </label>
                    <label class="event-check-item">
                      <input v-model="telegramForm.notifyEvents.comment_added" type="checkbox" />
                      <span>💬 Feedback Comments</span>
                    </label>
                    <label class="event-check-item">
                      <input v-model="telegramForm.notifyEvents.project_completed" type="checkbox" />
                      <span>🏆 Project Completed</span>
                    </label>
                  </div>
                </div>

                <!-- Test Connection & Status Action -->
                <div class="telegram-test-bar">
                  <button
                    type="button"
                    class="btn-test-telegram"
                    :disabled="isTestingTelegram || !telegramForm.botToken || !telegramForm.chatId"
                    @click="testTelegramConnection"
                  >
                    <svg v-if="!isTestingTelegram" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                      <line x1="22" y1="2" x2="11" y2="13"/>
                      <polygon points="22 2 15 22 11 13 2 9 22 2"/>
                    </svg>
                    <span v-if="isTestingTelegram" class="btn-spinner"></span>
                    <span>{{ isTestingTelegram ? 'Sending Test...' : 'Send Test Notification' }}</span>
                  </button>

                  <div v-if="testTelegramResult" class="test-result-badge" :class="{ success: testTelegramResult.success, error: !testTelegramResult.success }">
                    {{ testTelegramResult.message }}
                  </div>
                </div>

                <!-- Setup Guide Instructions Accordion -->
                <div class="telegram-guide-box">
                  <div class="guide-title">
                    <span>💡 Quick Setup Guide</span>
                  </div>
                  <ol class="guide-steps-list">
                    <li>Open Telegram and start a chat with <strong>@BotFather</strong>, send <code>/newbot</code> to get your bot token (already pre-filled).</li>
                    <li>Search for your bot in Telegram and press <strong>START</strong> (or add it to your team group / channel as an Admin).</li>
                    <li>Click <strong>"Auto-detect Chat ID"</strong> above to find your Chat ID automatically, or message <strong>@userinfobot</strong> to get your numerical ID.</li>
                    <li>Click <strong>"Send Test Notification"</strong> to verify, then click <strong>"Save Changes"</strong> below!</li>
                  </ol>
                </div>
              </div>
            </div>

            <div class="divider"></div>

            <!-- Webhook Specific Config -->
            <div class="webhook-section-box">
              <h3 class="section-subtitle">Outgoing Webhook Configuration</h3>
              <p class="section-desc">Provide your webhook endpoints to receive events logs on system adjustments.</p>

              <div class="form-grid mt-md">
                <div class="form-group">
                  <label>Endpoint URL</label>
                  <input v-model="webhookUrl" type="url" placeholder="https://api.yourdomain.com/webhook" />
                </div>
                <div class="form-group">
                  <label>Secret Signing Key</label>
                  <input v-model="webhookSecret" type="password" placeholder="whsec_..." />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Detected Telegram Chats Modal -->
    <Teleport to="body">
      <div v-if="showDetectedModal" class="modal-backdrop-telegram" @click.self="showDetectedModal = false">
        <div class="modal-dialog-telegram">
          <div class="modal-header-telegram">
            <div class="dialog-icon-tg">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
              </svg>
            </div>
            <div>
              <h3 class="dialog-title-tg">Select Your Telegram Chat</h3>
              <p class="dialog-sub-tg">Choose which chat or channel should receive system notifications.</p>
            </div>
            <button class="dialog-close-tg" @click="showDetectedModal = false">✕</button>
          </div>
          <div class="modal-body-tg">
            <div v-if="detectedChats.length === 0" class="no-chats-tg">
              No active chats detected yet. Send a message to your bot on Telegram first.
            </div>
            <div v-else class="detected-chats-list">
              <div
                v-for="c in detectedChats"
                :key="c.id"
                class="detected-chat-card"
                @click="applyDetectedChat(c)"
              >
                <div class="chat-card-info">
                  <span class="chat-title-text">{{ c.title }}</span>
                  <span class="chat-id-badge">ID: {{ c.id }} · {{ c.type }}</span>
                  <span v-if="c.username" class="chat-uname-badge">{{ c.username }}</span>
                </div>
                <button class="btn-select-chat" @click.stop="applyDetectedChat(c)">
                  Select
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </DashboardLayout>
</template>

<style scoped>
/* ═══════════════════════════════════════════════
   SETTINGS PAGE — Modern, Clean Redesign
   ═══════════════════════════════════════════════ */

.settings-page {
  max-width: 1280px;
  padding: 32px 40px;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  color: #0f172a;
  background-color: #f8fafc;
  min-height: 100vh;
}

/* ── 1. Executive Hero Header Card ─────────────────────────── */
.hero-header-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #ffffff;
  border: 1px solid #eef2f6;
  border-radius: 16px;
  padding: 24px 28px;
  margin-bottom: 28px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.03);
  gap: 20px;
  flex-wrap: wrap;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  background: #eff6ff;
  border-radius: 9999px;
  font-size: 11px;
  font-weight: 700;
  color: #0152cc;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 8px;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #0152cc;
  box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.7);
  animation: pulseRing 1.8s infinite;
}

@keyframes pulseRing {
  0% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0.6); }
  70% { box-shadow: 0 0 0 8px rgba(1, 82, 204, 0); }
  100% { box-shadow: 0 0 0 0 rgba(1, 82, 204, 0); }
}

.hero-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.hero-main-title {
  font-size: 24px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.3px;
}

.assets-count-chip {
  font-size: 12px;
  font-weight: 700;
  color: #0152cc;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  padding: 3px 10px;
  border-radius: 9999px;
}

.hero-subtitle {
  font-size: 13px;
  color: #64748b;
  margin: 6px 0 0;
  max-width: 680px;
  line-height: 1.5;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

/* ── Buttons ─────────────────────────────────── */
.btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-primary {
  background: #0152cc;
  color: white;
  border: none;
}

.btn-primary:hover:not(:disabled) {
  background: #0043aa;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.15);
  transform: translateY(-1px);
}

.btn-outline {
  background: white;
  color: #475569;
  border: 1px solid #e2e8f0;
}

.btn-outline:hover:not(:disabled) {
  background: #f8fafc;
  border-color: #cbd5e1;
  color: #0f172a;
  transform: translateY(-1px);
}

/* ── Save Toast ──────────────────────────────── */
.save-toast {
  position: fixed;
  bottom: 32px;
  right: 32px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 20px;
  background: #065f46;
  color: white;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.15);
  z-index: 1000;
}

.toast-enter-active { animation: toastIn 0.3s ease; }
.toast-leave-active { animation: toastOut 0.3s ease; }

@keyframes toastIn {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes toastOut {
  from { opacity: 1; transform: translateY(0); }
  to { opacity: 0; transform: translateY(20px); }
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.spin {
  animation: spin 1s linear infinite;
}

/* ── Settings Layout Container ─────────────────── */
.settings-container {
  display: grid;
  grid-template-columns: 250px 1fr;
  gap: 32px;
  margin-top: 24px;
}

@media (max-width: 900px) {
  .settings-container {
    grid-template-columns: 1fr;
    gap: 24px;
  }
}

.settings-sidebar {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tab-btn {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: #ffffff;
  color: #64748b;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
  text-align: left;
  width: 100%;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.tab-btn:hover {
  background-color: #f8fafc;
  color: #0f172a;
  border-color: #e2e8f0;
  transform: translateX(2px);
}

.tab-btn.active {
  background-color: #eff6ff;
  color: #0152cc;
  font-weight: 700;
  border-color: #bfdbfe;
  box-shadow: 0 4px 12px rgba(1, 82, 204, 0.08);
}

.tab-icon {
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: inherit;
}

.tab-icon :deep(svg) {
  width: 18px;
  height: 18px;
}

/* ── Content Panel ───────────────────────────── */
.settings-content {
  background: white;
  border: 1px solid #edf0f4;
  border-radius: 16px;
  padding: 32px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.settings-section {
  display: flex;
  flex-direction: column;
}

.section-title {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 6px;
}

.section-desc {
  font-size: 13px;
  color: #64748b;
  margin: 0 0 24px;
  line-height: 1.5;
}

.divider {
  height: 1px;
  background-color: #f1f5f9;
  margin: 24px 0;
}

/* ── Forms Grid & Styling ─────────────────────── */
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 20px;
}

@media (max-width: 600px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group label {
  font-size: 12px;
  font-weight: 700;
  color: #475569;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.form-group input,
.form-group select,
.form-group textarea {
  padding: 10px 14px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 13.5px;
  color: #0f172a;
  background: white;
  outline: none;
  font-family: inherit;
  width: 100%;
  box-sizing: border-box;
}

.form-group input:focus,
.form-group select:focus,
.form-group textarea:focus {
  border-color: #0152cc;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.1);
}

.section-subtitle {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 16px;
}

/* ── Toggles / Switches ───────────────────────── */
.toggles-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.toggle-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #f8fafc;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  padding: 16px 20px;
}

.toggle-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-right: 16px;
}

.toggle-label {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}

.toggle-desc {
  font-size: 12px;
  color: #64748b;
  line-height: 1.4;
}

/* Switch */
.switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  flex-shrink: 0;
}

.switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider {
  position: absolute;
  cursor: pointer;
  inset: 0;
  background-color: #cbd5e1;
  border-radius: 34px;
  transition: .2s;
}

.slider:before {
  position: absolute;
  content: "";
  height: 18px;
  width: 18px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  border-radius: 50%;
  transition: .2s;
  box-shadow: 0 1px 3px rgba(0,0,0,0.1);
}

input:checked + .slider {
  background-color: #0152cc;
}

input:checked + .slider:before {
  transform: translateX(20px);
}

/* ── Integrations ────────────────────────────── */
.integrations-list-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 20px;
}

@media (max-width: 700px) {
  .integrations-list-grid {
    grid-template-columns: 1fr;
  }
}

.integration-item-card {
  border: 1px solid #edf0f4;
  border-radius: 14px;
  padding: 20px;
  background: white;
  transition: all 0.2s ease;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.integration-item-card:hover {
  border-color: #cbd5e1;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.02);
}

.integration-header-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.integration-logo-box {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: white;
}

.integration-name-txt {
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
  flex: 1;
}

.integration-action-btn {
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  border: 1px solid #e2e8f0;
  background: white;
  color: #475569;
  transition: all 0.15s ease;
}

.integration-action-btn:hover {
  border-color: #0152cc;
  color: #0152cc;
  background: #eff6ff;
}

.integration-action-btn.connected {
  background: #fef2f2;
  color: #dc2626;
  border-color: #fee2e2;
}

.integration-action-btn.connected:hover {
  background: #fde8e8;
  border-color: #f8b4b4;
}

.integration-description-txt {
  font-size: 12px;
  color: #64748b;
  line-height: 1.4;
}

.webhook-section-box {
  display: flex;
  flex-direction: column;
}

/* ── Telegram Bot Dedicated Box ────────────── */
.telegram-section-box {
  background: #ffffff;
  border: 1px solid #c7e6fa;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 4px 18px rgba(0, 136, 204, 0.04);
}

.telegram-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.telegram-title-wrap {
  display: flex;
  align-items: center;
  gap: 14px;
}

.telegram-icon-circle {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: #0088cc;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(0, 136, 204, 0.25);
}

.telegram-form-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.form-label-with-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  margin-bottom: 6px;
}

.field-hint-link {
  color: #0088cc;
  font-size: 11px;
  text-decoration: none;
  font-weight: 700;
}

.field-hint-link:hover {
  text-decoration: underline;
}

.field-hint-btn {
  background: none;
  border: none;
  color: #0088cc;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
}

.field-hint-btn:hover:not(:disabled) {
  text-decoration: underline;
}

.field-hint-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.input-with-action {
  position: relative;
  display: flex;
  align-items: center;
}

.input-with-action input {
  width: 100%;
  padding-right: 40px;
}

.btn-input-icon {
  position: absolute;
  right: 10px;
  background: none;
  border: none;
  cursor: pointer;
  font-size: 14px;
  padding: 4px;
  opacity: 0.7;
}

.btn-input-icon:hover {
  opacity: 1;
}

.sub-label {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  margin-bottom: 10px;
}

.events-checkbox-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

@media (max-width: 768px) {
  .events-checkbox-grid {
    grid-template-columns: 1fr;
  }
}

.event-check-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: #1e293b;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  padding: 8px 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.event-check-item:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}

.telegram-test-bar {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 14px 0;
  border-top: 1px solid #f1f5f9;
}

.btn-test-telegram {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 10px;
  border: none;
  background: #0088cc;
  color: white;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.18s ease;
  box-shadow: 0 4px 12px rgba(0, 136, 204, 0.2);
}

.btn-test-telegram:hover:not(:disabled) {
  background: #0077b5;
  transform: translateY(-1px);
}

.btn-test-telegram:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.btn-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: white;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.test-result-badge {
  font-size: 12.5px;
  font-weight: 600;
  padding: 8px 14px;
  border-radius: 8px;
  animation: fadeIn 0.2s ease;
}

.test-result-badge.success {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}

.test-result-badge.error {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.telegram-guide-box {
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 12px;
  padding: 14px 18px;
}

.guide-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #334155;
  margin-bottom: 8px;
}

.guide-steps-list {
  margin: 0;
  padding-left: 20px;
  font-size: 12px;
  color: #64748b;
  line-height: 1.6;
}

.guide-steps-list code {
  background: #e2e8f0;
  padding: 1px 5px;
  border-radius: 4px;
  font-family: monospace;
  font-size: 11px;
  color: #0f172a;
}

/* ── Modal Dialog for Detected Chats ───────── */
.modal-backdrop-telegram {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(4px);
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.modal-dialog-telegram {
  background: white;
  border-radius: 16px;
  max-width: 520px;
  width: 100%;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
  overflow: hidden;
}

.modal-header-telegram {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 20px;
  background: #f8fafc;
  border-bottom: 1px solid #eef2f6;
}

.dialog-icon-tg {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: #0088cc;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.dialog-title-tg {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.dialog-sub-tg {
  font-size: 11.5px;
  color: #64748b;
  margin: 2px 0 0;
}

.dialog-close-tg {
  margin-left: auto;
  background: none;
  border: none;
  font-size: 14px;
  cursor: pointer;
  color: #94a3b8;
  padding: 4px;
}

.dialog-close-tg:hover {
  color: #0f172a;
}

.modal-body-tg {
  padding: 20px;
  max-height: 340px;
  overflow-y: auto;
}

.no-chats-tg {
  text-align: center;
  font-size: 13px;
  color: #64748b;
  padding: 20px;
}

.detected-chats-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.detected-chat-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.15s;
}

.detected-chat-card:hover {
  background: #eff6ff;
  border-color: #0088cc;
}

.chat-card-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.chat-title-text {
  font-size: 13.5px;
  font-weight: 700;
  color: #0f172a;
}

.chat-id-badge {
  font-size: 11.5px;
  color: #64748b;
  font-family: monospace;
}

.chat-uname-badge {
  font-size: 11px;
  color: #0088cc;
  font-weight: 600;
}

.btn-select-chat {
  padding: 6px 12px;
  border-radius: 6px;
  border: none;
  background: #0088cc;
  color: white;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.btn-select-chat:hover {
  background: #0077b5;
}
</style>