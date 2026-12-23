<template>
  <div :class="$style.container">
    <div :class="$style.inner">
      <header :class="$style.hero">
        <div :class="$style.heroText">
          <p :class="$style.eyebrow">{{ demoMode ? 'AI-REC · 离线演示模式 · 不调用外部模型' : 'AI-REC · 本地偏好与自然语言推荐' }}</p>
          <div :class="$style.titleRow">
            <h1 :class="$style.title">AI 智能推荐</h1>
            <span v-if="demoMode" :class="$style.demoBadge">本地演示模式 · 示例数据</span>
          </div>
          <p :class="$style.subtitle">
            让 AI 读懂你此刻想听的声音。推荐只生成歌名与歌手，播放与收藏仍由洛雪音乐原有的音源、播放器和歌单完成。
          </p>
        </div>

        <aside :class="$style.prefCard" aria-label="本地听歌偏好">
          <div :class="$style.prefHead">
            <span :class="$style.prefTitle">我的本地偏好</span>
            <span :class="$style.localBadge">仅本机分析</span>
          </div>
          <p v-if="initializing" :class="$style.prefMuted">正在读取本地听歌记录…</p>
          <template v-else>
            <div v-if="preferenceTags.length" :class="$style.tags">
              <span v-for="tag in preferenceTags" :key="tag" :class="$style.tag">{{ tag }}</span>
            </div>
            <p v-else :class="$style.prefMuted">
              暂未形成偏好标签。可以先听几首歌，或直接在下方描述想听的内容。
            </p>
            <p v-if="weak && preferenceTags.length" :class="$style.prefHint">
              听歌记录较少，推荐可能不够准确
            </p>
            <p v-if="prefError" :class="$style.prefWarn" role="status">{{ prefError }}</p>
          </template>
        </aside>
      </header>

      <section :class="$style.composer" aria-label="描述你此刻想听的音乐">
        <label for="ai-recommend-input" :class="$style.inputLabel">想听什么？用一句话告诉我</label>
        <div :class="$style.inputRow">
          <textarea
            id="ai-recommend-input"
            v-model="naturalText"
            :class="$style.input"
            rows="3"
            :maxlength="MAX_NATURAL_TEXT_LENGTH"
            placeholder="例如：推荐适合深夜听的轻音乐，最好安静舒缓一些…"
            aria-describedby="ai-input-help"
            @keydown="handleInputKeydown"
          />
          <button
            type="button"
            :class="$style.recommendBtn"
            :disabled="initializing || phase === 'loading'"
            @click="handleRecommend"
          >
            <span v-if="phase === 'loading'" :class="$style.btnSpinner" aria-hidden="true" />
            {{ phase === 'loading' ? '推荐中…' : '✨ AI 推荐' }}
          </button>
        </div>
        <div :class="$style.inputFooter">
          <span id="ai-input-help" :class="$style.inputHelp">
            留空时按本地偏好推荐；Enter 发送，Shift+Enter 换行
          </span>
          <span :class="$style.counter">{{ inputLength }} / {{ MAX_NATURAL_TEXT_LENGTH }}</span>
        </div>
        <div :class="$style.examples">
          <span :class="$style.examplesLabel">试试这样问</span>
          <button
            v-for="example in examples"
            :key="example"
            type="button"
            :class="$style.exampleChip"
            @click="useExample(example)"
          >
            {{ example }}
          </button>
        </div>
      </section>

      <p v-if="notice" :class="$style.notice" role="status">{{ notice }}</p>

      <section :class="$style.results" aria-label="推荐结果" :aria-busy="phase === 'loading'">
        <template v-if="phase === 'idle'">
          <div :class="[$style.stateCard, $style.idleCard]">
            <div :class="$style.spark" aria-hidden="true">✦</div>
            <h2 :class="$style.stateTitle">今天，想听点不一样的？</h2>
            <p :class="$style.stateText">
              不输入内容时，我会综合你最近常听的风格与歌手来挑选；也可以补充此刻的心情、场景或节奏偏好。
            </p>
            <div :class="$style.privacyLine">
              <span>本地提取偏好</span><i />
              <span>仅外发标签与描述</span><i />
              <span>原始听歌记录不外传</span>
            </div>
          </div>
        </template>

        <template v-else-if="phase === 'loading'">
          <div :class="[$style.stateCard, $style.loadingCard]">
            <span :class="$style.loader" aria-hidden="true" />
            <h2 :class="$style.stateTitle">正在为你挑选…</h2>
            <p :class="$style.stateText">正在结合本地偏好与你的补充描述生成歌曲，请稍候。</p>
          </div>
        </template>

        <template v-else-if="phase === 'error'">
          <div :class="[$style.stateCard, $style.errorCard]" role="alert">
            <div :class="$style.errorMark" aria-hidden="true">!</div>
            <h2 :class="$style.stateTitle">这次没能拿到推荐</h2>
            <p :class="$style.stateText">{{ errorMessage }}</p>
            <p v-if="errorCode" :class="$style.errorCode">错误码 {{ errorCode }}</p>
            <button
              type="button"
              :class="$style.secondaryBtn"
              :disabled="!lastQuery"
              @click="retryLast"
            >
              重试
            </button>
          </div>
        </template>

        <template v-else-if="phase === 'empty'">
          <div :class="[$style.stateCard, $style.emptyCard]" role="status">
            <div :class="$style.emptyMark" aria-hidden="true">♪</div>
            <h2 :class="$style.stateTitle">暂时没有合适的歌曲</h2>
            <p :class="$style.stateText">{{ emptyMessage }}</p>
          </div>
        </template>

        <template v-else>
          <div :class="$style.resultHead">
            <div>
              <p :class="$style.eyebrow">为你而选</p>
              <h2 :class="$style.resultTitle">推荐歌曲 <span :class="$style.resultCount">{{ songs.length }}</span></h2>
            </div>
            <button type="button" :class="$style.ghostBtn" :disabled="busyKey !== ''" @click="handleRecommend">
              换一批
            </button>
          </div>
          <div :class="$style.table">
            <div :class="$style.tableHead" aria-hidden="true">
              <span>#</span>
              <span>歌曲</span>
              <span>歌手</span>
              <span :class="$style.actionHead">操作</span>
            </div>
            <div
              v-for="(song, index) in songs"
              :key="song.songName + '｜' + song.singer"
              :class="$style.songRow"
            >
              <span :class="$style.index">{{ String(index + 1).padStart(2, '0') }}</span>
              <div :class="$style.songName" :title="song.songName">{{ song.songName }}</div>
              <div :class="$style.singer" :title="song.singer">{{ song.singer }}</div>
              <div :class="$style.rowActions">
                <button
                  type="button"
                  :class="$style.playBtn"
                  :disabled="busyKey !== ''"
                  :aria-label="`播放 ${song.songName} - ${song.singer}`"
                  @click="handlePlay(song, index)"
                >
                  {{ busyKey === index + ':play' ? '检索中…' : '▶ 播放' }}
                </button>
                <button
                  type="button"
                  :class="$style.rowBtn"
                  :disabled="busyKey !== ''"
                  :aria-label="`收藏 ${song.songName} - ${song.singer} 到我的收藏`"
                  @click="handleCollect(song, index)"
                >
                  {{ busyKey === index + ':collect' ? '处理中…' : '♡ 收藏' }}
                </button>
                <button
                  type="button"
                  :class="$style.rowBtn"
                  :disabled="busyKey !== ''"
                  :aria-label="`查看 ${song.songName} 的 AI 听歌心得`"
                  @click="openDetail(song, index)"
                >
                  {{ busyKey === index + ':detail' ? '生成中…' : '✨ 心得' }}
                </button>
              </div>
            </div>
          </div>
          <p :class="$style.resultFootnote">
            <template v-if="demoMode">当前为本地演示模式：推荐与心得来自内置示例库；点击播放会试听本地合成示例旋律，点击收藏会保存离线示例条目，均非推荐歌曲原声，不代表真实大模型输出。</template>
            <template v-else>推荐歌曲由 AI 生成，实际可播放性取决于当前可用音源；点击播放后会先用“歌名 + 歌手”检索并加入试听列表。</template>
          </p>
        </template>
      </section>
    </div>

    <AiSongDesc
      v-if="detailSong"
      :song-name="detailSong.songName"
      :singer="detailSong.singer"
      @close="detailSong = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { aiRecommend } from '@renderer/utils/aiClient'
