<template>
  <div
    :class="$style.mask"
    role="presentation"
    tabindex="-1"
    @click.self="$emit('close')"
    @keydown.esc="$emit('close')"
  >
    <section
      :class="$style.panel"
      role="dialog"
      aria-modal="true"
      :aria-label="`${songName} 的 AI 听歌心得`"
    >
      <header :class="$style.header">
        <div>
          <p :class="$style.eyebrow">AI 听歌心得</p>
          <h2 :class="$style.title">{{ songName }}</h2>
          <p :class="$style.singer">{{ singer }}</p>
        </div>
        <button
          type="button"
          :class="$style.close"
          aria-label="关闭听歌心得弹窗"
          @click="$emit('close')"
        >
          ×
        </button>
      </header>

      <div :class="$style.body" aria-live="polite" :aria-busy="loading">
        <template v-if="loading">
          <span :class="$style.dots" aria-hidden="true"><i /><i /><i /></span>
          <span>正在生成听歌心得…</span>
        </template>
        <p v-else-if="errorMessage" :class="$style.error" role="alert">{{ errorMessage }}</p>
        <p v-else :class="$style.content">{{ content }}</p>
      </div>

      <footer :class="$style.footer">
        <span :class="$style.hint">
          {{ cached && content ? '已读取 7 天内缓存' : '内容由 AI 生成，仅供参考' }}
        </span>
        <div :class="$style.actions">
          <button type="button" :class="$style.secondary" @click="$emit('close')">关闭</button>
          <button
            type="button"
            :class="$style.primary"
            :disabled="loading"
            @click="generate(true)"
          >
            {{ loading ? '生成中…' : content ? '重新生成' : '重试' }}
          </button>
        </div>
      </footer>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { aiRecommend } from '@renderer/utils/aiClient'
import { getAiErrorMessage } from '@common/ai/errorCodes'

const props = defineProps<{
  songName: string
  singer: string
}>()

defineEmits<(event: 'close') => void>()

const loading = ref(false)
const content = ref('')
const errorMessage = ref('')
const cached = ref(false)

async function generate(forceRefresh = false) {
  if (loading.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await aiRecommend.aiSongDesc(props.songName, props.singer, { forceRefresh })
    if (result.success) {
      content.value = result.content
      cached.value = Boolean(result.cached)
    } else {
      content.value = ''
      cached.value = false
      errorMessage.value = result.msg || getAiErrorMessage(result.code)
    }
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void generate(false)
})

watch(() => [props.songName, props.singer], () => {
  content.value = ''
  errorMessage.value = ''
  cached.value = false
  void generate(false)
})
</script>

<style lang="less" module>
.mask {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 24px;
  background: rgba(0, 0, 0, 0.38);
  user-select: text;
  animation: maskIn 0.16s ease-out;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: min(520px, 100%);
  max-height: 100%;
  box-sizing: border-box;
  padding: 22px 24px 18px;
  overflow: auto;
  color: var(--color-font);
  background: var(--color-main-background);
  border: 1px solid rgba(128, 128, 128, 0.16);
  border-radius: 12px;
  box-shadow: 0 16px 44px rgba(0, 0, 0, 0.28);
  animation: panelIn 0.2s ease-out;
}

.header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.eyebrow {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--color-primary-dark-500);
}

.title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.45;
  word-break: break-word;
}

.singer {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--color-font);
  opacity: 0.76;
}

.close {
  flex: none;
  width: 30px;
  height: 30px;
  padding: 0;
  font-size: 22px;
  line-height: 26px;
  color: var(--color-font);
  opacity: 0.76;
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: 6px;
  transition: background-color 0.16s ease, color 0.16s ease;
  &:hover {
    color: var(--color-font);
    background: var(--color-button-background-hover);
  }
}

.body {
  min-height: 112px;
  box-sizing: border-box;
  padding: 16px 18px;
  font-size: 14px;
  line-height: 1.9;
  color: var(--color-font);
  background: var(--color-content-background);
  border: 1px solid rgba(128, 128, 128, 0.14);
  border-radius: 9px;
}

.body > template {
  display: contents;
}

.body > :not(p) {
  vertical-align: middle;
}

.body:has(.dots) {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--color-font);
  opacity: 0.8;
}

.content {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.error {
  margin: 0;
  color: var(--color-font);
}

.dots {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  i {
    display: block;
    width: 6px;
    height: 6px;
    background: var(--color-primary);
    border-radius: 50%;
    animation: blink 1.1s infinite ease-in-out;
    &:nth-child(2) { animation-delay: 0.16s; }
    &:nth-child(3) { animation-delay: 0.32s; }
  }
}

.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.hint {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-font);
  opacity: 0.76;
}

.actions {
  display: flex;
  flex: none;
  gap: 8px;
}

.primary,
.secondary {
  padding: 7px 14px;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  border: none;
  border-radius: 6px;
  transition: background-color 0.16s ease, opacity 0.16s ease;
  &:disabled {
    cursor: default;
    opacity: 0.48;
  }
}

.primary {
  color: #ffffff;
  background: var(--color-primary-dark-400);
  &:not(:disabled):hover { background: var(--color-primary-dark-600); }
}

.secondary {
  color: var(--color-font);
  background: var(--color-button-background);
  &:hover { background: var(--color-button-background-hover); }
}

@keyframes maskIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes panelIn {
  from { opacity: 0; transform: translateY(8px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes blink {
  0%, 80%, 100% { opacity: 0.25; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-2px); }
}
</style>
