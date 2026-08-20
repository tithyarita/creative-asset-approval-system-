<script setup>
defineProps({
  variant: {
    type: String,
    default: 'primary', // primary, secondary, danger, success
  },
  type: {
    type: String,
    default: 'button', // button, submit, reset
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  size: {
    type: String,
    default: 'md', // sm, md, lg
  }
})
</script>

<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    class="base-btn"
    :class="[variant, size, { 'is-loading': loading }]"
  >
    <span v-if="loading" class="spinner"></span>
    <span class="btn-content" :class="{ 'opacity-hidden': loading }">
      <slot></slot>
    </span>
  </button>
</template>

<style scoped>
.base-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  font-family: inherit;
  font-weight: 600;
  border-radius: var(--border-radius-md);
  border: 1px solid transparent;
  cursor: pointer;
  transition: all var(--transition-fast);
  white-space: nowrap;
}

.base-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Variants */
.primary {
  background-color: var(--primary-color);
  color: #ffffff;
}
.primary:hover:not(:disabled) {
  background-color: var(--primary-hover);
}

.secondary {
  background-color: var(--secondary-color);
  color: var(--text-primary);
  border-color: var(--border-color);
}
.secondary:hover:not(:disabled) {
  background-color: var(--secondary-hover);
}

.danger {
  background-color: var(--danger-color);
  color: #ffffff;
}
.danger:hover:not(:disabled) {
  opacity: 0.9;
}

.success {
  background-color: var(--success-color);
  color: #ffffff;
}
.success:hover:not(:disabled) {
  opacity: 0.9;
}

/* Sizes */
.sm {
  padding: 6px 12px;
  font-size: 13px;
  height: 32px;
}
.md {
  padding: 10px 18px;
  font-size: 14px;
  height: 40px;
}
.lg {
  padding: 12px 24px;
  font-size: 16px;
  height: 48px;
}

/* Loading state */
.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-radius: 50%;
  border-top-color: #ffffff;
  animation: spin 0.6s linear infinite;
  position: absolute;
}
.secondary .spinner {
  border-top-color: var(--text-primary);
  border-color: rgba(0, 0, 0, 0.1);
}

.opacity-hidden {
  opacity: 0;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
