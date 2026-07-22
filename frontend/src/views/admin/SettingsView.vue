<script setup>
import { ref, computed } from 'vue'
import DashboardLayout from '../../components/DashboardLayout.vue'

// ── Active Tab ─────────────────────────────────────────────────────
const activeTab = ref('general')

const tabs = [
  { id: 'general', label: 'General', icon: 'settings' },
  { id: 'security', label: 'Security', icon: 'shield' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'storage', label: 'Storage', icon: 'folder' },
  { id: 'integrations', label: 'Integrations', icon: 'link' },
]

// ── General Settings ───────────────────────────────────────────────
const generalForm = ref({
  appName: 'AssetFlow',
  timezone: 'Asia/Bangkok',
  language: 'en',
  dateFormat: 'MM/DD/YYYY',
  weekStartsOn: 'monday',
  enableAutoApproval: false,
  requireApprovalNotes: true,
  maxProjectsPerUser: 50,
})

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
const securityForm = ref({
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
})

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
const notificationForm = ref({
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
})

const digestOptions = [
  { value: 'none', label: 'No digest' },
  { value: 'daily', label: 'Daily summary' },
  { value: 'weekly', label: 'Weekly summary' },
  { value: 'instant', label: 'Instant (real-time)' },
]

// ── Storage Settings ───────────────────────────────────────────────
const storageForm = ref({
  maxFileSize: 50,
  allowedExtensions: 'jpg,jpeg,png,gif,svg,pdf,psd,ai,zip,mp4,mov',
  thumbnailQuality: 80,
  enableCompression: true,
  autoDeleteTrash: 30,
  storageProvider: 'local',
})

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
])

const webhookUrl = ref('')
const webhookSecret = ref('')

// ── Save State ─────────────────────────────────────────────────────
const saving = ref(false)
const saved = ref(false)
const activeSection = ref(null)