import { AI_ERROR_CODES, getAiErrorMessage } from '@common/ai/errorCodes'
import { MAX_NATURAL_TEXT_LENGTH, sanitizeNaturalText } from '@common/ai/prompt'
import { normalizeInlineText } from '@common/ai/textUtils'
import AiSongDesc from '@renderer/components/AiSongDesc.vue'
import { defaultList, loveList } from '@renderer/store/list/state'
import { addListMusics, getListMusics } from '@renderer/store/list/action'
import { playList } from '@renderer/core/player/action'
import { search as searchMusic } from '@renderer/store/search/music'
import { assertApiSupport } from '@renderer/store/utils'

interface RecommendedSong {
  songName: string
  singer: string
}

type Phase = 'idle' | 'loading' | 'success' | 'empty' | 'error'

const examples = [
  '推荐适合深夜听的轻音乐',
  '来一些适合通勤的轻快华语歌曲',
  '推荐适合专注学习的纯音乐',
]

const naturalText = ref('')
const preferenceTags = ref<string[]>([])
const preferenceEmpty = ref(true)
const preferenceWeak = ref(true)
const prefError = ref('')
const initializing = ref(true)
const demoMode = ref(false)
const demoAudioPath = ref('')

const phase = ref<Phase>('idle')
const songs = ref<RecommendedSong[]>([])
const errorMessage = ref('')
const errorCode = ref('')
const emptyMessage = ref('')
const notice = ref('')
const busyKey = ref('')
const detailSong = ref<RecommendedSong | null>(null)
const lastQuery = ref<{ tags: string[], text: string } | null>(null)
let noticeTimer: ReturnType<typeof setTimeout> | undefined

