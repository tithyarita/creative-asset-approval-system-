<script setup>
import { computed } from 'vue'

const props = defineProps({
  modelValue: {
    type: [String, Number],
    default: '',
  },
  label: {
    type: String,
    default: '',
  },
  type: {
    type: String,
    default: 'text', // text, textarea, select, date
  },
  placeholder: {
    type: String,
    default: '',
  },
  required: {
    type: Boolean,
    default: false,
  },
  error: {
    type: String,
    default: '',
  },
  options: {
    type: Array,
    default: () => [], // For select input: [{ value: '...', label: '...' }] or strings
  },
  rows: {
    type: [String, Number],
    default: 3,
  },
  id: {
    type: String,
    default: '',
  },
  name: {
    type: String,
    default: '',
  }
})

const computedId = computed(() => {
  if (props.id) return props.id
  if (props.name) return props.name
  if (props.label) return 'input-' + props.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return undefined
})

const computedName = computed(() => {
  if (props.name) return props.name
  if (props.id) return props.id
  if (props.label) return props.label.toLowerCase().replace(/[^a-z0-9]+/g, '_')
  return undefined
})

const emit = defineEmits(['update:modelValue', 'change'])

function onInput(event) {
  emit('update:modelValue', event.target.value)
}

function onChange(event) {
  emit('change', event.target.value)
}
</script>

<template>
  <div class="input-wrapper" :class="{ 'has-error': error }">
    <label v-if="label" :for="computedId" class="input-label">
      {{ label }} <span v-if="required" class="required-star">*</span>
    </label>

    <template v-if="type === 'textarea'">
      <textarea
        :id="computedId"
        :name="computedName"
        :value="modelValue"
        @input="onInput"
        :placeholder="placeholder"
        :required="required"
        :rows="rows"
        class="base-field textarea-field"
      ></textarea>
    </template>

    <template v-else-if="type === 'select'">
      <select
        :id="computedId"
        :name="computedName"
        :value="modelValue"
        @change="onChange"
        @input="onInput"
        :required="required"
        class="base-field select-field"
      >
        <option v-if="placeholder" value="" disabled selected>{{ placeholder }}</option>
        <option
          v-for="opt in options"
          :key="typeof opt === 'object' ? opt.value : opt"
          :value="typeof opt === 'object' ? opt.value : opt"
        >
          {{ typeof opt === 'object' ? opt.label : opt }}
        </option>
      </select>
    </template>

    <template v-else>
      <input
        :id="computedId"
        :name="computedName"
        :type="type"
        :value="modelValue"
        @input="onInput"
        :placeholder="placeholder"
        :required="required"
        class="base-field input-field"
      />
    </template>

    <span v-if="error" class="error-text">{{ error }}</span>
  </div>
</template>

<style scoped>
.input-wrapper {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-xs);
  margin-bottom: var(--spacing-md);
  width: 100%;
}

.input-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
}

.required-star {
  color: var(--danger-color);
}

.base-field {
  width: 100%;
  padding: 10px 14px;
  font-size: 14px;
  font-family: inherit;
  background-color: var(--background-color);
  border: 1px solid var(--border-color);
  border-radius: var(--border-radius-md);
  color: var(--text-primary);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.base-field:focus {
  border-color: var(--primary-color);
  outline: none;
  box-shadow: 0 0 0 2px rgba(1, 82, 204, 0.15);
}

.textarea-field {
  resize: vertical;
}

.error-text {
  font-size: 12px;
  color: var(--danger-color);
  margin-top: 2px;
}

.has-error .base-field {
  border-color: var(--danger-color);
}
.has-error .base-field:focus {
  box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.15);
}
</style>
