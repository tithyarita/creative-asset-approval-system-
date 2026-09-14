<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { supabase } from '../lib/supabase'

const props = defineProps({
  asset: {
    type: Object,
    required: true
  },
  versions: {
    type: Array,
    required: true
  }
})

const emit = defineEmits(['close'])

const compareMode = ref('slider') // 'split' or 'slider'
const leftVersionId = ref(null)
const rightVersionId = ref(null)

const isDragging = ref(false)
const sliderPos = ref(50) // percentage 0 to 100
const containerRef = ref(null)

// Sort versions by version number ascending (V1, V2, V3...)
const sortedVersions = computed(() => {
  return [...props.versions].sort((a, b) => a.version_number - b.version_number)
})

// Initialize left and right versions
onMounted(() => {
  if (sortedVersions.value.length > 0) {
    leftVersionId.value = sortedVersions.value[0].version_id
    // If more than 1 version, pre-select the latest version on the right. Otherwise select the same one.
    if (sortedVersions.value.length > 1) {
      rightVersionId.value = sortedVersions.value[sortedVersions.value.length - 1].version_id
    } else {
      rightVersionId.value = sortedVersions.value[0].version_id
    }
  }
})

// Resolve selected version objects
const leftVersion = computed(() => {
  return props.versions.find(v => v.version_id === leftVersionId.value) || props.asset
})

const rightVersion = computed(() => {
  return props.versions.find(v => v.version_id === rightVersionId.value) || props.asset
})

function getPublicUrl(storagePath) {
  if (!storagePath) return ''
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) return storagePath
  const { data } = supabase.storage.from('assets').getPublicUrl(storagePath)
  return data?.publicUrl || storagePath
}

// Drag logic for Swipe Slider
function startDrag(e) {
  isDragging.value = true
  updateSliderPosition(e)
}

function stopDrag() {
  isDragging.value = false
}

function handleDrag(e) {
  if (!isDragging.value) return
  updateSliderPosition(e)
}

function updateSliderPosition(e) {
  if (!containerRef.value) return
  const rect = containerRef.value.getBoundingClientRect()
  const clientX = e.touches ? e.touches[0].clientX : e.clientX
  const x = ((clientX - rect.left) / rect.width) * 100
  sliderPos.value = Math.min(Math.max(x, 0), 100)
}

function swapVersions() {
  const temp = leftVersionId.value
  leftVersionId.value = rightVersionId.value
  rightVersionId.value = temp
}

function handleKeyDown(e) {
  if (e.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('mouseup', stopDrag)
  window.addEventListener('touchend', stopDrag)
  window.addEventListener('keydown', handleKeyDown)
})

onBeforeUnmount(() => {
  window.removeEventListener('mouseup', stopDrag)
  window.removeEventListener('touchend', stopDrag)
  window.removeEventListener('keydown', handleKeyDown)
})
</script>

<template>
  <div class="version-comparer-overlay" @click.self="emit('close')">
    <div class="version-comparer-modal">
      
      <!-- Header -->
      <div class="comparer-header">
        <div class="header-title-section">
          <h3>Compare Versions</h3>
          <span class="asset-name">{{ asset.asset_name }}</span>
        </div>

        <!-- Mode Toggle & Dropdowns -->
        <div class="comparer-controls">
          <div class="version-selector">
            <label>A:</label>
            <select v-model="leftVersionId">
              <option v-for="v in sortedVersions" :key="v.version_id" :value="v.version_id">
                V{{ v.version_number }} ({{ v.author }})
              </option>
            </select>
          </div>

          <!-- Swap Versions Button -->
          <button 
            type="button" 
            class="btn-swap" 
            @click="swapVersions" 
            title="Swap Version A and Version B"
          >
            ⇄ Swap
          </button>

          <!-- Toggle buttons -->
          <div class="mode-toggle">
            <button 
              :class="{ active: compareMode === 'slider' }" 
              @click="compareMode = 'slider'"
              title="Swipe Slider Overlay"
            >
              ↔ Swipe Slider
            </button>
            <button 
              :class="{ active: compareMode === 'split' }" 
              @click="compareMode = 'split'"
              title="Side-by-side split"
            >
              ◫ Side-by-Side
            </button>
          </div>

          <div class="version-selector">
            <label>B:</label>
            <select v-model="rightVersionId">
              <option v-for="v in sortedVersions" :key="v.version_id" :value="v.version_id">
                V{{ v.version_number }} ({{ v.author }})
              </option>
            </select>
          </div>
        </div>

        <!-- Close button with Escape hint -->
        <div class="close-btn-wrap">
          <span class="esc-badge">ESC</span>
          <button class="btn-close" @click="emit('close')" title="Close Comparison (Esc)">✕</button>
        </div>
      </div>

      <!-- Comparer Workspace -->
      <div class="comparer-body">
        
        <!-- SIDE-BY-SIDE SPLIT VIEW -->
        <div v-if="compareMode === 'split'" class="split-workspace">
          <div class="split-panel">
            <div class="panel-label">Version A (V{{ leftVersion.version_number || 1 }})</div>
            <div class="panel-img-container">
              <img :src="getPublicUrl(leftVersion.file_path)" alt="Version A" class="compare-img" />
            </div>
          </div>
          <div class="split-panel">
            <div class="panel-label">Version B (V{{ rightVersion.version_number || 1 }})</div>
            <div class="panel-img-container">
              <img :src="getPublicUrl(rightVersion.file_path)" alt="Version B" class="compare-img" />
            </div>
          </div>
        </div>

        <!-- SWIPE SLIDER OVERLAY VIEW -->
        <div 
          v-else 
          class="slider-workspace" 
          ref="containerRef"
          @mousedown="startDrag"
          @touchstart="startDrag"
          @mousemove="handleDrag"
          @touchmove="handleDrag"
        >
          <!-- Left Image (Version A) - Rendered in Background -->
          <img 
            :src="getPublicUrl(leftVersion.file_path)" 
            alt="Version A" 
            class="slider-img bg-img"
            draggable="false"
          />

          <!-- Right Image (Version B) - Absolute positioned on top with dynamic clip-path -->
          <img 
            :src="getPublicUrl(rightVersion.file_path)" 
            alt="Version B" 
            class="slider-img fg-img"
            :style="{ clipPath: `inset(0 0 0 ${sliderPos}%)` }"
            draggable="false"
          />

          <!-- Draggable Separator Handle -->
          <div class="slider-handle" :style="{ left: sliderPos + '%' }">
            <div class="handle-line"></div>
            <div class="handle-button">
              <span>↔</span>
            </div>
          </div>

          <!-- Labels overlay -->
          <div class="labels-overlay">
            <span class="lbl-left">Version A (V{{ leftVersion.version_number || 1 }})</span>
            <span class="lbl-right">Version B (V{{ rightVersion.version_number || 1 }})</span>
          </div>
        </div>

      </div>
    </div>
  </div>