function saveSettings() {
  saving.value = true
  saved.value = false
  // Simulate save
  setTimeout(() => {
    saving.value = false
    saved.value = true
    setTimeout(() => { saved.value = false }, 3000)
  }, 800)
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
</script>

<template>
  <DashboardLayout>
    <div class="settings-page">
      <!-- ═══ Header ═══ -->
      <div class="page-header">
        <div>
          <h1 class="page-title">Settings</h1>
          <p class="page-subtitle">Configure your workspace preferences, security, and integrations.</p>
        </div>
        <div class="header-actions">
          <button class="btn btn-outline" @click="saveSettings">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M23 4v6h-6M1 20v-6h6"/>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            Reset to Defaults
          </button>
          <button class="btn btn-primary" @click="saveSettings" :disabled="saving">
            <svg v-if="!saving" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" class="spin">
              <circle cx="12" cy="12" r="10" stroke-dasharray="32" stroke-dashoffset="32"/>
            </svg>
            {{ saving ? 'Saving...' : 'Save Changes' }}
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

      <!-- ═══ Tab Navigation ═══ -->
      <div class="tabs-bar">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          class="tab-btn"
          :class="{ active: activeTab === tab.id }"
          @click="activeTab = tab.id"
        >
          <span class="tab-icon" v-html="getTabIcon(tab.icon)"></span>
          <span class="tab-label">{{ tab.label }}</span>
        </button>
      </div>

      <!-- ════════════════════════════════════════════════════════════
           GENERAL SETTINGS
           ════════════════════════════════════════════════════════════ -->
      <div v-if="activeTab === 'general'" class="settings-content">
        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #eef2ff; color: #4f46e5;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>
              </div>
              <div>
                <h3 class="card-title">Application Settings</h3>
                <p class="card-desc">Configure your workspace name, localization, and general preferences.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-field full-width">
                <label class="field-label">Application Name</label>
                <div class="field-input-wrapper">
                  <input v-model="generalForm.appName" type="text" class="field-input" placeholder="Enter app name" />
                </div>
                <p class="field-hint">This name will appear throughout the interface and in email notifications.</p>
              </div>

              <div class="form-field">
                <label class="field-label">Timezone</label>
                <div class="field-input-wrapper">
                  <select v-model="generalForm.timezone" class="field-select">
                    <option v-for="opt in timezoneOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>

              <div class="form-field">
                <label class="field-label">Language</label>
                <div class="field-input-wrapper">
                  <select v-model="generalForm.language" class="field-select">
                    <option v-for="opt in languageOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>

              <div class="form-field">
                <label class="field-label">Date Format</label>
                <div class="field-input-wrapper">
                  <select v-model="generalForm.dateFormat" class="field-select">
                    <option v-for="opt in dateFormatOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>

              <div class="form-field">
                <label class="field-label">Week Starts On</label>
                <div class="field-input-wrapper">
                  <select v-model="generalForm.weekStartsOn" class="field-select">
                    <option value="monday">Monday</option>
                    <option value="sunday">Sunday</option>
                    <option value="saturday">Saturday</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #f0fdf4; color: #16a34a;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              </div>
              <div>
                <h3 class="card-title">Approval Workflow</h3>
                <p class="card-desc">Configure how approvals and reviews work in your workspace.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Auto-approval for trusted users</span>
                    <span class="toggle-hint">Automatically approve assets uploaded by Admin and Creative Lead roles.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="generalForm.enableAutoApproval" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Require approval notes</span>
                    <span class="toggle-hint">Force reviewers to provide notes when approving or rejecting assets.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="generalForm.requireApprovalNotes" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field">
                <label class="field-label">Max Projects Per User</label>
                <div class="field-input-wrapper">
                  <input v-model.number="generalForm.maxProjectsPerUser" type="number" class="field-input" min="1" max="500" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ════════════════════════════════════════════════════════════
           SECURITY SETTINGS
           ════════════════════════════════════════════════════════════ -->
      <div v-if="activeTab === 'security'" class="settings-content">
        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #fef2f2; color: #dc2626;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              </div>
              <div>
                <h3 class="card-title">Password Policy</h3>
                <p class="card-desc">Define password requirements and authentication rules for your workspace.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-field">
                <label class="field-label">Minimum Password Length</label>
                <div class="field-input-wrapper">
                  <input v-model.number="securityForm.passwordMinLength" type="number" class="field-input" min="6" max="32" />
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Require special characters</span>
                    <span class="toggle-hint">Passwords must include at least one special character (!@#$%^&*).</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="securityForm.requireSpecialChars" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Require numbers</span>
                    <span class="toggle-hint">Passwords must include at least one numeric digit (0-9).</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="securityForm.requireNumbers" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Require uppercase letters</span>
                    <span class="toggle-hint">Passwords must include at least one uppercase letter (A-Z).</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="securityForm.requireUppercase" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #f5f3ff; color: #7c3aed;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              </div>
              <div>
                <h3 class="card-title">Session & Access Control</h3>
                <p class="card-desc">Manage session timeouts, login attempts, and access restrictions.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-field">
                <label class="field-label">Session Timeout</label>
                <div class="field-input-wrapper">
                  <select v-model="securityForm.sessionTimeout" class="field-select">
                    <option v-for="opt in sessionTimeoutOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>

              <div class="form-field">
                <label class="field-label">Max Login Attempts</label>
                <div class="field-input-wrapper">
                  <input v-model.number="securityForm.maxLoginAttempts" type="number" class="field-input" min="3" max="20" />
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Two-factor authentication</span>
                    <span class="toggle-hint">Require 2FA for all admin accounts to enhance security.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="securityForm.twoFactorAuth" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">IP whitelist</span>
                    <span class="toggle-hint">Restrict admin panel access to specific IP addresses only.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="securityForm.ipWhitelistEnabled" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div v-if="securityForm.ipWhitelistEnabled" class="form-field full-width">
                <label class="field-label">Allowed IP Addresses</label>
                <div class="field-input-wrapper">
                  <textarea v-model="securityForm.ipWhitelist" class="field-textarea" placeholder="Enter IP addresses, one per line&#10;e.g. 192.168.1.0/24&#10;203.0.113.0/24" rows="3"></textarea>
                </div>
                <p class="field-hint">Enter CIDR notation or individual IPs, one per line.</p>
              </div>

              <div class="form-field">
                <label class="field-label">Audit Log Retention</label>
                <div class="field-input-wrapper">
                  <select v-model="securityForm.auditLogRetention" class="field-select">
                    <option v-for="opt in retentionOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ════════════════════════════════════════════════════════════
           NOTIFICATION SETTINGS
           ════════════════════════════════════════════════════════════ -->
      <div v-if="activeTab === 'notifications'" class="settings-content">
        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #eff6ff; color: #2563eb;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><path d="M22 6l-10 7L2 6"/></svg>
              </div>
              <div>
                <h3 class="card-title">Email Notifications</h3>
                <p class="card-desc">Control which events trigger email notifications to users.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Asset approved</span>
                    <span class="toggle-hint">Notify uploader when their asset is approved.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.emailOnApproval" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Asset rejected</span>
                    <span class="toggle-hint">Notify uploader when their asset is rejected with notes.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.emailOnRejection" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">New comment</span>
                    <span class="toggle-hint">Notify when someone leaves a comment on an asset.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.emailOnComment" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">New upload</span>
                    <span class="toggle-hint">Notify project members when new assets are uploaded.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.emailOnUpload" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Project updates</span>
                    <span class="toggle-hint">Notify when project details, status, or deadlines change.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.emailOnProjectUpdate" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field">
                <label class="field-label">Email Digest</label>
                <div class="field-input-wrapper">
                  <select v-model="notificationForm.emailDigest" class="field-select">
                    <option v-for="opt in digestOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #fdf2f8; color: #db2777;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
              </div>
              <div>
                <h3 class="card-title">In-App Notifications</h3>
                <p class="card-desc">Configure which notifications appear inside the application.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Asset approved</span>
                    <span class="toggle-hint">Show in-app notification when an asset is approved.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.inAppOnApproval" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Asset rejected</span>
                    <span class="toggle-hint">Show in-app notification when an asset is rejected.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.inAppOnRejection" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">New comment</span>
                    <span class="toggle-hint">Show in-app notification for new comments.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.inAppOnComment" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">New upload</span>
                    <span class="toggle-hint">Show in-app notification for new asset uploads.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.inAppOnUpload" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Project updates</span>
                    <span class="toggle-hint">Show in-app notification for project changes.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.inAppOnProjectUpdate" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Mentions only</span>
                    <span class="toggle-hint">Only notify when you are specifically @mentioned in comments.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="notificationForm.notifyMentionsOnly" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ════════════════════════════════════════════════════════════
           STORAGE SETTINGS
           ════════════════════════════════════════════════════════════ -->
      <div v-if="activeTab === 'storage'" class="settings-content">
        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #fff7ed; color: #ea580c;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
              </div>
              <div>
                <h3 class="card-title">File Storage</h3>
                <p class="card-desc">Manage file upload limits, storage provider, and compression settings.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-field">
                <label class="field-label">Storage Provider</label>
                <div class="field-input-wrapper">
                  <select v-model="storageForm.storageProvider" class="field-select">
                    <option v-for="opt in storageProviderOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>

              <div class="form-field">
                <label class="field-label">Max File Size</label>
                <div class="field-input-wrapper">
                  <select v-model="storageForm.maxFileSize" class="field-select">
                    <option v-for="opt in fileSizeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>

              <div class="form-field full-width">
                <label class="field-label">Allowed File Extensions</label>
                <div class="field-input-wrapper">
                  <input v-model="storageForm.allowedExtensions" type="text" class="field-input" placeholder="jpg,png,pdf" />
                </div>
                <p class="field-hint">Comma-separated list of allowed file extensions.</p>
              </div>

              <div class="form-field">
                <label class="field-label">Thumbnail Quality (%)</label>
                <div class="field-input-wrapper">
                  <input v-model.number="storageForm.thumbnailQuality" type="number" class="field-input" min="10" max="100" />
                </div>
              </div>

              <div class="form-field full-width">
                <div class="toggle-row">
                  <div class="toggle-info">
                    <span class="toggle-label">Enable image compression</span>
                    <span class="toggle-hint">Automatically compress uploaded images to save storage space.</span>
                  </div>
                  <label class="toggle-switch">
                    <input v-model="storageForm.enableCompression" type="checkbox" />
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <div class="form-field">
                <label class="field-label">Auto-delete trash after</label>
                <div class="field-input-wrapper">
                  <select v-model="storageForm.autoDeleteTrash" class="field-select">
                    <option :value="7">7 days</option>
                    <option :value="14">14 days</option>
                    <option :value="30">30 days</option>
                    <option :value="60">60 days</option>
                    <option :value="0">Never</option>
                  </select>
                  <svg class="select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ════════════════════════════════════════════════════════════
           INTEGRATIONS SETTINGS
           ════════════════════════════════════════════════════════════ -->
      <div v-if="activeTab === 'integrations'" class="settings-content">
        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #ecfeff; color: #0891b2;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
              </div>
              <div>
                <h3 class="card-title">Connected Services</h3>
                <p class="card-desc">Connect your favorite tools and services to extend AssetFlow's capabilities.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="integrations-grid">
              <div v-for="integration in integrations" :key="integration.id" class="integration-card" :class="{ connected: integration.connected }">
                <div class="integration-top">
                  <div class="integration-icon" :style="{ background: integration.bgColor, color: integration.color }">
                    <span class="integration-initial">{{ integration.name.charAt(0) }}</span>
                  </div>
                  <div class="integration-info">
                    <span class="integration-name">{{ integration.name }}</span>
                    <span class="integration-desc">{{ integration.description }}</span>
                  </div>
                </div>
                <div class="integration-bottom">
                  <span class="integration-status" :class="{ active: integration.connected }">
                    <span class="status-indicator-dot" :class="{ on: integration.connected }"></span>
                    {{ integration.connected ? 'Connected' : 'Not connected' }}
                  </span>
                  <button
                    class="integration-btn"
                    :class="{ connected: integration.connected }"
                    @click="toggleIntegration(integration)"
                  >
                    {{ integration.connected ? 'Disconnect' : 'Connect' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="settings-card">
          <div class="card-header">
            <div class="card-header-left">
              <div class="card-icon" style="background: #f3f4f6; color: #6b7280;">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 14.66V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5.34"/><polygon points="18 2 22 6 12 16 8 16 8 12 18 2"/></svg>
              </div>
              <div>
                <h3 class="card-title">Webhook Configuration</h3>
                <p class="card-desc">Send real-time events to your own endpoints for custom integrations.</p>
              </div>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-field full-width">
                <label class="field-label">Webhook URL</label>
                <div class="field-input-wrapper">
                  <input v-model="webhookUrl" type="url" class="field-input" placeholder="https://your-server.com/webhook" />
                </div>
              </div>

              <div class="form-field full-width">
                <label class="field-label">Secret Key</label>
                <div class="field-input-wrapper">
                  <input v-model="webhookSecret" type="password" class="field-input" placeholder="Enter webhook secret for HMAC verification" />
                </div>
                <p class="field-hint">Used to sign webhook payloads for verification.</p>
              </div>

              <div class="form-field full-width">
                <div class="webhook-events">
                  <span class="field-label" style="margin-bottom: 8px;">Trigger Events</span>
                  <div class="event-chips">
                    <span class="event-chip active">asset.created</span>
                    <span class="event-chip active">asset.updated</span>
                    <span class="event-chip active">asset.approved</span>
                    <span class="event-chip active">asset.rejected</span>
                    <span class="event-chip">asset.deleted</span>
                    <span class="event-chip">user.created</span>
                    <span class="event-chip">project.created</span>
                    <span class="event-chip">comment.created</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </DashboardLayout>
</template>

<style scoped>
/* ═══════════════════════════════════════════════
   SETTINGS PAGE — Modern, Clean Design
   ═══════════════════════════════════════════════ */

.settings-page {
  max-width: 960px;
  background-color: #fafbfc;
  padding: 32px 40px;
  font-family: 'Quicksand', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
}

/* ── Header ──────────────────────────────────── */
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
}

.page-title {
  font-size: 24px;
  font-weight: 700;
  color: #111827;
  margin: 0;
}

.page-subtitle {
  font-size: 13px;
  color: #6b7280;
  margin: 4px 0 0;
}

.header-actions {
  display: flex;
  gap: 10px;
}

/* ── Buttons ─────────────────────────────────── */
.btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-primary {
  background: #0152cc;
  color: #fff;
  border: none;
}

.btn-primary:hover:not(:disabled) {
  background: #0043aa;
}

.btn-outline {
  background: #fff;
  color: #374151;
  border: 1px solid #e2e8f0;
}

.btn-outline:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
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
  color: #fff;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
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

/* ── Tab Navigation ──────────────────────────── */
.tabs-bar {
  display: flex;
  gap: 4px;
  margin-bottom: 28px;
  background: #fff;
  border: 1px solid #edf0f4;
  border-radius: 10px;
  padding: 4px;
  overflow-x: auto;
}

.tab-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #64748b;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
  font-family: inherit;
}

.tab-btn:hover {
  color: #1e293b;
  background: #f1f5f9;
}

.tab-btn.active {
  color: #0152cc;
  background: #eff6ff;
}

.tab-icon {
  display: flex;
  align-items: center;
  width: 16px;
  height: 16px;
}

.tab-icon :deep(svg) {
  width: 16px;
  height: 16px;
}

/* ── Settings Cards ──────────────────────────── */
.settings-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.settings-card {
  background: #fff;
  border: 1px solid #edf0f4;
  border-radius: 12px;
  overflow: hidden;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 20px 24px;
  border-bottom: 1px solid #f1f5f9;
}

.card-header-left {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.card-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.card-title {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
}

.card-desc {
  font-size: 12px;
  color: #64748b;
  margin: 3px 0 0;
}

.card-body {
  padding: 24px;
}

/* ── Form Grid ───────────────────────────────── */
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-field.full-width {
  grid-column: 1 / -1;
}

.field-label {
  font-size: 12px;
  font-weight: 600;
  color: #374151;
}

.field-hint {
  font-size: 11px;
  color: #94a3b8;
  margin: 2px 0 0;
}

.field-input-wrapper {
  position: relative;
}

.field-input {
  width: 100%;
  padding: 10px 12px;
  border: 1.5px solid #e2e8f0;
  border-radius: 8px;
  font-size: 13px;
  color: #1e293b;
  background: #fafbfc;
  outline: none;
  transition: all 0.2s;
  box-sizing: border-box;
  font-family: inherit;
}

.field-input:focus {
  border-color: #0152cc;
  background: #fff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.08);
}

.field-input::placeholder {
  color: #b0b8c4;
}

.field-select {
  width: 100%;
  padding: 10px 36px 10px 12px;
  border: 1.5px solid #e2e8f0;
  border-radius: 8px;
  font-size: 13px;
  color: #1e293b;
  background: #fafbfc;
  outline: none;
  transition: all 0.2s;
  appearance: none;
  cursor: pointer;
  box-sizing: border-box;
  font-family: inherit;
}

.field-select:focus {
  border-color: #0152cc;
  background: #fff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.08);
}

.select-chevron {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
}

.field-textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1.5px solid #e2e8f0;
  border-radius: 8px;
  font-size: 13px;
  color: #1e293b;
  background: #fafbfc;
  outline: none;
  transition: all 0.2s;
  box-sizing: border-box;
  font-family: inherit;
  resize: vertical;
  min-height: 72px;
}

.field-textarea:focus {
  border-color: #0152cc;
  background: #fff;
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.08);
}

/* ── Toggle Switch ───────────────────────────── */
.toggle-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding: 8px 0;
}

