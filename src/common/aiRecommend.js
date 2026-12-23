/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

const { AI_CHANNELS } = require('./ai/channels.js')
const { AI_ERROR_CODES, createAiError, getAiErrorMessage, toErrorCode } = require('./ai/errorCodes.js')
const { extractPreferenceTags, normalizeHistory } = require('./ai/preference.js')
const { buildDescriptionPrompt, buildRecommendPrompt, cleanDescription, sanitizeNaturalText } = require('./ai/prompt.js')
const { parseRecommendedSongs } = require('./ai/recommendParser.js')
const { buildDemoRecommendationContent, getDemoDescription } = require('./ai/demoProvider.js')
const { normalizeInlineText, normalizeTags } = require('./ai/textUtils.js')

const DEFAULT_TIMEOUT_MS = 8000
const MIN_CONFIG_TIMEOUT_MS = 3000
const MAX_CONFIG_TIMEOUT_MS = 30000
const DEFAULT_MAX_SONGS = 10
const DESCRIPTION_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000

function clampInteger(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.floor(number)))
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:'
  } catch (_) {
    return false
  }
}

/**
 * AI-Rec business class (SDS 5.6.2).
 *
 * The class is deliberately independent from Vue and Electron. Production
 * passes an IPC invoker in src/renderer/utils/aiClient.ts; unit tests inject a
 * fake invoker and fetch implementation. Public async methods resolve to
 * result objects and never reject for expected network/configuration failures.
 */