const inputLength = computed(() => Array.from(naturalText.value).length)

function showNotice(message: string) {
  notice.value = message
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = ''
  }, 3200)
}

async function refreshPreference() {
  initializing.value = true
  prefError.value = ''
  try {
    const runtimeMode = await aiRecommend.getRuntimeMode()
    demoMode.value = Boolean(runtimeMode.demoMode)
    demoAudioPath.value = runtimeMode.demoAudioPath || ''
    const storedTags = await aiRecommend.loadPreferenceLocal()
    const preference = await aiRecommend.getUserPreference()
    preferenceEmpty.value = preference.empty
    preferenceWeak.value = Boolean(preference.weak)
    preferenceTags.value = preference.empty ? storedTags : preference.tags
    const failureCode = 'error' in preference ? preference.error : ''
    if (failureCode) {
      prefError.value = getAiErrorMessage(failureCode)
      return
    }
    if (!preference.empty && preference.tags.length) {
      const saved = await aiRecommend.savePreferenceLocal(preference.tags)
      if (!saved) prefError.value = getAiErrorMessage(AI_ERROR_CODES.STORAGE)
    }
  } catch (_) {
    prefError.value = getAiErrorMessage(AI_ERROR_CODES.STORAGE)
  } finally {
    initializing.value = false
  }
}

function useExample(example: string) {
  naturalText.value = example
}

function handleInputKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  void handleRecommend()
}

