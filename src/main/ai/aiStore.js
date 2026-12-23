/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { normalizeHistory } = require('../../common/ai/preference.js')
const { normalizeTags } = require('../../common/ai/textUtils.js')
const { AI_ERROR_CODES, getAiErrorMessage } = require('../../common/ai/errorCodes.js')

const AI_STORE_FILES = Object.freeze({
  history: 'play-history.json',
  preference: 'ai-preference.json',
  config: 'ai-config.json',
})

const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  demoMode: false,
  demoAudioPath: '',
  apiUrl: '',
  model: '',
  apiKey: '',
  timeout: 8000,
  maxSongs: 10,
  historyLimit: 200,
})

function clampInteger(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.floor(number)))
}

/**
 * Local-only persistence for AI-Rec. No network access and no logging of
 * secrets or song records. Writes are atomic (temporary file + rename).
 */
class AiStore {
  constructor({ baseDir, fsImpl = fs, now = () => Date.now() }) {
    if (typeof baseDir !== 'string' || !baseDir.trim()) throw new Error('AiStore requires baseDir')
    this.baseDir = baseDir
    this._fs = fsImpl
    this._now = now
  }

  _file(name) {
    return path.join(this.baseDir, name)
  }

  _readJson(name, fallback) {
    try {
      return JSON.parse(this._fs.readFileSync(this._file(name), 'utf8'))
    } catch (_) {
      return fallback
    }
  }

  _writeJson(name, value) {
    this._fs.mkdirSync(this.baseDir, { recursive: true })
    const target = this._file(name)
    const temporary = `${target}.${process.pid}.${Date.now()}.tmp`
    try {
      this._fs.writeFileSync(temporary, JSON.stringify(value, null, 2), 'utf8')
      this._fs.renameSync(temporary, target)
    } catch (error) {
      try { this._fs.unlinkSync(temporary) } catch (_) {}
      throw error
    }
  }

  readHistory(limit = 200) {
    const raw = this._readJson(AI_STORE_FILES.history, { version: 1, items: [] })
    const items = Array.isArray(raw) ? raw : raw && Array.isArray(raw.items) ? raw.items : []
    return normalizeHistory(items, clampInteger(limit, 1, 200, 200))
  }

  appendHistory(record) {
    try {
      const normalized = normalizeHistory([record], 1)[0]
      if (!normalized) throw new Error('invalid history record')
      const existing = this.readHistory(200)
      const items = [normalized, ...existing].slice(0, 200)
      this._writeJson(AI_STORE_FILES.history, { version: 1, items })
      return { ok: true, count: items.length }
    } catch (error) {
      return { ok: false, code: AI_ERROR_CODES.STORAGE, msg: getAiErrorMessage(AI_ERROR_CODES.STORAGE) }
    }
  }

  getPreference() {
    const raw = this._readJson(AI_STORE_FILES.preference, { version: 1, tags: [], updatedAt: 0 })
    return {
      version: Number.isFinite(raw?.version) ? raw.version : 1,
      tags: normalizeTags(raw?.tags),
      updatedAt: Number.isFinite(raw?.updatedAt) ? raw.updatedAt : 0,
    }
  }

  savePreference(payload) {
    try {
      if (!payload || typeof payload !== 'object' || !Array.isArray(payload.tags)) {
        throw new Error('invalid preference payload')
      }
      const tags = normalizeTags(payload.tags)
      const updatedAt = Number.isFinite(payload.updatedAt) ? payload.updatedAt : this._now()
      this._writeJson(AI_STORE_FILES.preference, { version: 1, tags, updatedAt })
      return { ok: true, msg: 'ok', data: { tags, updatedAt } }
    } catch (error) {
      return { ok: false, code: AI_ERROR_CODES.STORAGE, msg: getAiErrorMessage(AI_ERROR_CODES.STORAGE) }
    }
  }

  getConfig() {
    const raw = this._readJson(AI_STORE_FILES.config, {})
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    return {
      enabled: source.enabled !== false,
      demoMode: source.demoMode === true,
      demoAudioPath: typeof source.demoAudioPath === 'string' ? source.demoAudioPath.trim() : DEFAULT_CONFIG.demoAudioPath,
      apiUrl: typeof source.apiUrl === 'string' ? source.apiUrl.trim() : DEFAULT_CONFIG.apiUrl,
      model: typeof source.model === 'string' ? source.model.trim() : DEFAULT_CONFIG.model,
      apiKey: typeof source.apiKey === 'string' ? source.apiKey.trim() : DEFAULT_CONFIG.apiKey,
      timeout: clampInteger(source.timeout, 3000, 30000, DEFAULT_CONFIG.timeout),
      maxSongs: clampInteger(source.maxSongs, 1, 20, DEFAULT_CONFIG.maxSongs),
      historyLimit: clampInteger(source.historyLimit, 1, 200, DEFAULT_CONFIG.historyLimit),
    }
  }
}

module.exports = {
  AI_STORE_FILES,
  AiStore,
  DEFAULT_CONFIG,
}
