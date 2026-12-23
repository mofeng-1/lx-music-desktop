/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

// C0/C1 control characters, zero-width characters and bidi overrides can hide
// instructions or corrupt logs. Controls become spaces; invisible formatting
// characters are removed so adjacent visible characters remain adjacent.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/g
const INVISIBLE_CHARS_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g

function toCodePoints(value) {
  return Array.from(value)
}

function truncateCodePoints(value, maxLength) {
  const chars = toCodePoints(value)
  return chars.length > maxLength ? chars.slice(0, maxLength).join('') : value
}

function normalizeInlineText(value, maxLength) {
  if (typeof value !== 'string') return ''
  const cleaned = value.normalize('NFKC').replace(INVISIBLE_CHARS_RE, '').replace(CONTROL_CHARS_RE, ' ')
    .replace(/\s+/g, ' ').trim()
  return maxLength ? truncateCodePoints(cleaned, maxLength).trim() : cleaned
}

function normalizeTags(tags, { maxTags = 5, maxLength = 16 } = {}) {
  if (!Array.isArray(tags)) return []
  const result = []
  const seen = new Set()
  for (const raw of tags) {
    if (typeof raw !== 'string') continue
    const tag = normalizeInlineText(raw, maxLength)
    if (!tag) continue
    const key = tag.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(tag)
    if (result.length >= maxTags) break
  }
  return result
}

module.exports = {
  normalizeInlineText,
  normalizeTags,
  truncateCodePoints,
}
