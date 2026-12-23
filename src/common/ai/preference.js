/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

const { normalizeInlineText, normalizeTags } = require('./textUtils.js')

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_HISTORY = 200
const SINGER_WEIGHT = 0.4
const GENRE_WEIGHT = 0.35
const SKIP_PENALTY = 0.5
const WEAK_HISTORY_THRESHOLD = 5
const SINGER_SEPARATOR_RE = /、|&|;|；|\/|,|，|\|/g

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function isFinitePositive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

/**
 * Keep only records that have the minimum fields required by the preference
 * algorithm. The history is ordered newest first and limited to the 200 newest
 * records, matching the design's local-processing bound.
 */
function normalizeHistory(history, limit = MAX_HISTORY) {
  if (!Array.isArray(history)) return []
  const max = clamp(Number.isFinite(limit) ? Math.floor(limit) : MAX_HISTORY, 1, MAX_HISTORY)
  const result = []
  for (const raw of history) {
    if (!raw || typeof raw !== 'object' || !raw.song || typeof raw.song !== 'object') continue
    const name = normalizeInlineText(raw.song.name, 120)
    const singer = normalizeInlineText(raw.song.singer, 120)
    if (!name || !singer) continue
    if (!Number.isFinite(raw.playTime) || raw.playTime <= 0) continue
    if (!Number.isFinite(raw.playDuration) || raw.playDuration < 0) continue
    const duration = isFinitePositive(raw.song.duration) ? raw.song.duration : 0
    const genre = Array.isArray(raw.song.genre)
      ? normalizeTags(raw.song.genre, { maxTags: 10, maxLength: 24 })
      : []
    result.push({
      song: {
        id: typeof raw.song.id === 'string' ? raw.song.id.slice(0, 160) : '',
        name,
        singer,
        album: normalizeInlineText(raw.song.album, 120),
        duration,
        genre,
      },
      playTime: raw.playTime,
      playDuration: clamp(raw.playDuration, 0, duration > 0 ? duration : raw.playDuration),
      isSkip: raw.isSkip === true,
    })
    if (result.length >= max) break
  }
  return result
}

/**
 * Local preference extraction (SDS 5.6.3).
 *
 * Each record contributes completion ratio x skip penalty x recency decay.
 * Singer and genre dimensions then accumulate that contribution with weights
 * 0.40 and 0.35. No raw history leaves this function; only at most five tags.
 */
function calculatePreferenceScores(history, options = {}) {
  const records = normalizeHistory(history, options.limit ?? MAX_HISTORY)
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  const singerScores = new Map()
  const genreScores = new Map()

  for (const item of records) {
    const days = Math.max(0, (now - item.playTime) / DAY_MS)
    const decay = Math.exp(-days / 30)
    const ratio = item.song.duration > 0
      ? clamp(item.playDuration / item.song.duration, 0, 1)
      : (item.playDuration > 0 ? 1 : 0)
    const skipPenalty = item.isSkip ? SKIP_PENALTY : 1
    const contribution = ratio * skipPenalty * decay
    if (contribution <= 0) continue

    for (const singer of item.song.singer.split(SINGER_SEPARATOR_RE)) {
      const normalized = normalizeInlineText(singer, 24)
      if (!normalized) continue
      singerScores.set(normalized, (singerScores.get(normalized) ?? 0) + SINGER_WEIGHT * contribution)
    }
    for (const genre of item.song.genre) {
      genreScores.set(genre, (genreScores.get(genre) ?? 0) + GENRE_WEIGHT * contribution)
    }
  }
  return { records, singerScores, genreScores }
}

function extractPreferenceTags(history, options = {}) {
  const { records, singerScores, genreScores } = calculatePreferenceScores(history, options)
  if (!records.length) return { empty: true, tags: [], weak: true }

  const rankedGenres = [...genreScores.entries()]
    .filter(([, score]) => score > 0.1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([genre]) => genre)
  const rankedSingers = [...singerScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([singer]) => singer)

  // Genres are the more descriptive recommendation signal, so they take the
  // leading slots; singer tags fill remaining slots. No more than five leave.
  const tags = normalizeTags([...rankedGenres, ...rankedSingers], { maxTags: 5, maxLength: 24 })
  return { empty: false, tags, weak: records.length < WEAK_HISTORY_THRESHOLD }
}

module.exports = {
  MAX_HISTORY,
  calculatePreferenceScores,
  extractPreferenceTags,
  normalizeHistory,
}
