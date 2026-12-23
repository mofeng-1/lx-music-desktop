/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

const { normalizeInlineText, normalizeTags } = require('../../common/ai/textUtils.js')

const DEFAULT_MIN_PLAY_SECONDS = 1
const SKIP_RATIO = 0.3
const UNKNOWN_DURATION_SKIP_SECONDS = 15

function parseIntervalSeconds(interval) {
  if (typeof interval === 'number' && Number.isFinite(interval) && interval > 0) return Math.round(interval)
  if (typeof interval !== 'string') return 0
  const parts = interval.trim().split(':').map(part => Number(part))
  if (!parts.length || parts.some(part => !Number.isFinite(part) || part < 0)) return 0
  return Math.round(parts.reduce((total, part) => total * 60 + part, 0))
}

/**
 * Convert the app's rich MusicInfo into the small local PlayHistory.song shape.
 * Only the fields needed for preference scoring are persisted.
 */
function toHistorySong(musicInfo) {
  if (!musicInfo || typeof musicInfo !== 'object') return null
  const name = normalizeInlineText(musicInfo.name, 120)
  const singer = normalizeInlineText(musicInfo.singer, 120)
  if (!name || !singer) return null
  return {
    id: typeof musicInfo.id === 'string' ? musicInfo.id.slice(0, 160) : '',
    name,
    singer,
    album: normalizeInlineText(musicInfo.meta?.albumName ?? musicInfo.album ?? '', 120),
    duration: parseIntervalSeconds(musicInfo._interval ?? musicInfo.interval),
    genre: normalizeTags(Array.isArray(musicInfo.genre) ? musicInfo.genre : [], { maxTags: 10, maxLength: 24 }),
  }
}

/**
 * Pure listening-session tracker. It is driven by the existing player's state
 * watchers; it never calls or modifies player methods.
 *
 * A pause does not end a session. Changing track, natural end and disposal do.
 * Less than 30% listened counts as a skip; natural completion never does.
 */
class PlayHistoryTracker {
  constructor({ now = () => Date.now(), emit = (_record) => {}, minPlaySeconds = DEFAULT_MIN_PLAY_SECONDS } = {}) {
    this._now = now
    this._emit = emit
    this._minPlayMs = Math.max(0, minPlaySeconds) * 1000
    this._session = null
  }

  onTrackChange(musicInfo) {
    const song = toHistorySong(musicInfo)
    const nextKey = song ? `${song.id}\u0000${song.name}\u0000${song.singer}` : null
    if (this._session && this._session.key === nextKey) return
    if (this._session) this._finish('switch')
    if (!song) return
    this._session = {
      key: nextKey,
      song,
      playTime: null,
      activeSince: null,
      accumulatedMs: 0,
    }
  }

  onPlaying() {
    const session = this._session
    if (!session || session.activeSince !== null) return
    const now = this._now()
    if (session.playTime === null) session.playTime = now
    session.activeSince = now
  }

  onPaused() {
    this._accumulate()
  }

  onNaturalEnd() {
    if (!this._session) return
    this._finish('natural')
  }

  dispose() {
    if (this._session) this._finish('dispose')
  }

  _accumulate() {
    const session = this._session
    if (!session || session.activeSince === null) return
    session.accumulatedMs += Math.max(0, this._now() - session.activeSince)
    session.activeSince = null
  }

  _finish(reason) {
    this._accumulate()
    const session = this._session
    this._session = null
    if (!session || session.playTime === null || session.accumulatedMs < this._minPlayMs) return

    const playedSeconds = session.accumulatedMs / 1000
    const duration = session.song.duration
    const cappedSeconds = duration > 0 ? Math.min(playedSeconds, duration) : playedSeconds
    let isSkip = false
    if (reason !== 'natural') {
      isSkip = duration > 0
        ? cappedSeconds / duration < SKIP_RATIO
        : playedSeconds < UNKNOWN_DURATION_SKIP_SECONDS
    }
    this._emit({
      song: { ...session.song, genre: [...session.song.genre] },
      playTime: session.playTime,
      // Floor completed seconds so a 29.999s listen is not reported as 30s.
      playDuration: Math.max(1, Math.floor(cappedSeconds)),
      isSkip,
    })
  }
}

module.exports = {
  PlayHistoryTracker,
  parseIntervalSeconds,
  toHistorySong,
}