async function requestRecommendation(query: { tags: string[], text: string }) {
  if (phase.value === 'loading') return
  lastQuery.value = { tags: [...query.tags], text: query.text }
  phase.value = 'loading'
  songs.value = []
  errorMessage.value = ''
  errorCode.value = ''
  emptyMessage.value = ''
  notice.value = ''
  try {
    const result = await aiRecommend.getRecommendList(query.tags, query.text)
    if (!result.success) {
      phase.value = 'error'
      errorCode.value = result.code ?? ''
      errorMessage.value = result.msg || getAiErrorMessage(result.code)
      return
    }
    songs.value = result.data
    if (!result.data.length) {
      phase.value = 'empty'
      emptyMessage.value = '没有找到符合条件的歌曲，换个说法试试'
    } else {
      phase.value = 'success'
    }
  } catch (_) {
    phase.value = 'error'
    errorCode.value = AI_ERROR_CODES.SERVICE
    errorMessage.value = getAiErrorMessage(AI_ERROR_CODES.SERVICE)
  }
}

async function handleRecommend() {
  if (initializing.value || phase.value === 'loading') return
  const text = sanitizeNaturalText(naturalText.value)
  naturalText.value = text
  if (preferenceEmpty.value && !text && !preferenceTags.value.length) {
    phase.value = 'empty'
    songs.value = []
    emptyMessage.value = '听歌记录不足，多听几首再来试试'
    lastQuery.value = null
    return
  }
  await requestRecommendation({ tags: preferenceTags.value, text })
}

function retryLast() {
  if (!lastQuery.value) return
  void requestRecommendation(lastQuery.value)
}

function normalizeForMatch(value: unknown) {
  return normalizeInlineText(typeof value === 'string' ? value : '', 0).toLocaleLowerCase()
}

async function resolveSong(song: RecommendedSong) {
  const targetName = normalizeForMatch(song.songName)
  const targetSinger = normalizeForMatch(song.singer)
  const candidates = await searchMusic(`${song.songName} ${song.singer}`, 1, 'all')
  return candidates.find((item: any) => {
    const nameMatches = normalizeForMatch(item.name) === targetName
    const itemSinger = normalizeForMatch(item.singer)
    const singerMatches = itemSinger.includes(targetSinger) || targetSinger.includes(itemSinger)
    return nameMatches && singerMatches
  }) ?? null
}

function createDemoMusicInfo(song: RecommendedSong): LX.Music.MusicInfoLocal {
  const id = `${demoAudioPath.value}#demo-${encodeURIComponent(`${song.songName}｜${song.singer}`)}`
  return {
    id,
    name: `${song.songName}（离线示例旋律）`,
    singer: `${song.singer} · 本地合成示范`,
    source: 'local',
    interval: '00:24',
    meta: {
      albumName: 'AI-Rec 本地演示音频（非原曲）',
      filePath: demoAudioPath.value,
      songId: id,
      picUrl: '',
      ext: 'wav',
    },
  }
}

async function handlePlay(song: RecommendedSong, index: number) {
  if (busyKey.value) return
  busyKey.value = `${index}:play`
  try {
    if (demoMode.value && demoAudioPath.value) {
      const demoMusic = createDemoMusicInfo(song)
      await addListMusics(defaultList.id, [demoMusic])
      const queue = await getListMusics(defaultList.id)
      const demoTargetIndex = queue.findIndex((item: any) => item.id === demoMusic.id)
      if (demoTargetIndex < 0) {
        showNotice('加入播放队列失败，请稍后重试')
        return
      }
      playList(defaultList.id, demoTargetIndex)
      showNotice(`正在播放离线示例旋律：${song.songName}（非原曲）`)
      return
    }
    const resolved = await resolveSong(song)
    if (!resolved) {
      showNotice('暂未找到可用音源')
      return
    }
    if (!assertApiSupport(resolved.source)) {
      showNotice('当前音源暂不可用，请稍后重试')
      return
    }
    await addListMusics(defaultList.id, [resolved])
    const queue = await getListMusics(defaultList.id)
    const targetIndex = queue.findIndex((item: any) => item.id === resolved.id)
    if (targetIndex < 0) {
      showNotice('加入播放队列失败，请稍后重试')
      return
    }
    playList(defaultList.id, targetIndex)
    showNotice(`正在播放：${resolved.name}`)
  } catch (_) {
    showNotice('播放失败，请检查音源或稍后重试')
  } finally {
    busyKey.value = ''
  }
}

