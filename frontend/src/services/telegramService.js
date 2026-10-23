/**
 * Telegram Notification Service
 * Connects the Creative Asset Approval System to Telegram Bot API with 1-Click Deep Linking,
 * Per-User Account Pairing, and Actionable Workspace Deep Links.
 */

import { supabase } from '../lib/supabase'

const STORAGE_KEY = 'caas_telegram_settings'
export const BOT_USERNAME = 'assetsystem_bot'
export const DEFAULT_BOT_TOKEN = '8877376213:AAG6aggmxW4fNpvyiJ5prawWrQBzRci8768'
export const APP_BASE_URL = 'https://creative-asset-approval-system-ydm9.vercel.app'
export const DASHBOARD_LOGIN_URL = 'https://creative-asset-approval-system-ydm9.vercel.app/login'

export function getAppBaseUrl() {
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    if (!window.location.origin.includes('localhost') && !window.location.origin.includes('127.0.0.1')) {
      return window.location.origin
    }
  }
  return APP_BASE_URL
}

export const DEFAULT_TELEGRAM_CONFIG = {
  enabled: true,
  botToken: DEFAULT_BOT_TOKEN,
  chatId: '', // Default / Broadcast Chat ID
  notifyEvents: {
    project_assigned: true,
    task_assigned: true,
    asset_uploaded: true,
    revision_requested: true,
    asset_approved: true,
    comment_added: true,
    project_completed: true,
  },
}

/**
 * Get the current Telegram configuration from localStorage
 */
export function getTelegramConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        ...DEFAULT_TELEGRAM_CONFIG,
        ...parsed,
        botToken: parsed.botToken || DEFAULT_BOT_TOKEN,
        notifyEvents: {
          ...DEFAULT_TELEGRAM_CONFIG.notifyEvents,
          ...(parsed.notifyEvents || {}),
        },
      }
    }
  } catch (err) {
    console.error('Error reading telegram config from localStorage:', err)
  }
  return { ...DEFAULT_TELEGRAM_CONFIG }
}

/**
 * Save the Telegram configuration to localStorage
 */
export function saveTelegramConfig(config) {
  try {
    const updated = {
      ...DEFAULT_TELEGRAM_CONFIG,
      ...config,
      botToken: config.botToken || DEFAULT_BOT_TOKEN,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    window.dispatchEvent(new CustomEvent('telegram-config-updated', { detail: updated }))
    return true
  } catch (err) {
    console.error('Error saving telegram config to localStorage:', err)
    return false
  }
}

/**
 * Generate 1-Click Telegram Deep Link for automatic user pairing
 * @param {string} userId
 * @returns {string}
 */
export function getTelegramDeepLink(userId) {
  if (!userId) return `https://t.me/${BOT_USERNAME}`
  const payload = `link_${userId.replace(/-/g, '')}`
  return `https://t.me/${BOT_USERNAME}?start=${payload}`
}

/**
 * Fetch recent updates from the bot to help user discover their Chat ID
 * @param {string} botToken
 */
export async function getBotUpdates(botToken) {
  const token = (botToken || DEFAULT_BOT_TOKEN).trim()
  if (!token) return { success: false, error: 'Bot Token is required' }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`)
    const result = await res.json()
    if (!result.ok) {
      return { success: false, error: result.description }
    }

    const chats = []
    const rawUpdates = result.result || []
    const seen = new Set()

    for (const update of rawUpdates) {
      const msg = update.message || update.channel_post || update.my_chat_member
      if (msg && msg.chat) {
        const c = msg.chat
        if (!seen.has(c.id)) {
          seen.add(c.id)
          chats.push({
            id: String(c.id),
            title: c.title || `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.username || 'Direct Message',
            type: c.type, // 'private', 'group', 'supergroup', 'channel'
            username: c.username ? `@${c.username}` : null,
            lastText: msg.text || '',
          })
        }
      }
    }

    return { success: true, chats, raw: rawUpdates }
  } catch (err) {
    return { success: false, error: err.message || 'Failed to fetch bot updates' }
  }
}

/**
 * Check if a user has paired their Telegram via the 1-click deep link
 * @param {string} userId
 * @param {string} botToken
 */
export async function checkForTelegramPairing(userId, botToken = DEFAULT_BOT_TOKEN) {
  if (!userId) return { paired: false, error: 'User ID is required' }
  const cleanId = userId.replace(/-/g, '')
  const targetPayload = `/start link_${cleanId}`

  try {
    const updatesRes = await getBotUpdates(botToken)
    if (!updatesRes.success) return { paired: false, error: updatesRes.error }

    for (const update of updatesRes.raw || []) {
      const msg = update.message
      if (msg && msg.chat && msg.text) {
        if (msg.text.includes(targetPayload) || msg.text.includes(`link_${cleanId}`)) {
          const chatId = String(msg.chat.id)
          const username = msg.chat.username ? `@${msg.chat.username}` : null
          const title = msg.chat.title || `${msg.chat.first_name || ''} ${msg.chat.last_name || ''}`.trim() || username

          // Save to user profile in Supabase
          await linkTelegramChatIdToUser(userId, chatId)

          // Send automated confirmation message on Telegram
          await sendTelegramMessage(
            botToken,
            chatId,
            `🎉 <b>Account Linked Successfully!</b>\n\nWelcome <b>${title}</b>. Your Telegram is now connected to the <b>Creative Asset Approval System</b>.\n\nYou will receive real-time notifications when projects, reviews, comments, and approvals occur.`
          )

          return {
            paired: true,
            chatId,
            username,
            title,
          }
        }
      }
    }

    return { paired: false }
  } catch (err) {
    return { paired: false, error: err.message }
  }
}

