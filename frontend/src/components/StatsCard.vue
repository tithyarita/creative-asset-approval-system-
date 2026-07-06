<script setup>
defineProps({
  title: { type: String, required: true },
  value: { type: [String, Number], required: true },
  trend: { type: String, default: null },
  trendUp: { type: Boolean, default: true },
  icon: { type: String, default: '' },
  color: { type: String, default: '#6366f1' },
})
</script>

<template>
  <div class="stats-card">
    <div class="card-top">
      <div class="card-icon" :style="{ background: `${color}15`, color: color }">
        <svg viewBox="0 0 24 24" width="20" height="20" v-html="icon"></svg>
      </div>
      <span v-if="trend" class="card-trend" :class="{ down: !trendUp }">
        <svg viewBox="0 0 16 16" width="12" height="12">
          <path v-if="trendUp" d="M8 3L3 8.5H13L8 3Z" fill="currentColor"/>
          <path v-else d="M8 13L13 7.5H3L8 13Z" fill="currentColor"/>
        </svg>
        {{ trend }}
      </span>
    </div>
    <div class="card-value">{{ value }}</div>
    <div class="card-title">{{ title }}</div>
  </div>
</template>

<style scoped>
.stats-card {
  background: white;
  border: 1px solid #f0f0f0;
  border-radius: 14px;
  padding: 20px;
  transition: all 0.2s;
}

.stats-card:hover {
  box-shadow: 0 8px 25px rgba(0,0,0,0.06);
  transform: translateY(-1px);
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.card-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.card-trend {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  color: #10b981;
  padding: 4px 8px;
  background: #ecfdf5;
  border-radius: 6px;
}

.card-trend.down {
  color: #ef4444;
  background: #fef2f2;
}

.card-value {
  font-size: 28px;
  font-weight: 700;
  color: #1f2937;
  margin-bottom: 4px;
}

.card-title {
  font-size: 13px;
  color: #9ca3af;
  font-weight: 500;
}
</style>