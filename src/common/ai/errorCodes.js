/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

/**
 * Stable error codes shared by the AI business class and the renderer UI.
 * Keep this table independent from Electron so it can be unit-tested in Node.
 */
const AI_ERROR_CODES = Object.freeze({
  NETWORK: 'E-AI-001',
  AUTH: 'E-AI-002',
  RATE_LIMIT: 'E-AI-003',
  SERVICE: 'E-AI-004',
  PARSE: 'E-AI-005',
  STORAGE: 'E-AI-006',
})

const AI_ERROR_MESSAGES = Object.freeze({
  [AI_ERROR_CODES.NETWORK]: '网络连接异常，请检查网络后重试',
  [AI_ERROR_CODES.AUTH]: 'API 配置无效，请检查密钥设置',
  [AI_ERROR_CODES.RATE_LIMIT]: '请求过于频繁，请稍后再试',
  [AI_ERROR_CODES.SERVICE]: 'AI 服务暂时不可用，请稍后重试',
  [AI_ERROR_CODES.PARSE]: 'AI 返回内容无法识别，请稍后重试',
  [AI_ERROR_CODES.STORAGE]: '本地数据保存失败，本次偏好不会被记住',
})

const AI_ERROR_CODE_SET = new Set(Object.values(AI_ERROR_CODES))

function getAiErrorMessage(code) {
  return AI_ERROR_MESSAGES[code] ?? AI_ERROR_MESSAGES[AI_ERROR_CODES.SERVICE]
}

function isAiErrorCode(code) {
  return typeof code === 'string' && AI_ERROR_CODE_SET.has(code)
}

function createAiError(code, cause) {
  const error = new Error(getAiErrorMessage(code))
  error.name = 'AiRecommendError'
  error.code = code
  if (cause !== undefined) error.cause = cause
  return error
}

function toErrorCode(error) {
  if (error && isAiErrorCode(error.code)) return error.code
  return AI_ERROR_CODES.SERVICE
}

module.exports = {
  AI_ERROR_CODES,
  AI_ERROR_MESSAGES,
  createAiError,
  getAiErrorMessage,
  isAiErrorCode,
  toErrorCode,
}
