/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

const { AI_CHANNELS } = require('../../common/ai/channels.js')
const { AI_ERROR_CODES, getAiErrorMessage } = require('../../common/ai/errorCodes.js')

const registeredIpcMain = new WeakSet()

function storageFailure() {
  return { ok: false, code: AI_ERROR_CODES.STORAGE, msg: getAiErrorMessage(AI_ERROR_CODES.STORAGE) }
}

/**
 * Register the five local AI channels. `ipcMain` and `store` are injected so
 * this file can be verified in Node without starting Electron.
 */
function registerAiHandlers({ ipcMain, store }) {
  if (!ipcMain || typeof ipcMain.handle !== 'function') throw new Error('ipcMain.handle is required')
  if (!store) throw new Error('AI store is required')
  if (registeredIpcMain.has(ipcMain)) return
  registeredIpcMain.add(ipcMain)

  ipcMain.handle(AI_CHANNELS.GET_PLAY_HISTORY, async(_event, params) => {
    try {
      const limit = typeof params === 'number' ? params : params && params.limit
      return { ok: true, data: store.readHistory(limit) }
    } catch (_) {
      return { ...storageFailure(), data: [] }
    }
  })

  ipcMain.handle(AI_CHANNELS.SAVE_PREFERENCE, async(_event, params) => {
    try {
      return store.savePreference(params)
    } catch (_) {
      return storageFailure()
    }
  })

  ipcMain.handle(AI_CHANNELS.GET_PREFERENCE, async() => {
    try {
      return { ok: true, data: store.getPreference() }
    } catch (_) {
      return { ...storageFailure(), data: { version: 1, tags: [], updatedAt: 0 } }
    }
  })

  ipcMain.handle(AI_CHANNELS.GET_CONFIG, async() => {
    try {
      return { ok: true, data: store.getConfig() }
    } catch (_) {
      return { ...storageFailure(), data: null }
    }
  })

  ipcMain.handle(AI_CHANNELS.RECORD_HISTORY, async(_event, record) => {
    try {
      return store.appendHistory(record)
    } catch (_) {
      return storageFailure()
    }
  })
}

module.exports = {
  registerAiHandlers,
  storageFailure,
}
