<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { supabase } from '../lib/supabase'

const vFocus = {
  mounted: (el) => el.focus()
}

const props = defineProps({
  asset: {
    type: Object,
    required: true
  },
  comments: {
    type: Array,
    default: () => []
  },
  readOnly: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['comment-added', 'comment-selected'])

const imageRef = ref(null)
const containerRef = ref(null)
const activePin = ref(null) // { x, y } in percentage
const activeCommentText = ref('')
const submitting = ref(false)
const activeTooltipId = ref(null)

// Parse coordinates from database annotation jsonb column
const annotatedComments = computed(() => {
  return props.comments
    .map((c, index) => {
      let annotation = null
      if (c.annotation) {
        try {
          annotation = typeof c.annotation === 'string' 
            ? JSON.parse(c.annotation) 
            : c.annotation
        } catch (e) {
          console.error('Failed to parse annotation JSON', e)
        }
      }
      return {
        ...c,
        annotation,
        indexNumber: index + 1
      }
    })
    .filter(c => c.annotation && typeof c.annotation.x === 'number' && typeof c.annotation.y === 'number')
})

function getPublicUrl(storagePath) {
  if (!storagePath) return ''
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) return storagePath
  const { data } = supabase.storage.from('assets').getPublicUrl(storagePath)
  return data?.publicUrl || storagePath
}

// Convert absolute click pixel values to percentage coordinates relative to the image
function handleImageClick(event) {
  if (props.readOnly) return

  // Do not place new pins if clicking on an existing pin or tooltip
  if (event.target.closest('.annotator-pin') || event.target.closest('.annotator-tooltip') || event.target.closest('.annotation-form-card')) {
    return
  }

  const rect = imageRef.value.getBoundingClientRect()
  const x = ((event.clientX - rect.left) / rect.width) * 100
  const y = ((event.clientY - rect.top) / rect.height) * 100

  activePin.value = { 
    x: Math.min(Math.max(x, 0), 100), 
    y: Math.min(Math.max(y, 0), 100) 
  }
  activeCommentText.value = ''
  activeTooltipId.value = null
}

function cancelActivePin() {
  activePin.value = null
  activeCommentText.value = ''
}

async function submitActiveComment() {
  if (!activeCommentText.value.trim() || !activePin.value) return
  submitting.value = true
  try {
    emit('comment-added', {
      commentText: activeCommentText.value.trim(),
      annotation: activePin.value
    })
    activePin.value = null
    activeCommentText.value = ''
  } catch (err) {
    console.error('submitActiveComment error', err)
  } finally {
    submitting.value = false
  }
}

function selectPin(comment) {
  activeTooltipId.value = activeTooltipId.value === comment.comment_id ? null : comment.comment_id
  emit('comment-selected', comment.comment_id)
}

function getTooltipStyle(x, y, isForm = false) {
  const width = isForm ? 220 : 190
  let horizontal = ''
  let vertical = ''
  
  // Decide horizontal position based on click proximity to container edges
  if (x < 25) {
    horizontal = 'left: calc(100% + 8px);'
  } else if (x > 75) {
    horizontal = 'right: calc(100% + 8px);'
  } else {
    // Center: offset horizontally by half of the width to balance left/right sides
    horizontal = `left: 50%; margin-left: -${width / 2}px;`
  }

  // Decide vertical position based on click proximity to container edges
  if (y < 25) {
    vertical = 'top: calc(100% + 8px);'
  } else if (y > 75) {
    vertical = 'bottom: calc(100% + 8px);'
  } else {
    // Middle: center vertically
    vertical = 'top: 50%; transform: translateY(-50%);'
  }

  // If centered on both axes, place above the pin so it doesn't cover it
  if (x >= 25 && x <= 75 && y >= 25 && y <= 75) {
    horizontal = `left: 50%; margin-left: -${width / 2}px;`
    vertical = 'bottom: calc(100% + 8px); transform: none;'
  }

  return `width: ${width}px; ${horizontal} ${vertical}`
}

function formatDateTime(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// Close form and tooltips on escape key press
function handleKeyDown(e) {
  if (e.key === 'Escape') {
    cancelActivePin()
    activeTooltipId.value = null
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeyDown)
})
</script>

