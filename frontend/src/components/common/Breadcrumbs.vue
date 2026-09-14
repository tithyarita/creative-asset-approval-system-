<script setup>
const props = defineProps({
  items: {
    type: Array,
    required: true,
    // Each item: { label: string, to?: string | object }
    default: () => []
  },
  showHome: {
    type: Boolean,
    default: false
  }
})
</script>

<template>
  <nav class="breadcrumbs-nav" aria-label="Breadcrumb">
    <ol class="breadcrumbs-list">
      <li v-if="showHome" class="breadcrumb-item">
        <router-link to="/" class="breadcrumb-link home-link" title="Home">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
        </router-link>
        <span class="breadcrumb-separator" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </span>
      </li>

      <li
        v-for="(item, index) in items"
        :key="index"
        class="breadcrumb-item"
        :class="{ 'is-active': index === items.length - 1 }"
      >
        <!-- Intermediate clickable link -->
        <router-link
          v-if="item.to && index < items.length - 1"
          :to="item.to"
          class="breadcrumb-link"
          :title="item.label"
        >
          {{ item.label }}
        </router-link>

        <!-- Current active item (last crumb) -->
        <span
          v-else
          class="breadcrumb-current"
          :title="item.label"
          aria-current="page"
        >
          {{ item.label }}
        </span>

        <!-- Separator between crumbs -->
        <span
          v-if="index < items.length - 1"
          class="breadcrumb-separator"
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </span>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.breadcrumbs-nav {
  display: flex;
  align-items: center;
  margin-bottom: 12px;
  font-family: 'Quicksand', system-ui, -apple-system, sans-serif;
}

.breadcrumbs-list {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  list-style: none;
  padding: 0;
  margin: 0;
  font-size: 13px;
}

.breadcrumb-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.breadcrumb-link {
  color: #64748b;
  text-decoration: none;
  font-weight: 600;
  max-width: 220px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 2px 4px;
  border-radius: 4px;
  transition: color 0.15s ease, background-color 0.15s ease;
}

.breadcrumb-link:hover {
  color: #0152cc;
  background-color: #f1f5f9;
}

.home-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
}

.breadcrumb-current {
  color: #0f172a;
  font-weight: 700;
  max-width: 260px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 2px 4px;
}

.breadcrumb-separator {
  display: inline-flex;
  align-items: center;
  color: #94a3b8;
  user-select: none;
  flex-shrink: 0;
}
</style>