/**
 * Link Telegram Chat ID to the authenticated user in Supabase
 */
export async function linkTelegramChatIdToUser(userId, chatId) {
  if (!userId || !chatId) return false
  try {
    const { error } = await supabase
      .from('users')
      .update({ telegram_chat_id: String(chatId) })
      .eq('user_id', userId)

    if (error) console.warn('Could not update user telegram_chat_id in Supabase:', error.message)
    return !error
  } catch (err) {
    console.warn('Error linking telegram_chat_id to user:', err)
    return false
  }
}

let isTelegramChatIdColumnAvailable = true

/**
 * Fetch a user's Telegram Chat ID from Supabase
 */
export async function getUserTelegramChatId(userId) {
  if (!userId || !isTelegramChatIdColumnAvailable) return null
  try {
    const { data, error } = await supabase
      .from('users')
      .select('telegram_chat_id')
      .eq('user_id', userId)
      .maybeSingle()

    if (error) {
      if (error.code === '42703' || error.message?.includes('telegram_chat_id') || error.code === 'PGRST204') {
        isTelegramChatIdColumnAvailable = false
        console.info('Telegram chat ID column not found in public.users table; skipping Telegram user chat lookup.')
      }
      return null
    }
    return data?.telegram_chat_id || null
  } catch (err) {
    isTelegramChatIdColumnAvailable = false
    return null
  }
}

/**
 * Attempt to resolve a Telegram @username to a numerical Chat ID from bot updates
 * @param {string} botToken
 * @param {string} usernameOrChatId
 */
export async function resolveUsernameToChatId(botToken, usernameOrChatId) {
  const token = (botToken || DEFAULT_BOT_TOKEN).trim()
  const rawInput = (usernameOrChatId || '').trim()

  if (!rawInput) return { resolved: false, chatId: '', error: 'Input is empty' }

  // If already a numerical ID (e.g. 123456789 or -100123456789)
  if (/^-?\d+$/.test(rawInput)) {
    return { resolved: true, chatId: rawInput }
  }

  // Clean username (remove leading @)
  const cleanUsername = rawInput.replace(/^@/, '').toLowerCase()

  try {
    const updates = await getBotUpdates(token)
    if (!updates.success) {
      return { resolved: false, chatId: rawInput, error: updates.error }
    }

    const matchedChat = updates.chats.find(c => {
      const uname = (c.username || '').replace(/^@/, '').toLowerCase()
      return uname === cleanUsername
    })

    if (matchedChat) {
      return {
        resolved: true,
        chatId: matchedChat.id,
        chatInfo: matchedChat,
      }
    }

    return {
      resolved: false,
      chatId: rawInput,
      error: `Could not find any recent message from @${cleanUsername}.\n\n👉 Please open @${BOT_USERNAME} in Telegram and tap START so the bot can pair your account!`,
    }
  } catch (err) {
    return { resolved: false, chatId: rawInput, error: err.message }
  }
}

/**
 * Send a message via Telegram Bot API
 * @param {string} botToken
 * @param {string} chatId
 * @param {string} htmlText
 */
export async function sendTelegramMessage(botToken, chatId, htmlText) {
  const token = (botToken || DEFAULT_BOT_TOKEN).trim()
  let chat = (chatId || '').trim()

  if (!token) {
    return { success: false, error: 'Telegram Bot Token is required' }
  }
  if (!chat) {
    return { success: false, error: 'Telegram Chat ID or @username is required' }
  }

  // If input is a username (not purely numerical), attempt to auto-resolve to numerical Chat ID first
  if (!/^-?\d+$/.test(chat)) {
    const resolved = await resolveUsernameToChatId(token, chat)
    if (resolved.resolved) {
      chat = resolved.chatId
    }
  }

  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    })

    const result = await response.json()
    if (result.ok) {
      return { success: true, data: result.result }
    } else {
      let friendlyError = result.description || `Telegram API Error (${result.error_code || response.status})`
      if (friendlyError.includes('chat not found') || friendlyError.includes('bot can\'t initiate conversation')) {
        friendlyError = `Telegram could not find this chat.\n\n👉 Make sure you have opened @${BOT_USERNAME} in Telegram and tapped START!`
      }
      return {
        success: false,
        error: friendlyError,
      }
    }
  } catch (err) {
    console.error('sendTelegramMessage network error:', err)
    return {
      success: false,
      error: err.message || 'Network error while contacting Telegram API',
    }
  }
}

/**
 * Test sending a verification message to Telegram
 */
export async function sendTestNotification(botToken, chatId) {
  const timeStr = new Date().toLocaleString()
  const testMessage = `🤖 <b>Creative Asset Approval System</b>\n\n✅ <b>Telegram Integration Connected Successfully!</b>\n\n⏰ <b>Timestamp:</b> <code>${timeStr}</code>\n🔔 <b>Status:</b> Active & Listening for alerts\n\n👉 <a href="${DASHBOARD_LOGIN_URL}">Open Dashboard</a>\n\nYou will now receive live notifications for project assignments, asset reviews, comments, and approvals directly here.`
  return await sendTelegramMessage(botToken, chatId, testMessage)
}

/**
 * Enrich notification with detailed actor names, project names, and asset names from Supabase
 */