</template>

<style scoped>
.version-comparer-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background-color: rgba(15, 23, 42, 0.8);
  backdrop-filter: blur(8px);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 9999;
  padding: 24px;
}

.version-comparer-modal {
  width: 90vw;
  height: 85vh;
  background: white;
  border-radius: 16px;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* Header styling */
.comparer-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  border-bottom: 1px solid #e2e8f0;
  background: #f8fafc;
}

.header-title-section h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: #0f172a;
}

.asset-name {
  font-size: 12px;
  color: #64748b;
  font-weight: 500;
}

.comparer-controls {
  display: flex;
  align-items: center;
  gap: 16px;
}

.version-selector {
  display: flex;
  align-items: center;
  gap: 6px;
}

.version-selector label {
  font-size: 11px;
  font-weight: 800;
  color: #64748b;
}

.version-selector select {
  padding: 6px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 12px;
  color: #0f172a;
  outline: none;
  background: white;
}

.mode-toggle {
  display: flex;
  background: #e2e8f0;
  border-radius: 8px;
  padding: 3px;
}

.mode-toggle button {
  padding: 6px 12px;
  border: none;
  background: none;
  font-size: 12px;
  font-weight: 700;
  color: #475569;
  cursor: pointer;
  border-radius: 6px;
  transition: all 0.15s ease;
}

.mode-toggle button.active {
  background: white;
  color: #0152cc;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.btn-swap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: #475569;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-swap:hover {
  background: #f1f5f9;
  color: #0152cc;
  border-color: #93c5fd;
}

.close-btn-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.esc-badge {
  font-size: 10px;
  font-weight: 800;
  color: #94a3b8;
  background: #e2e8f0;
  padding: 2px 6px;
  border-radius: 4px;
  letter-spacing: 0.5px;
}

.btn-close {
  background: none;
  border: none;
  font-size: 18px;
  color: #64748b;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  transition: color 0.15s ease, background-color 0.15s ease;
}

.btn-close:hover {
  color: #0f172a;
  background-color: #e2e8f0;
}

/* Body and Workspace */
.comparer-body {
  flex: 1;
  background-color: #0f172a;
  overflow: hidden;
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 24px;
}

/* Side by side split styling */
.split-workspace {
  display: flex;
  width: 100%;
  height: 100%;
  gap: 16px;
}

.split-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: rgba(255, 255, 255, 0.03);
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.05);
}

.panel-label {
  background: rgba(0, 0, 0, 0.4);
  color: #94a3b8;
  font-size: 11px;
  font-weight: 700;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.panel-img-container {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 16px;
  overflow: hidden;
}

.compare-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 4px;
}

/* Swipe Slider View Styling */
.slider-workspace {
  position: relative;
  width: 100%;
  height: 100%;
  max-width: 80vw;
  max-height: 70vh;
  overflow: hidden;
  border-radius: 8px;
  cursor: ew-resize;
  display: flex;
  justify-content: center;
  align-items: center;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.3);
}

.slider-img {
  position: absolute;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  user-select: none;
}

.fg-img {
  z-index: 2;
}

.bg-img {
  z-index: 1;
}

/* Draggable Handle styling */
.slider-handle {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  z-index: 10;
  pointer-events: none;
  transform: translateX(-50%);
}

.handle-line {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 2px;
  background-color: white;
  box-shadow: 0 0 10px rgba(0,0,0,0.5);
}

.handle-button {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: white;
  border: 2px solid #0152cc;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #0152cc;
  font-weight: 900;
  font-size: 13px;
}

/* Labels Overlay */
.labels-overlay {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  justify-content: space-between;
  pointer-events: none;
  z-index: 20;
}

.labels-overlay span {
  background: rgba(15, 23, 42, 0.85);
  color: white;
  font-size: 10px;
  font-weight: 700;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 2px 4px rgba(0,0,0,0.2);
}
</style>
