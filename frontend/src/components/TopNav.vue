<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { supabase } from '../lib/supabase'
import { dispatchTelegramNotification } from '../services/telegramService'

const router = useRouter()
const auth = useAuthStore()
const profile = ref(null)
const unreadCount = ref(0)
const activeToasts = ref([])
const isDark = ref(false)

const userName = computed(() => {
	return (
		profile.value?.name ||
		auth.user?.user_metadata?.display_name ||
		auth.user?.email?.split('@')[0] ||
		'Guest'
	)
})

const userRole = computed(() => {
	return profile.value?.role || auth.user?.user_metadata?.role || auth.user?.role || 'User'
})

function getInitials(name) {
	if (!name) return 'G'
	return name
		.split(' ')
		.map(s => s[0] || '')
		.slice(0, 2)
		.join('')
		.toUpperCase()
}

const avatarUrl = computed(() => {
	return (
		profile.value?.avatar_url ||
		auth.user?.user_metadata?.avatar_url ||
		auth.user?.avatar_url ||
		auth.user?.user_metadata?.avatar ||
		null
	)
})

const initials = computed(() => {
	const n = userName.value || 'Guest'
	return getInitials(n)
})

async function loadProfile() {
	if (!auth.user?.id) {
		profile.value = null
		return
	}

	const { data, error } = await supabase
		.from('users')
		.select('name, role, avatar_url')
		.eq('user_id', auth.user.id)
		.maybeSingle()

	if (error) {
		console.warn('TopNav profile load notice:', error.message || error)
		profile.value = null
		return
	}

	profile.value = data || null
}

async function checkUnreadNotifications() {
	if (!auth.user?.id) return
	const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()
	const { count, error } = await supabase
		.from('notifications')
		.select('*', { count: 'exact', head: true })
		.eq('user_id', auth.user.id)
		.eq('is_read', false)
		.gte('created_at', twoWeeksAgo)
	if (!error) {
		unreadCount.value = count || 0
	}
}

function showToast(title, message) {
	const id = Date.now() + Math.random().toString(36).substr(2, 9)
	activeToasts.value.push({ id, title, message })
	setTimeout(() => {
		removeToast(id)
	}, 5000)
}

function removeToast(id) {
	activeToasts.value = activeToasts.value.filter(t => t.id !== id)
}

let notifSubscription = null

