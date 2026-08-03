<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { supabase } from '../lib/supabase'

const router = useRouter()
const auth = useAuthStore()
const profile = ref(null)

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
		.single()

	if (error) {
		console.warn('TopNav profile load failed:', error.message || error)
		profile.value = null
		return
	}

	profile.value = data || null
}

onMounted(loadProfile)
watch(
	() => auth.user?.id,
	(newId, oldId) => {
		if (newId !== oldId) loadProfile()
	}
)
</script>

<template>
	<header class="topnav">
		<div class="topnav-spacer"></div>
		<div class="topnav-actions">
			<button class="icon-btn" aria-label="Notifications" @click="router.push({ name: 'notifications' })">
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
					<path d="M15 17H9m6-10a6 6 0 1 0-12 0v5l-1 2h16l-1-2V7" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
				<span class="notif-dot"></span>
			</button>

			<button class="icon-btn" aria-label="Toggle theme">
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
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
}
.icon-btn:hover { background: #f3f4f6; }
.notif-dot {
	width: 8px; height: 8px; border-radius: 50%; background: #ef4444;
	display: inline-block; margin-left: -18px; margin-top: -18px; position: relative; left: 10px; top: -10px; box-shadow: 0 0 0 2px rgba(255,255,255,0.6);
}
.user-pill {
	display: inline-flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 999px; cursor: pointer;
	background: transparent; border: 1px solid transparent;
}
.user-info { text-align: right; line-height: 1; }
.user-name { font-size: 13px; font-weight: 700; color: #0f172a; }
.user-role { font-size: 11px; color: #6b7280; margin-top: 2px; }
.avatar { width: 36px; height: 36px; border-radius: 999px; object-fit: cover; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(2,6,23,0.06); }

@media (max-width: 640px) {
	.user-info { display: none; }
	.topnav { padding: 0 12px; }
}
</style>
