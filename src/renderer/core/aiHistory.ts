import { watch } from '@common/utils/vueTools'
import { AI_CHANNELS } from '@common/ai/channels'
import { rendererInvoke } from '@common/rendererIpc'
import { isPlay, playMusicInfo } from '@renderer/store/player/state'
import { PlayHistoryTracker } from './aiHistoryTracker'

let started = false

/**
 * Start observing the existing player state once per renderer lifecycle.
 * Raw history stays on this device and is written atomically by the main
 * process through the local-only record-play-history channel.
 */
export function startAiHistoryRecorder() {
  if (started) return
  started = true

  const tracker = new PlayHistoryTracker({
    now: () => Date.now(),
    emit(record: Record<string, unknown>) {
      void rendererInvoke(AI_CHANNELS.RECORD_HISTORY, record).catch(() => {
        // Recording is best-effort and must never interrupt audio playback.
      })
    },
  })

  watch(() => playMusicInfo.musicInfo, (musicInfo) => {
    tracker.onTrackChange(musicInfo)
    if (musicInfo && isPlay.value) tracker.onPlaying()
  })
  watch(isPlay, (playing) => {
    if (playing) tracker.onPlaying()
    else tracker.onPaused()
  })
  window.app_event.on('playerEnded', () => {
    tracker.onNaturalEnd()
  })
  window.addEventListener('beforeunload', () => {
    tracker.dispose()
  })
}