export async function enrichNotificationDetails(notification) {
  const details = {
    actorName: notification.actor_name || null,
    actorRole: notification.actor_role || null,
    projectName: null,
    assetName: null,
    taskName: notification.task_name || null,
    recipientRole: null,
  }

  try {
    // 0. Fetch recipient user role if user_id present
    if (notification.user_id) {
      const { data: recUser } = await supabase
        .from('users')
        .select('role')
        .eq('user_id', notification.user_id)
        .maybeSingle()
      if (recUser?.role) details.recipientRole = recUser.role
    }

    // 0.1 Fetch task details if task_id is present
    if (notification.task_id) {
      const { data: taskData } = await supabase
        .from('project_tasks')
        .select('task_name, project_id')
        .eq('task_id', notification.task_id)
        .maybeSingle()
      if (taskData) {
        if (!details.taskName) details.taskName = taskData.task_name
        if (!notification.project_id && taskData.project_id) {
          notification.project_id = taskData.project_id
        }
      }
    }

    // 1. Fetch asset details if asset_id is present
    if (notification.asset_id) {
      const { data: asset } = await supabase
        .from('assets')
        .select('asset_name, status, approved_by, uploaded_by, project_id')
        .eq('asset_id', notification.asset_id)
        .maybeSingle()

      if (asset) {
        details.assetName = asset.asset_name
        if (!notification.project_id && asset.project_id) {
          notification.project_id = asset.project_id
        }

        // If approved or revision event, fetch approver name
        if (notification.type === 'asset_approved' || notification.type === 'revision_requested') {
          if (asset.approved_by) {
            const { data: approver } = await supabase
              .from('users')
              .select('name, role')
              .eq('user_id', asset.approved_by)
              .maybeSingle()
            if (approver) {
              details.actorName = approver.name
              details.actorRole = approver.role || 'Creative Lead'
            }
          }
        }

        // If uploaded event, fetch uploader name
        if (notification.type === 'asset_uploaded' && asset.uploaded_by) {
          const { data: uploader } = await supabase
            .from('users')
            .select('name, role')
            .eq('user_id', asset.uploaded_by)
            .maybeSingle()
          if (uploader) {
            details.actorName = uploader.name
            details.actorRole = uploader.role || 'Designer'
          }
        }
      }
    }

    // 2. Fetch project details if project_id is present
    if (notification.project_id) {
      const { data: project } = await supabase
        .from('projects')
        .select('project_name, creative_lead_id')
        .eq('project_id', notification.project_id)
        .maybeSingle()

      if (project) {
        details.projectName = project.project_name
        if (!details.actorName && (notification.type === 'project_assigned' || notification.type === 'task_assigned')) {
          if (project.creative_lead_id) {
            const { data: lead } = await supabase
              .from('users')
              .select('name, role')
              .eq('user_id', project.creative_lead_id)
              .maybeSingle()
            if (lead) {
              details.actorName = lead.name
              details.actorRole = lead.role || 'Creative Lead'
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('enrichNotificationDetails error:', err)
  }

  return details
}

/**
 * Format system notification to Telegram HTML message with actor names and direct deep links
 */
export async function formatNotificationToTelegram(notification) {
  const type = notification.type || 'general'
  const title = notification.title || 'Notification'
  const message = notification.message || ''
  const baseUrl = getAppBaseUrl()
  const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })

  // Enrich with actor names and project/asset info
  const meta = await enrichNotificationDetails(notification)

  let emojiHeader = '🔔'
  let typeLabel = 'System Alert'
  let actorLabel = 'Action By'
  let actionLink = null
  let actionText = null

  switch (type) {
    case 'project_assigned':
      emojiHeader = '🚀'
      typeLabel = 'New Project Assigned'
      actorLabel = 'Assigned By'
      break
    case 'task_assigned':
      emojiHeader = '📋'
      typeLabel = 'New Task Assigned'
      actorLabel = 'Assigned By'
      if (notification.action_link) {
        actionLink = notification.action_link
        actionText = notification.action_text || 'Open Task & Project Workspace'
      }
      break
    case 'asset_uploaded':
      emojiHeader = '🎨'
      typeLabel = 'New Deliverable Uploaded'
      actorLabel = 'Uploaded By'
      if (notification.asset_id) {
        actionLink = `${baseUrl}/creativelead/assets/${notification.asset_id}`
        actionText = 'Review & Inspect Asset'
      }
      break
    case 'revision_requested':
      emojiHeader = '🔄'
      typeLabel = 'Revision Requested'
      actorLabel = 'Requested By'
      if (notification.asset_id) {
        actionLink = `${baseUrl}/designer/assets/${notification.asset_id}`
        actionText = 'View Revision Feedback'
      }
      break
    case 'asset_approved':
      emojiHeader = '✅'
      typeLabel = 'Asset Approved'
      actorLabel = 'Approved By'
      if (notification.asset_id) {
        actionLink = `${baseUrl}/creativelead/assets/${notification.asset_id}`
        actionText = 'View Approved Deliverable'
      }
      break
    case 'asset_rejected':
      emojiHeader = '❌'
      typeLabel = 'Asset Rejected'
      actorLabel = 'Rejected By'
      break
    case 'comment_added':
      emojiHeader = '💬'
      typeLabel = 'New Review Feedback'
      actorLabel = 'Feedback From'
      if (notification.asset_id) {
        actionLink = `${baseUrl}/creativelead/assets/${notification.asset_id}`
        actionText = 'View & Reply to Feedback'
      }
      break
    case 'project_completed':
      emojiHeader = '🏆'
      typeLabel = 'Project Completed & Delivered'
      actorLabel = 'Managed By'
      break
    default:
      emojiHeader = '🔔'
      typeLabel = title
  }

  let text = `${emojiHeader} <b>${escapeHtml(typeLabel)}</b>\n\n`

  // Project Line
  if (meta.projectName) {
    text += `📁 <b>Project:</b> ${escapeHtml(meta.projectName)}\n`
  }

  // Task Line
  if (meta.taskName) {
    text += `📋 <b>Task:</b> ${escapeHtml(meta.taskName)}\n`
  }

  // Asset Line
  if (meta.assetName) {
    text += `🎨 <b>Asset:</b> ${escapeHtml(meta.assetName)}\n`
  }

  // Actor Name Line (Approved by, Assigned by, etc.)
  if (meta.actorName) {
    text += `👤 <b>${escapeHtml(actorLabel)}:</b> ${escapeHtml(meta.actorName)}${meta.actorRole ? ` (${escapeHtml(meta.actorRole)})` : ''}\n`
  }

  // Message body / feedback
  if (message) {
    text += `\n💬 <i>"${escapeHtml(message)}"</i>\n\n`
  } else {
    text += `\n`
  }

  // Direct Interactive Action Links
  // 1. Specific Asset or Action Link (e.g. Review & Inspect Asset, View Revision Feedback, or Task Link)
  const finalActionLink = notification.action_link || actionLink
  const finalActionText = notification.action_text || actionText
  if (finalActionLink && finalActionText) {
    text += `👉 <a href="${finalActionLink}">${finalActionText}</a>\n`
  }

  // 2. Open Project Workspace link if project_id exists
  if (notification.project_id && (!finalActionLink || !finalActionLink.includes(notification.project_id))) {
    let projectWorkspaceUrl = `${baseUrl}/creativelead/projects/${notification.project_id}`
    if (meta.recipientRole === 'Designer') {
      projectWorkspaceUrl = `${baseUrl}/designer/projects?projectId=${notification.project_id}`
    } else if (meta.recipientRole === 'Admin' || meta.recipientRole === 'Super Admin') {
      projectWorkspaceUrl = `${baseUrl}/admin/projects?projectId=${notification.project_id}`
    }
    text += `👉 <a href="${projectWorkspaceUrl}">Open Project Workspace</a>\n`
  } else if (!finalActionLink && !notification.project_id) {
    // If no specific asset action and no project_id, show Open Dashboard linking to /login
    text += `👉 <a href="${DASHBOARD_LOGIN_URL}">Open Dashboard</a>\n`
  }

  text += `\n⏰ <i>${timeStr} · AssetFlow</i>`

  return text
}

function escapeHtml(unsafe) {
  if (!unsafe) return ''
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

/**
 * Fetch global system-wide Telegram integration settings from Supabase
 */
let cachedSystemSettings = null
let lastSettingsFetch = 0
let isSystemSettingsAvailable = true
let systemSettingsRealtimeChannel = null

export function initSystemSettingsRealtime() {
  if (systemSettingsRealtimeChannel) return
  try {
    systemSettingsRealtimeChannel = supabase
      .channel('system-settings-realtime-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_settings' },
        (payload) => {
          if (payload.new && payload.new.key === 'telegram_integration') {
            cachedSystemSettings = payload.new.value
            lastSettingsFetch = Date.now()
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('telegram-config-updated', { detail: payload.new.value }))
            }
          }
        }
      )
      .subscribe()
  } catch (err) {
    console.warn('initSystemSettingsRealtime error:', err)
  }
}

export async function getSystemTelegramSettings() {
  if (!isSystemSettingsAvailable) return null
  initSystemSettingsRealtime()
  const now = Date.now()
  if (cachedSystemSettings && now - lastSettingsFetch < 60000) {
    return cachedSystemSettings
  }
  try {
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'telegram_integration')
      .maybeSingle()

    if (error) {
      if (error.code === '42P01' || error.message?.includes('system_settings') || error.code === 'PGRST204') {
        isSystemSettingsAvailable = false
        console.info('Table public.system_settings not found; using local telegram config.')
      }
      lastSettingsFetch = now
      return null
    }

    if (data?.value) {
      cachedSystemSettings = data.value
      lastSettingsFetch = now
      return data.value
    }
  } catch (err) {
    isSystemSettingsAvailable = false
  }
  return null
}

