'use strict'

/**
 * IPC channel names for AI-Rec.
 *
 * The first three are the channels in SDS 6.2. `get-ai-preference` and
 * `record-play-history` complete the read/write symmetry required by the
 * implemented feature while remaining local-only.
 */
const AI_CHANNELS = Object.freeze({
  GET_PLAY_HISTORY: 'get-play-history',
  SAVE_PREFERENCE: 'save-ai-preference',
  GET_PREFERENCE: 'get-ai-preference',
  GET_CONFIG: 'get-ai-config',
  RECORD_HISTORY: 'record-play-history',
})

module.exports = { AI_CHANNELS }