.toggle-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.toggle-label {
  font-size: 13px;
  font-weight: 600;
  color: #1e293b;
}

.toggle-hint {
  font-size: 11px;
  color: #94a3b8;
}

.toggle-switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  flex-shrink: 0;
}

.toggle-switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.toggle-slider {
  position: absolute;
  cursor: pointer;
  inset: 0;
  background: #cbd5e1;
  border-radius: 24px;
  transition: all 0.2s;
}

.toggle-slider::before {
  content: '';
  position: absolute;
  left: 3px;
  top: 3px;
  width: 18px;
  height: 18px;
  background: #fff;
  border-radius: 50%;
  transition: all 0.2s;
  box-shadow: 0 1px 3px rgba(0,0,0,0.1);
}

.toggle-switch input:checked + .toggle-slider {
  background: #0152cc;
}

.toggle-switch input:checked + .toggle-slider::before {
  transform: translateX(20px);
}

.toggle-switch input:focus-visible + .toggle-slider {
  box-shadow: 0 0 0 3px rgba(1, 82, 204, 0.15);
}

/* ── Integrations Grid ───────────────────────── */
.integrations-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.integration-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  padding: 18px;
  border: 1px solid #edf0f4;
  border-radius: 10px;
  transition: all 0.2s;
}