const recentDispatches = new Map()

export function isRecentDuplicate(notification) {
  if (!notification) return false

  const userId = String(notification.user_id || 'all').trim()
  const projectId = String(notification.project_id || '').trim()
  const assetId = String(notification.asset_id || '').trim()
  let type = String(notification.type || 'general').trim()
  const title = String(notification.title || '').toLowerCase()
  const msg = String(notification.message || '').toLowerCase()

  // 1. Normalize misclassified types from database trigger
  // (e.g. database trigger inserting task assignments with type 'project_assigned')
  if (type === 'project_assigned' && (msg.includes('assigned to task') || title.includes('task'))) {
    type = 'task_assigned'
  }

  // 2. Extract task identifier from task_id or message text (e.g. task "banner1")
  let taskIdentifier = String(notification.task_id || '').trim()
  if (!taskIdentifier) {
    const taskMatch = msg.match(/task\s+["']?([^"']+)["']?/)
    if (taskMatch) {
      taskIdentifier = taskMatch[1].trim()
    }
  }

  // 3. Normalized core message signature (strip out variable actor suffixes like " by jessika" or punctuation)
  const normalizedMsg = msg
    .replace(/\s+by\s+[^.]+/i, '')
    .replace(/[^a-z0-9]/g, '')
    .substring(0, 60)

  // Specific key
  const specificKey = `${type}:${userId}:${projectId}:${assetId}:${taskIdentifier}:${normalizedMsg}`
  const now = Date.now()
  const lastTime = recentDispatches.get(specificKey)
  if (lastTime && now - lastTime < 30000) {
    return true
  }
  recentDispatches.set(specificKey, now)

  // Broad key for task assignments to the same user and project within 30 seconds
  if (type === 'task_assigned') {
    const broadKey = `task_assigned:${userId}:${projectId}:${taskIdentifier || normalizedMsg}`
    const lastBroad = recentDispatches.get(broadKey)
    if (lastBroad && now - lastBroad < 30000) {
      return true
    }
    recentDispatches.set(broadKey, now)
  }

  // Broad key for project assignments to the same user and project within 30 seconds
  if (type === 'project_assigned') {
    const broadProjKey = `project_assigned:${userId}:${projectId}`
    const lastProj = recentDispatches.get(broadProjKey)
    if (lastProj && now - lastProj < 30000) {
      return true
    }
    recentDispatches.set(broadProjKey, now)
  }

  // Housekeeping: purge entries older than 60s
  if (recentDispatches.size > 300) {
    for (const [k, v] of recentDispatches.entries()) {
      if (now - v > 60000) recentDispatches.delete(k)
    }
  }
  return false
}

