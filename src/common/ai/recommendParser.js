/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

const { normalizeInlineText } = require('./textUtils.js')

const MAX_PARSE_RESULTS = 20

/**
 * Find the first syntactically valid JSON array in a model response. This is
 * intentionally a small balanced-bracket scanner rather than a permissive
 * regex so brackets inside strings and Markdown fences are handled correctly.
 */
function findFirstJsonArray(text) {
  if (typeof text !== 'string') return undefined
  const source = text.replace(/^\ufeff/, '')
  for (let start = 0; start < source.length; start++) {
    if (source[start] !== '[') continue
    let depth = 0
    let inString = false
    let escaped = false
    for (let i = start; i < source.length; i++) {
      const ch = source[i]
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (ch === '\\') {
          escaped = true
        } else if (ch === '"') {
          inString = false
        }
        continue
      }
      if (ch === '"') {
        inString = true
      } else if (ch === '[') {
        depth++
      } else if (ch === ']') {
        depth--
        if (depth === 0) {
          try {
            const parsed = JSON.parse(source.slice(start, i + 1))
            if (Array.isArray(parsed)) return parsed
          } catch (_) {}
          break
        }
      }
    }
  }
  return undefined
}

/**
 * Whitelist parser for recommendations. Only songName and singer survive.
 *
 * @returns {{ok: boolean, songs: Array<{songName: string, singer: string}>}}
 */
function parseRecommendedSongs(text, { maxSongs = MAX_PARSE_RESULTS } = {}) {
  const raw = findFirstJsonArray(text)
  if (raw === undefined) return { ok: false, songs: [] }
  const limit = Math.min(MAX_PARSE_RESULTS, Math.max(1, Number.isFinite(maxSongs) ? Math.floor(maxSongs) : MAX_PARSE_RESULTS))
  const songs = []
  const seen = new Set()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const songName = normalizeInlineText(item.songName, 100)
    const singer = normalizeInlineText(item.singer, 80)
    if (!songName || !singer) continue
    const key = `${songName}\u0000${singer}`
    if (seen.has(key)) continue
    seen.add(key)
    songs.push({ songName, singer })
    if (songs.length >= limit) break
  }
  return { ok: true, songs }
}

module.exports = {
  MAX_PARSE_RESULTS,
  findFirstJsonArray,
  parseRecommendedSongs,
}