.integration-card:hover {
  border-color: #d1d5db;
  box-shadow: 0 2px 8px rgba(0,0,0,0.04);
}

.integration-card.connected {
  border-color: #bbf7d0;
  background: #fafdfb;
}

.integration-top {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.integration-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 16px;
  font-weight: 700;
}

.integration-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.integration-name {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
}

.integration-desc {
  font-size: 11px;
  color: #64748b;
  line-height: 1.4;
}

.integration-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.integration-status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  color: #9ca3af;
}

.integration-status.active {
  color: #16a34a;
}

.status-indicator-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #d1d5db;
}

.status-indicator-dot.on {
  background: #22c55e;
  box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.2);
}

.integration-btn {
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
  border: 1px solid #e2e8f0;
  background: #fff;
  color: #64748b;
  font-family: inherit;
}

.integration-btn:hover {
  border-color: #0152cc;
  color: #0152cc;
  background: #f0f4fc;
}

.integration-btn.connected {
  background: #fef2f2;
  color: #dc2626;
  border-color: #fecaca;
}

.integration-btn.connected:hover {
  background: #fee2e2;
}

/* ── Webhook Events ──────────────────────────── */
.webhook-events {
  display: flex;
  flex-direction: column;
}

.event-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.event-chip {
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  background: #f3f4f6;
  color: #6b7280;
  cursor: pointer;
  transition: all 0.15s;
  border: 1px solid transparent;
}

.event-chip:hover {
  border-color: #d1d5db;
}

.event-chip.active {
  background: #eff6ff;
  color: #2563eb;
  border-color: #bfdbfe;
}

/* ── Responsive ──────────────────────────────── */
@media (max-width: 768px) {
  .settings-page {
    padding: 20px 16px;
  }

  .page-header {
    flex-direction: column;
    gap: 12px;
  }

  .header-actions {
    width: 100%;
  }

  .header-actions .btn {
    flex: 1;
    justify-content: center;
  }

  .tabs-bar {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .integrations-grid {
    grid-template-columns: 1fr;
  }
}
</style>