/**
 * Dispatch a notification to Telegram if enabled
 */
export async function dispatchTelegramNotification(notification) {
  try {
    if (isRecentDuplicate(notification)) {
      return { skipped: true, reason: 'Duplicate notification suppressed within debounce window' }
    }

    const localConfig = getTelegramConfig()
    const dbSettings = await getSystemTelegramSettings()

    const botToken = (dbSettings?.bot_token || localConfig.botToken || DEFAULT_BOT_TOKEN).trim()
    const isEnabled = dbSettings?.enabled ?? localConfig.enabled ?? true
    if (!isEnabled) {
      return { skipped: true, reason: 'Telegram notifications disabled' }
    }

    // Check event type filter
    const eventType = notification.type || 'general'
    const notifyEvents = dbSettings?.notify_events || localConfig.notifyEvents || {}
    if (notifyEvents[eventType] === false) {
      return { skipped: true, reason: `Event type ${eventType} is disabled in config` }
    }

    // Collect target chat IDs (deduplicated)
    const targetChatIds = new Set()

    // 0. Try direct target chat ID if explicitly specified
    if (notification.target_chat_id && String(notification.target_chat_id).trim()) {
      targetChatIds.add(String(notification.target_chat_id).trim())
    }

    // 1. Try recipient user's personal telegram_chat_id first
    const recipientUserIds = []
    if (notification.user_id) recipientUserIds.push(notification.user_id)
    if (Array.isArray(notification.user_ids)) recipientUserIds.push(...notification.user_ids)

    for (const uid of recipientUserIds) {
      if (isTelegramChatIdColumnAvailable && uid) {
        const userChatId = await getUserTelegramChatId(uid)
        if (userChatId && String(userChatId).trim()) {
          targetChatIds.add(String(userChatId).trim())
        }
      }
    }

    // 2. If it's an asset upload or comment, ensure the project's Creative Lead receives it
    if (isTelegramChatIdColumnAvailable && notification.project_id && (eventType === 'asset_uploaded' || eventType === 'comment_added' || eventType === 'revision_requested')) {
      try {
        const { data: proj } = await supabase
          .from('projects')
          .select('creative_lead_id')
          .eq('project_id', notification.project_id)
          .maybeSingle()
        if (proj?.creative_lead_id) {
          const leadChatId = await getUserTelegramChatId(proj.creative_lead_id)
          if (leadChatId && String(leadChatId).trim()) {
            targetChatIds.add(String(leadChatId).trim())
          }
        }
      } catch (e) {
        // quiet fallback
      }
    }

    // 3. For project completed, comments, and revisions, ensure all Account Service team members receive it
    if (isTelegramChatIdColumnAvailable && (eventType === 'project_completed' || eventType === 'comment_added' || eventType === 'revision_requested')) {
      try {
        const { data: serviceUsers, error } = await supabase
          .from('users')
          .select('user_id, telegram_chat_id')
          .in('role', ['Account Service', 'Service', 'Account Service Group'])
        if (error) {
          if (error.code === '42703' || error.message?.includes('telegram_chat_id')) {
            isTelegramChatIdColumnAvailable = false
          }
        } else if (serviceUsers && serviceUsers.length > 0) {
          serviceUsers.forEach(u => {
            if (u.telegram_chat_id && String(u.telegram_chat_id).trim()) {
              targetChatIds.add(String(u.telegram_chat_id).trim())
            }
          })
        }
      } catch (e) {
        // quiet fallback
      }
    }

    // 4. Fall back or broadcast to global configured Chat ID
    const globalChatId = dbSettings?.default_chat_id || localConfig.chatId
    if (globalChatId && String(globalChatId).trim()) {
      targetChatIds.add(String(globalChatId).trim())
    }

    // 5. If targetChatIds is still empty, broadcast to any active Creative Lead, Admin, or Account Service with a linked Telegram
    if (isTelegramChatIdColumnAvailable && targetChatIds.size === 0) {
      try {
        const { data: teamUsers, error } = await supabase
          .from('users')
          .select('telegram_chat_id')
          .in('role', ['Creative Lead', 'Admin', 'Super Admin', 'Account Service', 'Service'])
          .not('telegram_chat_id', 'is', null)
        if (error) {
          if (error.code === '42703' || error.message?.includes('telegram_chat_id')) {
            isTelegramChatIdColumnAvailable = false
          }
        } else if (teamUsers && teamUsers.length > 0) {
          teamUsers.forEach(l => {
            if (l.telegram_chat_id && String(l.telegram_chat_id).trim()) {
              targetChatIds.add(String(l.telegram_chat_id).trim())
            }
          })
        }
      } catch (e) {
        // quiet fallback
      }
    }

    if (targetChatIds.size === 0) {
      console.warn('No Telegram Chat ID found for notification:', notification)
      return { skipped: true, reason: 'No user or broadcast Chat ID found' }
    }

    const html = await formatNotificationToTelegram(notification)
    const results = []
    for (const chatId of targetChatIds) {
      try {
        const res = await sendTelegramMessage(botToken, chatId, html)
        results.push(res)
      } catch (sendErr) {
        console.error(`Error sending telegram to chat ${chatId}:`, sendErr)
      }
    }

    return { success: true, count: results.length, results }
  } catch (err) {
    console.error('dispatchTelegramNotification error:', err)
    return { success: false, error: err.message }
  }
}