async function handleCollect(song: RecommendedSong, index: number) {
  if (busyKey.value) return
  busyKey.value = `${index}:collect`
  try {
    if (demoMode.value && demoAudioPath.value) {
      const demoMusic = createDemoMusicInfo(song)
      const favorites = await getListMusics(loveList.id)
      if (favorites.some((item: any) => item.id === demoMusic.id)) {
        showNotice('该离线示例已在“我的收藏”歌单中')
        return
      }
      await addListMusics(loveList.id, [demoMusic])
      showNotice('已收藏离线示例到“我的收藏”歌单（非原曲）')
      return
    }
    const resolved = await resolveSong(song)
    if (!resolved) {
      showNotice('暂未找到可用音源，无法收藏')
      return
    }
    const favorites = await getListMusics(loveList.id)
    if (favorites.some((item: any) => item.id === resolved.id)) {
      showNotice('已在“我的收藏”歌单中')
      return
    }
    await addListMusics(loveList.id, [resolved])
    showNotice('已收藏到“我的收藏”歌单')
  } catch (_) {
    showNotice('收藏失败，请稍后重试')
  } finally {
    busyKey.value = ''
  }
}

function openDetail(song: RecommendedSong, index: number) {
  if (busyKey.value) return
  busyKey.value = `${index}:detail`
  detailSong.value = song
  busyKey.value = ''
}

onMounted(() => {
  void refreshPreference()
})

onBeforeUnmount(() => {
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>

<style lang="less" module>
.container {
  position: relative;
  height: 100%;
  box-sizing: border-box;
  padding: 28px 34px 40px;
  overflow: auto;
  color: var(--color-font);
  user-select: none;
}

.inner {
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: min(980px, 100%);
  margin: 0 auto;
}

.hero {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: 24px;
}

.heroText {
  flex: 1;
  min-width: 0;
  padding-top: 2px;
}

.eyebrow {
  margin: 0 0 7px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.11em;
  color: var(--color-primary-dark-500);
  text-transform: uppercase;
}

.titleRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
}

.title {
  margin: 0;
  font-size: 26px;
  font-weight: 650;
  line-height: 1.35;
  letter-spacing: 0.02em;
}

.demoBadge {
  display: inline-block;
  padding: 3px 10px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.6;
  color: #ffffff;
  background: var(--color-primary-dark-500);
  border-radius: 999px;
}

.subtitle {
  max-width: 620px;
  margin: 9px 0 0;
  font-size: 13px;
  line-height: 1.8;
  color: var(--color-font);
  opacity: 0.82;
}

.prefCard {
  flex: none;
  width: 288px;
  box-sizing: border-box;
  padding: 14px 16px;
  background: var(--color-primary-light-100-alpha-700);
  border: 1px solid rgba(128, 128, 128, 0.14);
  border-radius: 11px;
}

.prefHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.prefTitle {
  font-size: 13px;
  font-weight: 600;
}

.localBadge {
  padding: 2px 7px;
  font-size: 10px;
  line-height: 1.6;
  color: var(--color-primary-dark-500);
  background: var(--color-primary-light-300-alpha-700);
  border-radius: 999px;
}

.prefMuted,
.prefHint,
.prefWarn {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
}

.prefMuted { color: var(--color-font); }
.prefHint { margin-top: 8px; color: var(--color-font); opacity: 0.82; }
.prefWarn { margin-top: 8px; color: var(--color-font); font-weight: 600; }

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.tag {
  max-width: 100%;
  padding: 3px 9px;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-primary-dark-500);
  text-overflow: ellipsis;
  white-space: nowrap;
  background: var(--color-primary-light-300-alpha-700);
  border-radius: 5px;
}

.composer {
  padding: 18px 20px 15px;
  background: var(--color-content-background);
  border: 1px solid rgba(128, 128, 128, 0.15);
  border-radius: 12px;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.04);
}

.inputLabel {
  display: block;
  margin-bottom: 10px;
  font-size: 13px;
  font-weight: 600;
}

.inputRow {
  display: flex;
  align-items: stretch;
  gap: 11px;
}