class AiRecommend {
  constructor(options = {}) {
    this.historyList = []
    this.preferenceTags = []
    this.apiKey = ''
    this.apiUrl = ''
    this.model = ''
    this.requestTimeout = Number.isFinite(options.requestTimeout) ? options.requestTimeout : DEFAULT_TIMEOUT_MS
    this.inflight = null
    /** @type {Map<string, {content: string, createdAt: number}>} */
    this.descCache = new Map()
    this.enabled = true
    this.demoMode = false
    this.demoAudioPath = ''
    this.maxSongs = DEFAULT_MAX_SONGS
    this.historyLimit = 200

    this._fetch = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null)
    this._invoker = options.invoker ?? null
    this._now = options.now ?? (() => Date.now())
    this._logger = options.logger ?? console
    // Native timer functions are receiver-sensitive in Chromium: storing an
    // unbound window.setTimeout and calling it as this._setTimeout throws
    // "Illegal invocation". Bind defaults while keeping injected timers free.
    this._setTimeout = options.setTimeout ?? setTimeout.bind(globalThis)
    this._clearTimeout = options.clearTimeout ?? clearTimeout.bind(globalThis)
    this._timeoutOverride = Number.isFinite(options.requestTimeout) ? options.requestTimeout : null
    this._maxSongsOverride = Number.isFinite(options.maxSongs) ? options.maxSongs : null
    this._descCacheTtl = Number.isFinite(options.descCacheTtl) ? options.descCacheTtl : DESCRIPTION_CACHE_TTL_MS
    this._demoDelayMs = Number.isFinite(options.demoDelayMs) ? Math.max(0, options.demoDelayMs) : 650
    this._demoTurn = 0
    this._configLoaded = false
    this._configPromise = null
    this._configured = Boolean(options.config)
    if (options.config) this._applyConfig(options.config)
  }

  _applyConfig(raw = {}) {
    this.apiUrl = typeof raw.apiUrl === 'string' ? raw.apiUrl.trim() : ''
    this.model = typeof raw.model === 'string' ? raw.model.trim() : ''
    this.apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : ''
    this.enabled = raw.enabled !== false
    this.demoMode = raw.demoMode === true
    this.demoAudioPath = typeof raw.demoAudioPath === 'string' ? raw.demoAudioPath.trim() : ''
    const configTimeout = clampInteger(raw.timeout, MIN_CONFIG_TIMEOUT_MS, MAX_CONFIG_TIMEOUT_MS, DEFAULT_TIMEOUT_MS)
    this.requestTimeout = this._timeoutOverride ?? configTimeout
    this.maxSongs = this._maxSongsOverride ?? clampInteger(raw.maxSongs, 1, 20, DEFAULT_MAX_SONGS)
    this.historyLimit = clampInteger(raw.historyLimit, 1, 200, 200)
    this._configLoaded = true
  }

  async _ensureConfig() {
    if (this._configLoaded) return
    if (this._configPromise) return this._configPromise
    this._configPromise = (async() => {
      try {
        if (!this._invoker) throw new Error('invoker unavailable')
        const result = await this._invoker(AI_CHANNELS.GET_CONFIG)
        if (!result || result.ok !== true || !result.data || typeof result.data !== 'object') {
          throw new Error('invalid config result')
        }
        this._applyConfig(result.data)
      } catch (error) {
        this._log('warn', { event: 'ai_config_load_failed', code: AI_ERROR_CODES.AUTH })
        throw createAiError(AI_ERROR_CODES.AUTH, error)
      } finally {
        this._configPromise = null
      }
    })()
    return this._configPromise
  }

  _assertConfigured() {
    if (!this.enabled) throw createAiError(AI_ERROR_CODES.AUTH)
    if (this.demoMode) return
    if (!this.apiUrl || !this.apiKey || !isHttpsUrl(this.apiUrl)) throw createAiError(AI_ERROR_CODES.AUTH)
  }

  /**
   * Describe how the renderer is running so the UI can label demo mode without
   * exposing the API key or endpoint. Never throws for missing configuration.
   */
  async getRuntimeMode() {
    try {
      await this._ensureConfig()
      const result = {
        ready: true,
        demoMode: this.demoMode,
        configured: this.enabled && (this.demoMode || (Boolean(this.apiKey) && isHttpsUrl(this.apiUrl))),
        demoAudioPath: this.demoMode ? this.demoAudioPath : '',
      }
      return result
    } catch (error) {
      return { ready: false, demoMode: false, configured: false, demoAudioPath: '', code: AI_ERROR_CODES.AUTH }
    }
  }

  _log(level, fields) {
    try {
      const logger = this._logger
      if (logger && typeof logger[level] === 'function') logger[level]('[AI-Rec]', fields)
    } catch (_) {
      // Logging must never change the business result.
    }
  }

  /**
   * Load local listening history, then calculate up to five preference tags.
   * Storage failures degrade to an empty preference and an E-AI-006 marker.
   */
  async getUserPreference() {
    try {
      if (!this._invoker) throw createAiError(AI_ERROR_CODES.STORAGE)
      const result = await this._invoker(AI_CHANNELS.GET_PLAY_HISTORY, { limit: this.historyLimit || 200 })
      if (!result || result.ok !== true || !Array.isArray(result.data)) {
        const code = result && result.code === AI_ERROR_CODES.STORAGE ? result.code : AI_ERROR_CODES.STORAGE
        this._log('warn', { event: 'ai_history_read_failed', code })
        this.historyList = []
        return { empty: true, tags: [], weak: true, error: code }
      }
      this.historyList = normalizeHistory(result.data, this.historyLimit || 200)
      if (!this.historyList.length) {
        this.preferenceTags = []
        return { empty: true, tags: [], weak: true }
      }
      const preference = extractPreferenceTags(this.historyList, { now: this._now() })
      this.preferenceTags = preference.tags
      return preference
    } catch (error) {
      this._log('warn', { event: 'ai_preference_failed', code: AI_ERROR_CODES.STORAGE })
      this.historyList = []
      return { empty: true, tags: [], weak: true, error: AI_ERROR_CODES.STORAGE }
    }
  }

  /**
   * Read persisted tags. Missing/corrupt data is treated as "no tags yet".
   */
  async loadPreferenceLocal() {
    try {
      if (!this._invoker) return []
      const result = await this._invoker(AI_CHANNELS.GET_PREFERENCE)
      let rawTags
      if (Array.isArray(result)) rawTags = result
      else if (result && result.ok === true && result.data) rawTags = result.data.tags
      const tags = normalizeTags(rawTags)
      this.preferenceTags = tags
      return tags
    } catch (error) {
      this._log('warn', { event: 'ai_preference_load_failed', code: AI_ERROR_CODES.STORAGE })
      return []
    }
  }

  /**
   * Persist tags through the main process. Never throws on storage failure.
   */
  async savePreferenceLocal(tags) {
    try {
      if (!this._invoker) return false
      const safeTags = normalizeTags(tags)
      const result = await this._invoker(AI_CHANNELS.SAVE_PREFERENCE, {
        tags: safeTags,
        updatedAt: this._now(),
      })
      return Boolean(result && result.ok === true)
    } catch (error) {
      this._log('warn', { event: 'ai_preference_save_failed', code: AI_ERROR_CODES.STORAGE })
      return false
    }
  }

  /**
   * Request recommendations. Repeated calls while a request is in flight return
   * the exact same Promise, so only one external request is made.
   *
   * @returns {Promise<{success: boolean, data: Array<{songName: string, singer: string}>, msg: string, code: string | null}>}
   */
  getRecommendList(tags, naturalText) {
    if (this.inflight) return this.inflight
    const request = this._runRecommend(tags, naturalText).finally(() => {
      if (this.inflight === request) this.inflight = null
    })
    this.inflight = request
    return request
  }

  async _runRecommend(tags, naturalText) {
    const startedAt = this._now()
    try {
      await this._ensureConfig()
      this._assertConfigured()
      const safeTags = normalizeTags(Array.isArray(tags) ? tags : this.preferenceTags, { maxTags: 5, maxLength: 16 })
      const safeText = sanitizeNaturalText(naturalText)
      let rawText
      if (this.demoMode) {
        const turn = this._demoTurn++
        if (this._demoDelayMs > 0) {
          await new Promise(resolve => this._setTimeout(resolve, this._demoDelayMs))
        }
        rawText = buildDemoRecommendationContent({ tags: safeTags, naturalText: safeText, maxSongs: this.maxSongs, turn })
      } else {
        const prompt = buildRecommendPrompt({ tags: safeTags, naturalText: safeText, maxSongs: this.maxSongs })
        rawText = await this._requestApi(prompt, this.requestTimeout, {
          maxTokens: Math.max(400, this.maxSongs * 90),
        })
      }
      const parsed = parseRecommendedSongs(rawText, { maxSongs: this.maxSongs })
      if (!parsed.ok) throw createAiError(AI_ERROR_CODES.PARSE)
      this._log('info', {
        event: 'ai_recommend_succeeded',
        returned: parsed.songs.length,
        demoMode: this.demoMode,
        durationMs: Math.max(0, this._now() - startedAt),
      })
      return { success: true, data: parsed.songs, msg: 'ok', code: null }
    } catch (error) {
      const code = toErrorCode(error)
      const logFields = {
        event: 'ai_recommend_failed',
        code,
        durationMs: Math.max(0, this._now() - startedAt),
      }
      if (this.demoMode && error && typeof error.message === 'string') {
        // Internal diagnostic only for the local demo provider; never user text.
        logFields.demoError = `${error.name || 'Error'}: ${error.message}`.slice(0, 240)
      }
      this._log('warn', logFields)
      return { success: false, data: [], msg: getAiErrorMessage(code), code }
    }
  }

  _mapHttpStatus(status) {
    if (status === 401 || status === 403) return AI_ERROR_CODES.AUTH
    if (status === 429) return AI_ERROR_CODES.RATE_LIMIT
    if (status === 408) return AI_ERROR_CODES.NETWORK
    if (status >= 500) return AI_ERROR_CODES.SERVICE
    if (status >= 400) return AI_ERROR_CODES.AUTH
    return AI_ERROR_CODES.SERVICE
  }

  /**
   * One HTTP request, no automatic retry. The timeout covers both response
   * headers and body reading. Only the single content string is returned.
   */
  async _requestApi(prompt, timeout, { maxTokens = 640 } = {}) {
    if (!this._fetch) throw createAiError(AI_ERROR_CODES.NETWORK)
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    let timedOut = false
    let timeoutId
    const timeoutPromise = new Promise((_resolve, reject) => {
      timeoutId = this._setTimeout(() => {
        timedOut = true
        try { controller?.abort() } catch (_) {}
        reject(createAiError(AI_ERROR_CODES.NETWORK))
      }, timeout)
    })
    try {
      const request = this._fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
          max_tokens: maxTokens,
        }),
        signal: controller?.signal,
      })
      const response = await Promise.race([request, timeoutPromise])
      if (!response || typeof response !== 'object') throw createAiError(AI_ERROR_CODES.PARSE)
      if (!response.ok) throw createAiError(this._mapHttpStatus(Number(response.status)))
      let rawBody
      try {
        rawBody = await Promise.race([response.text(), timeoutPromise])
      } catch (error) {
        if (timedOut || (error && error.name === 'AiRecommendError')) throw error
        throw createAiError(AI_ERROR_CODES.NETWORK, error)
      }
      let envelope
      try {
        envelope = JSON.parse(rawBody)
      } catch (error) {
        throw createAiError(AI_ERROR_CODES.PARSE, error)
      }
      const content = envelope?.choices?.[0]?.message?.content
      if (typeof content !== 'string' || !content.trim()) throw createAiError(AI_ERROR_CODES.PARSE)
      return content
    } catch (error) {
      if (timedOut) throw createAiError(AI_ERROR_CODES.NETWORK, error)
      if (error && typeof error.code === 'string' && error.name === 'AiRecommendError') throw error
      if (error && error.name === 'AbortError') throw createAiError(AI_ERROR_CODES.NETWORK, error)
      if (error && error.name === 'AiRecommendError') throw error
      throw createAiError(AI_ERROR_CODES.NETWORK, error)
    } finally {
      this._clearTimeout(timeoutId)
    }
  }

  /**
   * Generate a plain-text description (<= 200 characters) with a seven-day
   * in-memory cache. Set forceRefresh to bypass a cached item.
   */
  async aiSongDesc(songName, singer, options = {}) {
    const safeName = normalizeInlineText(songName, 100)
    const safeSinger = normalizeInlineText(singer, 80)
    if (!safeName || !safeSinger) {
      return { success: false, content: '', code: AI_ERROR_CODES.PARSE, msg: getAiErrorMessage(AI_ERROR_CODES.PARSE) }
    }
    const key = `${safeName}｜${safeSinger}`
    const forceRefresh = options.forceRefresh === true
    try {
      const now = this._now()
      const cached = this.descCache.get(key)
      if (!forceRefresh && cached && now - cached.createdAt < this._descCacheTtl && now >= cached.createdAt) {
        return { success: true, content: cached.content, code: null, msg: 'ok', cached: true }
      }
      if (cached) this.descCache.delete(key)
      await this._ensureConfig()
      this._assertConfigured()
      let rawText
      if (this.demoMode) {
        if (this._demoDelayMs > 0) {
          await new Promise(resolve => this._setTimeout(resolve, this._demoDelayMs))
        }
        rawText = getDemoDescription(safeName, safeSinger)
      } else {
        const prompt = buildDescriptionPrompt(safeName, safeSinger)
        rawText = await this._requestApi(prompt, this.requestTimeout, { maxTokens: 360 })
      }
      const content = cleanDescription(rawText)
      if (!content) throw createAiError(AI_ERROR_CODES.PARSE)
      this.descCache.set(key, { content, createdAt: now })
      return { success: true, content, code: null, msg: 'ok', cached: false }
    } catch (error) {
      const code = toErrorCode(error)
      this._log('warn', { event: 'ai_description_failed', code })
      return { success: false, content: '', code, msg: getAiErrorMessage(code), cached: false }
    }
  }
}

module.exports = {
  AiRecommend,
  AI_ERROR_CODES,
  AI_ERROR_MESSAGES: Object.freeze({
    'E-AI-001': getAiErrorMessage('E-AI-001'),
    'E-AI-002': getAiErrorMessage('E-AI-002'),
    'E-AI-003': getAiErrorMessage('E-AI-003'),
    'E-AI-004': getAiErrorMessage('E-AI-004'),
    'E-AI-005': getAiErrorMessage('E-AI-005'),
    'E-AI-006': getAiErrorMessage('E-AI-006'),
  }),
  DEFAULT_TIMEOUT_MS,
  DESCRIPTION_CACHE_TTL_MS,
  getAiErrorMessage,
}