/**
 * Direct Event Dispatcher: Designer Uploaded Asset or New Version
 */
export async function notifyTelegramAssetUploaded({ assetId, assetName, projectId, projectName, uploaderId, uploaderName, version }) {
  try {
    let leadId = null
    let pName = projectName
    if (projectId) {
      const { data: proj } = await supabase
        .from('projects')
        .select('creative_lead_id, project_name')
        .eq('project_id', projectId)
        .maybeSingle()
      if (proj) {
        leadId = proj.creative_lead_id
        if (!pName) pName = proj.project_name
      }
    }

    let uName = uploaderName
    if (!uName && uploaderId) {
      const { data: u } = await supabase
        .from('users')
        .select('name')
        .eq('user_id', uploaderId)
        .maybeSingle()
      if (u?.name) uName = u.name
    }

    const versionStr = version ? ` (v${version})` : ''
    const notification = {
      type: 'asset_uploaded',
      user_id: leadId,
      project_id: projectId,
      asset_id: assetId,
      title: 'New Asset Deliverable',
      message: `${uName || 'Designer'} uploaded new deliverable "${assetName || 'Asset'}"${versionStr} to project "${pName || 'Project'}" for your review.`,
    }

    return await dispatchTelegramNotification(notification)
  } catch (err) {
    console.error('notifyTelegramAssetUploaded error:', err)
  }
}

/**
 * Direct Event Dispatcher: Creative Lead Approved Asset
 */
export async function notifyTelegramAssetApproved({ assetId, assetName, projectId, approverId, approverName }) {
  try {
    let uploaderId = null
    let aName = assetName
    let pId = projectId
    if (assetId) {
      const { data: asset } = await supabase
        .from('assets')
        .select('uploaded_by, asset_name, project_id')
        .eq('asset_id', assetId)
        .maybeSingle()
      if (asset) {
        uploaderId = asset.uploaded_by
        if (!aName) aName = asset.asset_name
        if (!pId) pId = asset.project_id
      }
    }

    let leadName = approverName
    if (!leadName && approverId) {
      const { data: u } = await supabase
        .from('users')
        .select('name')
        .eq('user_id', approverId)
        .maybeSingle()
      if (u?.name) leadName = u.name
    }

    const notification = {
      type: 'asset_approved',
      user_id: uploaderId,
      project_id: pId,
      asset_id: assetId,
      title: 'Asset Approved',
      message: `Your asset "${aName || 'Deliverable'}" was approved by ${leadName || 'Creative Lead'}.`,
    }

    return await dispatchTelegramNotification(notification)
  } catch (err) {
    console.error('notifyTelegramAssetApproved error:', err)
  }
}

/**
 * Direct Event Dispatcher: Creative Lead or Service Requested Revision
 */
export async function notifyTelegramRevisionRequested({ assetId, assetName, projectId, requesterId, requesterName, feedback }) {
  try {
    let uploaderId = null
    let aName = assetName
    let pId = projectId
    if (assetId) {
      const { data: asset } = await supabase
        .from('assets')
        .select('uploaded_by, asset_name, project_id')
        .eq('asset_id', assetId)
        .maybeSingle()
      if (asset) {
        uploaderId = asset.uploaded_by
        if (!aName) aName = asset.asset_name
        if (!pId) pId = asset.project_id
      }
    }

    let reqName = requesterName
    if (!reqName && requesterId) {
      const { data: u } = await supabase
        .from('users')
        .select('name')
        .eq('user_id', requesterId)
        .maybeSingle()
      if (u?.name) reqName = u.name
    }

    const notification = {
      type: 'revision_requested',
      user_id: uploaderId,
      project_id: pId,
      asset_id: assetId,
      title: 'Revision Requested',
      message: feedback ? `Revision requested by ${reqName || 'Reviewer'}: "${feedback}"` : `Revision requested on your asset "${aName || 'Deliverable'}" by ${reqName || 'Reviewer'}.`,
    }

    return await dispatchTelegramNotification(notification)
  } catch (err) {
    console.error('notifyTelegramRevisionRequested error:', err)
  }
}