<template>
  <div class="asset-annotator-container" ref="containerRef">
    <div class="image-wrapper" @click="handleImageClick">
      <img 
        ref="imageRef" 
        :src="getPublicUrl(asset.file_path)" 
        alt="Asset Review Preview" 
        class="annotator-image"
        draggable="false"
      />

      <!-- Existing Comments Pins -->
      <div 
        v-for="c in annotatedComments" 
        :key="c.comment_id" 
        class="annotator-pin"
        :class="{ active: activeTooltipId === c.comment_id }"
        :style="{ left: c.annotation.x + '%', top: c.annotation.y + '%' }"
        @click.stop="selectPin(c)"
      >
        <span class="pin-number">{{ c.indexNumber }}</span>

        <!-- Hover Tooltip -->
        <div 
          v-if="activeTooltipId === c.comment_id" 
          class="annotator-tooltip"
          :style="getTooltipStyle(c.annotation.x, c.annotation.y, false)"
          @click.stop
        >
          <div class="tooltip-header">
            <span class="tooltip-author">{{ c.author || 'Someone' }}</span>
            <span class="tooltip-date">{{ formatDateTime(c.created_at) }}</span>
          </div>
          <div class="tooltip-body">
            {{ c.comment }}
          </div>
        </div>
      </div>

      <!-- New Active Pin Placement -->
      <div 
        v-if="activePin" 
        class="annotator-pin draft"
        :style="{ left: activePin.x + '%', top: activePin.y + '%' }"
      >
        <span class="pin-number">+</span>

        <!-- Inline Comment Card -->
        <div 
          class="annotation-form-card"
          :style="getTooltipStyle(activePin.x, activePin.y, true)"
          @click.stop
        >
          <h4>Add Pin Comment</h4>
          <textarea 
            v-model="activeCommentText" 
            rows="3" 
            placeholder="Type comment or feedback..." 
            class="form-textarea"
            v-focus
          ></textarea>
          <div class="form-actions">
            <button class="btn-cancel" @click="cancelActivePin" :disabled="submitting">Cancel</button>
            <button 
              class="btn-save" 
              @click="submitActiveComment" 
              :disabled="submitting || !activeCommentText.trim()"
            >
              {{ submitting ? 'Saving...' : 'Add Pin' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.asset-annotator-container {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  background-color: #f8fafc;
  border-radius: 12px;
  overflow: hidden;
  padding: 16px;
  border: 1px solid #e2e8f0;
}

.image-wrapper {
  position: relative;
  display: inline-block;
  max-width: 100%;
  max-height: 70vh;
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
  border-radius: 8px;
  overflow: hidden;
  cursor: crosshair;
}

.annotator-image {
  display: block;
  max-width: 100%;
  max-height: 70vh;
  object-fit: contain;
  user-select: none;
}

/* Pins styling */
.annotator-pin {
  position: absolute;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #0152cc;
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transform: translate(-50%, -50%);
  box-shadow: 0 0 0 2px white, 0 4px 10px rgba(0, 0, 0, 0.25);
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  z-index: 10;
}

.annotator-pin:hover, .annotator-pin.active {
  background: #2563eb;
  transform: translate(-50%, -50%) scale(1.15);
  box-shadow: 0 0 0 3px white, 0 6px 14px rgba(0, 0, 0, 0.3);
  z-index: 20;
}

.annotator-pin.draft {
  background: #10b981;
  z-index: 30;
}

.pin-number {
  pointer-events: none;
}

/* Tooltip & Popover */
.annotator-tooltip, .annotation-form-card {
  position: absolute;
  background: white;
  border-radius: 8px;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1), 0 0 0 1px rgba(0, 0, 0, 0.05);
  padding: 12px;
  cursor: default;
  z-index: 100;
  transition: opacity 0.15s;
}

.tooltip-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
  border-bottom: 1px solid #f1f5f9;
  padding-bottom: 4px;
}

.tooltip-author {
  font-size: 12px;
  font-weight: 700;
  color: #1e293b;
}

.tooltip-date {
  font-size: 10px;
  color: #64748b;
}

.tooltip-body {
  font-size: 12px;
  color: #475569;
  line-height: 1.5;
  white-space: pre-wrap;
}

/* Form card style */
.annotation-form-card {
  /* width is defined dynamically */
}

.annotation-form-card h4 {
  font-size: 13px;
  font-weight: 700;
  color: #1e293b;
  margin: 0 0 8px;
}

.form-textarea {
  width: 100%;
  padding: 8px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 12px;
  color: #1e293b;
  outline: none;
  resize: none;
  font-family: inherit;
  margin-bottom: 8px;
}

.form-textarea:focus {
  border-color: #0152cc;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.btn-cancel, .btn-save {
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}

.btn-cancel {
  background: white;
  border: 1px solid #cbd5e1;
  color: #64748b;
}

.btn-cancel:hover {
  background: #f8fafc;
}

.btn-save {
  background: #10b981;
  border: none;
  color: white;
}

.btn-save:hover:not(:disabled) {
  background: #059669;
}

.btn-save:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