function setupNotificationsListener() {
	if (notifSubscription) {
		supabase.removeChannel(notifSubscription)
	}
	if (!auth.user?.id) {
		unreadCount.value = 0
		return
	}

	checkUnreadNotifications()

	notifSubscription = supabase
		.channel('global-notifications-channel')
		.on('postgres_changes',
			{ event: 'INSERT', schema: 'public', table: 'notifications' },
			(payload) => {
				if (payload.new?.user_id === auth.user?.id) {
					checkUnreadNotifications()
					showToast(payload.new.title, payload.new.message)
				}
				// Dispatch to Telegram Bot (targeted to recipient user_id)
				dispatchTelegramNotification(payload.new).catch(err => {
					console.warn('Telegram notification dispatch failed:', err)
				})
			}
		)
		.on('postgres_changes',
			{ event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${auth.user.id}` },
			() => {
				checkUnreadNotifications()
			}
		)
		.on('postgres_changes',
			{ event: 'DELETE', schema: 'public', table: 'notifications', filter: `user_id=eq.${auth.user.id}` },
			() => {
				checkUnreadNotifications()
			}
		)
		.subscribe()
}

function toggleTheme() {
	isDark.value = !isDark.value
	if (isDark.value) {
		document.documentElement.classList.add('dark')
		localStorage.setItem('theme', 'dark')
	} else {
		document.documentElement.classList.remove('dark')
		localStorage.setItem('theme', 'light')
	}
}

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
	loadProfile()
	setupNotificationsListener()
	initTheme()
})

watch(
	() => auth.user?.id,
	(newId, oldId) => {
		if (newId !== oldId) {
			loadProfile()
			setupNotificationsListener()
		}
	}
)

onBeforeUnmount(() => {
	if (notifSubscription) {
		supabase.removeChannel(notifSubscription)
	}
})
</script>

<template>
	<header class="topnav">
		<div class="topnav-spacer"></div>
		<div class="topnav-actions">
			<button class="icon-btn" aria-label="Notifications" @click="router.push({ name: 'notifications' })">
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
					<path d="M15 17H9m6-10a6 6 0 1 0-12 0v5l-1 2h16l-1-2V7" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
				<span v-if="unreadCount > 0" class="notif-badge">{{ unreadCount }}</span>
			</button>

			<button class="icon-btn" aria-label="Toggle theme" @click="toggleTheme">
				<svg v-if="isDark" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
					<circle cx="12" cy="12" r="5"/>
					<line x1="12" y1="1" x2="12" y2="3"/>
					<line x1="12" y1="21" x2="12" y2="23"/>
					<line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
					<line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
					<line x1="1" y1="12" x2="3" y2="12"/>
					<line x1="21" y1="12" x2="23" y2="12"/>
					<line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
					<line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
				</svg>
				<svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
					<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
			</button>

			<div class="user-pill" title="My Profile" @click="router.push({ name: 'profile' })">
				<div class="user-info">
					<div class="user-name">{{ userName }}</div>
					<div class="user-role">{{ userRole }}</div>
				</div>
				<div class="avatar-wrap">
					<img v-if="avatarUrl" class="avatar" :src="avatarUrl" alt="avatar" />
					<div v-else class="avatar-fallback">{{ initials }}</div>
				</div>
			</div>
		</div>
	</header>

	<!-- Global Toast Overlay -->
	<transition-group name="toast-fade" tag="div" class="toast-container">
		<div v-for="toast in activeToasts" :key="toast.id" class="toast-item">
			<div class="toast-icon">🔔</div>
			<div class="toast-content">
				<div class="toast-title">{{ toast.title }}</div>
				<div class="toast-message">{{ toast.message }}</div>
			</div>
			<button class="toast-close" @click="removeToast(toast.id)">✕</button>
		</div>
	</transition-group>
</template>

<style scoped>
.topnav {
	height: 56px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 18px;
	background: #fdfdfd;
	border-bottom: 1px solid #f0f1f3;
}
.topnav-spacer { flex: 1; }
.topnav-actions { display: flex; align-items: center; gap: 12px; }
.icon-btn {
	width: 36px;
	height: 36px;
	border-radius: 8px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	background: transparent;
	border: none;
	cursor: pointer;
	color: #374151;
	position: relative;
}
.icon-btn:hover { background: #f3f4f6; }
.notif-dot {
	width: 8px; height: 8px; border-radius: 50%; background: #ef4444;
	display: inline-block; margin-left: -18px; margin-top: -18px; position: relative; left: 10px; top: -10px; box-shadow: 0 0 0 2px rgba(255,255,255,0.6);
}
.notif-badge {
	position: absolute;
	top: 2px;
	right: 2px;
	background: #ef4444; /* red-500 */
	color: #ffffff;
	font-size: 9px;
	font-weight: 700;
	padding: 2px 5px;
	border-radius: 999px;
	line-height: 1;
	min-width: 14px;
	text-align: center;
	box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.6);
	display: inline-flex;
	align-items: center;
	justify-content: center;
}
.user-pill {
	display: inline-flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 999px; cursor: pointer;
	background: transparent; border: 1px solid transparent;
}
.user-info { text-align: right; line-height: 1; }
.user-name { font-size: 13px; font-weight: 700; color: #0f172a; }
.user-role { font-size: 11px; color: #6b7280; margin-top: 2px; }
.avatar { width: 36px; height: 36px; border-radius: 999px; object-fit: cover; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(2,6,23,0.06); }

/* Global Toast Styling */
.toast-container {
	position: fixed;
	top: 70px;
	right: 20px;
	z-index: 9999;
	display: flex;
	flex-direction: column;
	gap: 10px;
	pointer-events: none;
}

.toast-item {
	pointer-events: auto;
	width: 320px;
	background: #1e293b; /* Dark slate */
	color: #ffffff;
	border-radius: 12px;
	padding: 14px 16px;
	box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05);
	display: flex;
	align-items: flex-start;
	gap: 12px;
	border: 1px solid #334155;
}

.toast-icon {
	font-size: 18px;
	margin-top: 2px;
}

.toast-content {
	flex: 1;
}

.toast-title {
	font-size: 13px;
	font-weight: 700;
	margin-bottom: 2px;
}

.toast-message {
	font-size: 12px;
	color: #94a3b8; /* Muted slate */
	line-height: 1.4;
}

.toast-close {
	background: transparent;
	border: none;
	color: #94a3b8;
	font-size: 14px;
	cursor: pointer;
	padding: 0 4px;
	margin-left: auto;
}

.toast-close:hover {
	color: #f1f5f9;
}

/* Toast fade transitions */
.toast-fade-enter-active,
.toast-fade-leave-active {
	transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.toast-fade-enter-from {
	opacity: 0;
	transform: translateX(40px) scale(0.95);
}

.toast-fade-leave-to {
	opacity: 0;
	transform: translateX(40px) scale(0.95);
}

@media (max-width: 640px) {
	.user-info { display: none; }
	.topnav { padding: 0 12px; }
}
</style>