/**
 * Direct Event Dispatcher: Feedback Comment Added
 */
export async function notifyTelegramCommentAdded({ assetId, projectId, commentBy, commenterName, commentText }) {
  try {
    let targetUserId = null
    let assetName = null
    let projectName = null

    if (assetId) {
      const { data: asset } = await supabase
        .from('assets')
        .select('uploaded_by, asset_name, project_id')
        .eq('asset_id', assetId)
        .maybeSingle()
      if (asset) {
        assetName = asset.asset_name
        if (asset.uploaded_by !== commentBy) {
          targetUserId = asset.uploaded_by
        }
      }
    }
    if (projectId) {
      const { data: proj } = await supabase
        .from('projects')
        .select('creative_lead_id, project_name')
        .eq('project_id', projectId)
        .maybeSingle()
      if (proj) {
        projectName = proj.project_name
        if (!targetUserId && proj.creative_lead_id !== commentBy) {
          targetUserId = proj.creative_lead_id
        }
      }
    }

    const notification = {
      type: 'comment_added',
      user_id: targetUserId,
      project_id: projectId,
      asset_id: assetId,
      title: 'New Review Feedback',
      message: commentText || 'New feedback comment added.',
    }

    // Insert in-app notifications for Account Service users if they are not the author
    try {
      const { data: serviceUsers } = await supabase
        .from('users')
        .select('user_id')
        .in('role', ['Account Service', 'Service', 'Account Service Group'])
      if (serviceUsers && serviceUsers.length > 0) {
        const notifsToInsert = serviceUsers
          .filter(u => u.user_id !== commentBy)
          .map(u => ({
            user_id: u.user_id,
            project_id: projectId,
            asset_id: assetId,
            title: 'Project Feedback Update',
            message: `${commenterName || 'Team member'} posted feedback on ${assetName ? `asset "${assetName}" in ` : ''}"${projectName || 'Project'}": "${commentText ? commentText.substring(0, 100) : ''}"`,
            type: 'comment_added',
          }))
        if (notifsToInsert.length > 0) {
          await supabase.from('notifications').insert(notifsToInsert)
        }
      }
    } catch (e) {
      console.warn('Error inserting in-app comment notifications for Account Service:', e)
    }

    return await dispatchTelegramNotification(notification)
  } catch (err) {
    console.error('notifyTelegramCommentAdded error:', err)
  }
}

/**
 * Direct Event Dispatcher: Project Completed & Delivered
 */
export async function notifyTelegramProjectCompleted({ projectId, projectName, clientName, actorName }) {
  try {
    let pName = projectName
    let cName = clientName
    let leadId = null

    if (projectId && (!pName || !leadId)) {
      const { data: proj } = await supabase
        .from('projects')
        .select('project_name, client_name, creative_lead_id')
        .eq('project_id', projectId)
        .maybeSingle()
      if (proj) {
        if (!pName) pName = proj.project_name
        if (!cName) cName = proj.client_name
        leadId = proj.creative_lead_id
      }
    }

    // 1. Insert in-app notifications for ALL Account Service users
    try {
      const { data: serviceUsers } = await supabase
        .from('users')
        .select('user_id')
        .in('role', ['Account Service', 'Service', 'Account Service Group'])
      if (serviceUsers && serviceUsers.length > 0) {
        const notifsToInsert = serviceUsers.map(u => ({
          user_id: u.user_id,
          project_id: projectId,
          title: 'Project Completed & Ready for Delivery',
          message: `Project "${pName || 'Project'}"${cName ? ` for client "${cName}"` : ''} has been completed and is ready for client review and sign-off.`,
          type: 'project_completed',
        }))
        await supabase.from('notifications').insert(notifsToInsert)
      }
    } catch (e) {
      console.warn('Error inserting in-app project completed notifications for Account Service:', e)
    }

    // 2. Dispatch Telegram notification
    const notification = {
      type: 'project_completed',
      user_id: leadId,
      project_id: projectId,
      title: 'Project Completed & Ready for Delivery',
      message: `Project "${pName || 'Project'}"${cName ? ` for client "${cName}"` : ''} has been completed and is ready for client sign-off and delivery.`,
    }

    return await dispatchTelegramNotification(notification)
  } catch (err) {
    console.error('notifyTelegramProjectCompleted error:', err)
  }
}

/**
 * Direct Event Dispatcher: User Assigned to Project (Creative Lead or Designer)
 */