.input {
  flex: 1;
  min-width: 0;
  min-height: 72px;
  box-sizing: border-box;
  padding: 11px 13px;
  font: inherit;
  font-size: 14px;
  line-height: 1.65;
  color: var(--color-font);
  resize: none;
  background: var(--color-main-background);
  border: 1px solid rgba(128, 128, 128, 0.24);
  border-radius: 8px;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
  user-select: text;
  &::placeholder { color: var(--color-font); opacity: 0.55; }
  &:focus {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 2px var(--color-primary-light-300-alpha-700);
  }
}

.recommendBtn {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 128px;
  padding: 0 19px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: #ffffff;
  cursor: pointer;
  background: var(--color-primary-dark-400);
  border: none;
  border-radius: 8px;
  transition: background-color 0.17s ease, opacity 0.17s ease, transform 0.17s ease;
  &:not(:disabled):hover {
    background: var(--color-primary-dark-600);
    transform: translateY(-1px);
  }
  &:disabled {
    cursor: default;
    opacity: 0.5;
  }
}

.btnSpinner {
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.inputFooter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
}

.inputHelp,
.counter {
  font-size: 11px;
  line-height: 1.6;
  color: var(--color-font);
  opacity: 0.78;
}

.counter {
  flex: none;
  font-variant-numeric: tabular-nums;
}

.examples {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin-top: 11px;
  padding-top: 11px;
  border-top: 1px solid rgba(128, 128, 128, 0.13);
}

.examplesLabel {
  margin-right: 2px;
  font-size: 11px;
  color: var(--color-font);
  opacity: 0.78;
}

.exampleChip {
  padding: 4px 9px;
  font: inherit;
  font-size: 11px;
  line-height: 1.5;
  color: var(--color-font);
  cursor: pointer;
  background: var(--color-button-background);
  border: none;
  border-radius: 5px;
  transition: color 0.16s ease, background-color 0.16s ease;
  &:hover {
    color: var(--color-font);
    background: var(--color-button-background-hover);
  }
}

.notice {
  margin: -4px 0 0;
  padding: 8px 13px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-font);
  background: var(--color-primary-light-100-alpha-700);
  border-left: 3px solid var(--color-primary);
  border-radius: 4px;
}

.results {
  min-height: 216px;
}

.stateCard {
  display: flex;
  flex-direction: column;
  align-items: center;
  box-sizing: border-box;
  min-height: 216px;
  padding: 32px 28px;
  text-align: center;
  background: var(--color-content-background);
  border: 1px dashed rgba(128, 128, 128, 0.28);
  border-radius: 12px;
}

.spark,
.loader,
.emptyMark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-bottom: 11px;
  font-size: 21px;
  line-height: 1;
  color: var(--color-primary);
  background: var(--color-primary-light-300-alpha-700);
  border-radius: 50%;
}

.loader {
  box-sizing: border-box;
  background: transparent;
  border: 3px solid var(--color-primary-light-300-alpha-700);
  border-top-color: var(--color-primary);
  animation: spin 0.9s linear infinite;
}

.errorMark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-bottom: 11px;
  font-size: 22px;
  font-weight: 700;
  color: var(--color-font);
  background: var(--color-button-background);
  border-radius: 50%;
}

.stateTitle {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 600;
}

.stateText {
  max-width: 570px;
  margin: 0;
  font-size: 13px;
  line-height: 1.8;
  color: var(--color-font);
  opacity: 0.82;
}

.errorCode {
  margin: 7px 0 11px;
  font-family: Consolas, Monaco, monospace;
  font-size: 11px;
  color: var(--color-font);
  opacity: 0.72;
}

.privacyLine {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 18px;
  font-size: 11px;
  color: var(--color-font);
  opacity: 0.76;
  i {
    display: block;
    width: 3px;
    height: 3px;
    background: var(--color-font);
    border-radius: 50%;
    opacity: 0.65;
  }
}

.secondaryBtn,
.ghostBtn,
.rowBtn,
.playBtn {
  font: inherit;
  cursor: pointer;
  border: none;
  border-radius: 6px;
  transition: background-color 0.16s ease, color 0.16s ease, opacity 0.16s ease;
  &:disabled {
    cursor: default;
    opacity: 0.48;
  }
}

.secondaryBtn {
  padding: 7px 22px;
  margin-top: 5px;
  font-size: 13px;
  color: var(--color-font);
  background: var(--color-button-background);
  &:not(:disabled):hover { background: var(--color-button-background-hover); }
}

.ghostBtn {
  padding: 6px 13px;
  font-size: 12px;
  color: var(--color-primary-dark-500);
  background: var(--color-primary-light-100-alpha-700);
  &:not(:disabled):hover { background: var(--color-primary-light-300-alpha-700); }
}

.resultHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 10px;
  .eyebrow { margin-bottom: 2px; }
}

.resultTitle {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
}

.resultCount {
  display: inline-block;
  min-width: 22px;
  padding: 1px 7px;
  margin-left: 5px;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.6;
  text-align: center;
  vertical-align: 3px;
  color: var(--color-primary-dark-500);
  background: var(--color-primary-light-300-alpha-700);
  border-radius: 999px;
}

.table {
  overflow: hidden;
  background: var(--color-content-background);
  border: 1px solid rgba(128, 128, 128, 0.15);
  border-radius: 11px;
  animation: rise 0.24s ease-out;
}

.tableHead,
.songRow {
  display: grid;
  grid-template-columns: 42px minmax(0, 1.25fr) minmax(0, 0.9fr) 244px;
  gap: 12px;
  align-items: center;
  padding: 0 17px;
}

.tableHead {
  min-height: 36px;
  font-size: 11px;
  color: var(--color-font);
  opacity: 0.75;
  background: rgba(128, 128, 128, 0.055);
  border-bottom: 1px solid rgba(128, 128, 128, 0.13);
}

.actionHead { text-align: left; }

.songRow {
  min-height: 52px;
  border-bottom: 1px solid rgba(128, 128, 128, 0.1);
  transition: background-color 0.15s ease;
  &:last-child { border-bottom: none; }
  &:hover { background: var(--color-primary-light-100-alpha-800); }
}

.index {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--color-font);
  opacity: 0.68;
}

.songName,
.singer {
  overflow: hidden;
  font-size: 13px;
  line-height: 1.6;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.songName { font-weight: 550; }
.singer { color: var(--color-font); opacity: 0.76; }

.rowActions {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: flex-start;
}

.playBtn,
.rowBtn {
  padding: 5px 9px;
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
}

.playBtn {
  color: #ffffff;
  background: var(--color-primary-dark-400);
  &:not(:disabled):hover { background: var(--color-primary-dark-600); }
}

.rowBtn {
  color: var(--color-font);
  background: var(--color-button-background);
  &:not(:disabled):hover { background: var(--color-button-background-hover); }
}

.resultFootnote {
  margin: 10px 2px 0;
  font-size: 11px;
  line-height: 1.7;
  color: var(--color-font);
  opacity: 0.75;
}

@media (max-width: 920px) {
  .container { padding: 22px 22px 32px; }
  .hero { flex-direction: column; gap: 14px; }
  .prefCard { width: auto; }
  .tableHead,
  .songRow { grid-template-columns: 32px minmax(0, 1.15fr) minmax(0, 0.8fr) 224px; gap: 8px; padding: 0 12px; }
  .rowActions { gap: 4px; }
  .playBtn, .rowBtn { padding: 5px 7px; }
}

@media (max-width: 720px) {
  .inputRow { flex-direction: column; }
  .recommendBtn { min-height: 40px; padding: 8px 15px; }
  .inputHelp { max-width: 250px; }
  .tableHead { display: none; }
  .songRow {
    grid-template-columns: 28px minmax(0, 1fr);
    gap: 2px 8px;
    padding-top: 12px;
    padding-bottom: 12px;
  }
  .singer { grid-column: 2; }
  .rowActions { grid-column: 2; margin-top: 6px; flex-wrap: wrap; }
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes rise {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>