export async function notifyTelegramProjectAssigned({
  projectId,
  projectName,
  userId,
  userName,
  userRole = 'Creative Lead',
  assignedById = null,
  assignedByName = 'Admin',
}) {
  try {
    let targetUserId = userId
    let role = userRole || 'Creative Lead'

    // 1. Resolve user ID if only name was provided
    if (!targetUserId && userName) {
      const { data: userRow } = await supabase
        .from('users')
        .select('user_id, role')
        .eq('name', userName)
        .maybeSingle()
      if (userRow) {
        targetUserId = userRow.user_id
        if (userRow.role) role = userRow.role
      }
    }

    // 2. Resolve project name if missing
    let pName = projectName
    if (!pName && projectId) {
      const { data: proj } = await supabase
        .from('projects')
        .select('project_name')
        .eq('project_id', projectId)
        .maybeSingle()
      if (proj?.project_name) pName = proj.project_name
    }

    // 3. Resolve assigner name if assignedById provided
    let assigner = assignedByName || 'Admin'
    if (assignedById && (!assignedByName || assignedByName === 'Admin')) {
      const { data: u } = await supabase
        .from('users')
        .select('name')
        .eq('user_id', assignedById)
        .maybeSingle()
      if (u?.name) assigner = u.name
    }

    // 4. Ensure in-app notification exists for target user
    if (targetUserId) {
      try {
        const tenSecondsAgo = new Date(Date.now() - 10000).toISOString()
        const { data: existing } = await supabase
          .from('notifications')
          .select('notification_id')
          .eq('user_id', targetUserId)
          .eq('project_id', projectId)
          .eq('type', 'project_assigned')
          .gte('created_at', tenSecondsAgo)
          .limit(1)

        if (!existing || existing.length === 0) {
          await supabase.from('notifications').insert({
            user_id: targetUserId,
            project_id: projectId,
            title: 'Project Assigned',
            message: `You have been assigned as ${role} for project "${pName || 'Project'}" by ${assigner}.`,
            type: 'project_assigned',
          })
        }
      } catch (err) {
        console.warn('Error verifying in-app notification for project assignment:', err)
      }
    }

    const notification = {
      type: 'project_assigned',
      user_id: targetUserId,
      project_id: projectId,
      actor_name: assigner,
      actor_role: 'Admin',
      title: 'New Project Assigned',
      message: `You have been assigned as ${role} for project "${pName || 'Project'}" by ${assigner}.`,
    }

    return await dispatchTelegramNotification(notification)
  } catch (err) {
    console.error('notifyTelegramProjectAssigned error:', err)
  }
}

/**
 * Direct Event Dispatcher: Task Assigned to Designer
 */
export async function notifyTelegramTaskAssigned({
  taskId,
  taskName,
  projectId,
  projectName,
  designerId,
  designerName,
  assignedById = null,
  assignedByName = null,
}) {
  try {
    let targetUserId = designerId

    // 1. Resolve designer ID if only name was provided
    if (!targetUserId && designerName) {
      const { data: userRow } = await supabase
        .from('users')
        .select('user_id')
        .eq('name', designerName)
        .maybeSingle()
      if (userRow) targetUserId = userRow.user_id
    }

    // 2. Resolve task name & project ID if missing
    let tName = taskName
    let pId = projectId
    if (taskId && (!tName || !pId)) {
      const { data: tData } = await supabase
        .from('project_tasks')
        .select('task_name, project_id')
        .eq('task_id', taskId)
        .maybeSingle()
      if (tData) {
        if (!tName) tName = tData.task_name
        if (!pId) pId = tData.project_id
      }
    }

    // 3. Resolve project name if missing
    let pName = projectName
    if (pId && !pName) {
      const { data: pData } = await supabase
        .from('projects')
        .select('project_name')
        .eq('project_id', pId)
        .maybeSingle()
      if (pData) pName = pData.project_name
    }

    // 4. Resolve assigner name
    let assigner = assignedByName
    if (assignedById && !assigner) {
      const { data: u } = await supabase
        .from('users')
        .select('name, role')
        .eq('user_id', assignedById)
        .maybeSingle()
      if (u?.name) assigner = u.name
    }

    // 5. Ensure in-app notification exists for designer
    if (targetUserId) {
      try {
        const thirtySecondsAgo = new Date(Date.now() - 30000).toISOString()
        const { data: existing } = await supabase
          .from('notifications')
          .select('notification_id, type, message')
          .eq('user_id', targetUserId)
          .eq('project_id', pId)
          .gte('created_at', thirtySecondsAgo)
          .limit(5)

        const matchingNotif = (existing || []).find(
          (n) =>
            n.type === 'task_assigned' ||
            (n.type === 'project_assigned' && n.message && n.message.includes('assigned to task'))
        )

        if (!matchingNotif) {
          await supabase.from('notifications').insert({
            user_id: targetUserId,
            project_id: pId,
            title: 'Task Assigned',
            message: `You have been assigned to task "${tName || 'Task'}" in project "${pName || 'Project'}"${assigner ? ` by ${assigner}` : ''}.`,
            type: 'task_assigned',
          })
        } else if (matchingNotif.type === 'project_assigned') {
          // Normalize mislabeled trigger row so UI pill badge displays "Task Assigned" instead of "Project Assigned"
          await supabase
            .from('notifications')
            .update({ type: 'task_assigned', title: 'Task Assigned' })
            .eq('notification_id', matchingNotif.notification_id)
        }
      } catch (err) {
        console.warn('Error verifying in-app notification for task assignment:', err)
      }
    }

    const baseUrl = getAppBaseUrl()
    const notification = {
      type: 'task_assigned',
      user_id: targetUserId,
      project_id: pId,
      task_id: taskId,
      task_name: tName,
      actor_name: assigner || 'Creative Lead',
      actor_role: 'Creative Lead',
      title: 'New Task Assigned',
      message: `You have been assigned to task "${tName || 'Task'}" in project "${pName || 'Project'}"${assigner ? ` by ${assigner}` : ''}.`,
      action_link: pId ? `${baseUrl}/designer/projects?projectId=${pId}` : null,
      action_text: 'Open Task & Project Workspace',
    }

    return await dispatchTelegramNotification(notification)
  } catch (err) {
    console.error('notifyTelegramTaskAssigned error:', err)
  }
}

