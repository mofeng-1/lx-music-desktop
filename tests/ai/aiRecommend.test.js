'use strict'

const { describe, test } = require('node:test')
const assert = require('node:assert/strict')
const { AiRecommend } = require('../../src/common/aiRecommend.js')
const { AI_CHANNELS } = require('../../src/common/ai/channels.js')
const {
  AI_ERROR_CODES,
  getAiErrorMessage,
  toErrorCode,
} = require('../../src/common/ai/errorCodes.js')

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0)
const BASE_CONFIG = {
  enabled: true,
  demoMode: false,
  apiUrl: 'https://api.example.test/v1/chat/completions',
  apiKey: 'sk-test-SECRET-123',
  model: 'music-model',
  timeout: 8000,
  maxSongs: 10,
  historyLimit: 200,
}

function envelope(content, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async() => JSON.stringify({ choices: [{ message: { content } }] }),
  }
}

function historyRecord(overrides = {}) {
  return {
    song: { id: 'h1', name: '晴天', singer: '周杰伦', album: '叶惠美', duration: 200, genre: ['华语'] },
    playTime: NOW,
    playDuration: 200,
    isSkip: false,
    ...overrides,
  }
}

function createHarness(options = {}) {
  const calls = { invocations: [], fetches: [], logs: [] }
  const config = { ...BASE_CONFIG, ...(options.config || {}) }
  const invoker = options.invoker || (async(channel, params) => {
    calls.invocations.push({ channel, params })
    switch (channel) {
      case AI_CHANNELS.GET_CONFIG: return { ok: true, data: config }
      case AI_CHANNELS.GET_PLAY_HISTORY: return options.historyResult ?? { ok: true, data: [] }
      case AI_CHANNELS.SAVE_PREFERENCE: return { ok: true, msg: 'ok' }
      case AI_CHANNELS.GET_PREFERENCE: return { ok: true, data: { version: 1, tags: [], updatedAt: 0 } }
      case AI_CHANNELS.RECORD_HISTORY: return { ok: true }
      default: return { ok: false }
    }
  })
  const fetchImpl = async(url, init) => {
    const body = JSON.parse(init.body)
    calls.fetches.push({ url, init, body })
    if (options.fetch) return options.fetch({ url, init, body, calls })
    return envelope('[{"songName":"晴天","singer":"周杰伦"}]')
  }
  const logger = {
    info: (...args) => calls.logs.push(['info', ...args]),
    warn: (...args) => calls.logs.push(['warn', ...args]),
    error: (...args) => calls.logs.push(['error', ...args]),
  }
  const constructorOptions = {
    invoker,
    fetchImpl,
    now: options.now || (() => NOW),
    logger,
  }
  if (options.config !== null) constructorOptions.config = config
  if (options.requestTimeout !== undefined) constructorOptions.requestTimeout = options.requestTimeout
  if (options.maxSongs !== undefined) constructorOptions.maxSongs = options.maxSongs
  if (options.descCacheTtl !== undefined) constructorOptions.descCacheTtl = options.descCacheTtl
  if (options.demoDelayMs !== undefined) constructorOptions.demoDelayMs = options.demoDelayMs
  const ai = new AiRecommend(constructorOptions)
  return { ai, calls, config }
}

describe('错误码与基础契约（SDS 6.5）', () => {
  test('六个错误码与固定用户提示一一对应', () => {
    assert.deepEqual(AI_ERROR_CODES, {
      NETWORK: 'E-AI-001',
      AUTH: 'E-AI-002',
      RATE_LIMIT: 'E-AI-003',
      SERVICE: 'E-AI-004',
      PARSE: 'E-AI-005',
      STORAGE: 'E-AI-006',
    })
    assert.equal(getAiErrorMessage('E-AI-001'), '网络连接异常，请检查网络后重试')
    assert.equal(getAiErrorMessage('E-AI-002'), 'API 配置无效，请检查密钥设置')
    assert.equal(getAiErrorMessage('E-AI-003'), '请求过于频繁，请稍后再试')
    assert.equal(getAiErrorMessage('E-AI-004'), 'AI 服务暂时不可用，请稍后重试')
    assert.equal(getAiErrorMessage('E-AI-005'), 'AI 返回内容无法识别，请稍后重试')
    assert.equal(getAiErrorMessage('E-AI-006'), '本地数据保存失败，本次偏好不会被记住')
  })

  test('未知错误映射到 E-AI-004，已识别错误码保持原值', () => {
    assert.equal(toErrorCode(new Error('boom')), 'E-AI-004')
    assert.equal(toErrorCode({ code: 'E-AI-003' }), 'E-AI-003')
    assert.equal(getAiErrorMessage('UNKNOWN'), getAiErrorMessage('E-AI-004'))
  })
})

describe('推荐请求、解析与并发（AI-003、AI-006、AI-008）', () => {
  test('成功请求使用 POST、Bearer 密钥与配置的模型，只发送标签和用户描述', async() => {
    const { ai, calls } = createHarness({
      fetch: () => envelope('[{"songName":"晴天","singer":"周杰伦"},{"songName":"稻香","singer":"周杰伦"}]'),
    })
    const result = await ai.getRecommendList(
      ['轻音乐', '古风', '轻音乐', '', 'x'.repeat(25)],
      '深夜\u0000听```歌',
    )
    assert.deepEqual(result, {
      success: true,
      data: [
        { songName: '晴天', singer: '周杰伦' },
        { songName: '稻香', singer: '周杰伦' },
      ],
      msg: 'ok',
      code: null,
    })
    assert.equal(calls.fetches.length, 1)
    const request = calls.fetches[0]
    assert.equal(request.url, BASE_CONFIG.apiUrl)
    assert.equal(request.init.method, 'POST')
    assert.equal(request.init.headers.Authorization, `Bearer ${BASE_CONFIG.apiKey}`)
    assert.equal(request.init.headers['Content-Type'], 'application/json')
    assert.equal(request.body.model, 'music-model')
    assert.equal(request.body.messages[0].role, 'user')
    assert.equal(request.body.messages[0].content.includes('偏好标签（JSON 数据）：["轻音乐","古风","xxxxxxxxxxxxxxxx"]'), true)
    assert.equal(request.body.messages[0].content.includes('"深夜 听 歌"'), true)
    assert.equal(request.init.body.includes(BASE_CONFIG.apiKey), false)
    assert.equal(Object.keys(request.body).sort().join(','), 'max_tokens,messages,model,temperature')
  })

  test('模型返回的非法项与多余字段在业务结果中被清洗，并受 maxSongs 限制', async() => {
    const content = JSON.stringify([
      { songName: '晴天', singer: '周杰伦', url: 'https://evil.test/x.js', extra: true },
      { songName: '晴天', singer: '周杰伦' },
      { songName: '', singer: '空歌名' },
      { songName: '稻香', singer: '周杰伦' },
      { songName: '七里香', singer: '周杰伦' },
    ])
    const { ai } = createHarness({ config: { maxSongs: 2 }, fetch: () => envelope(content) })
    const result = await ai.getRecommendList(['周杰伦'], '')
    assert.equal(result.success, true)
    assert.deepEqual(result.data, [
      { songName: '晴天', singer: '周杰伦' },
      { songName: '稻香', singer: '周杰伦' },
    ])
    assert.deepEqual(Object.keys(result.data[0]), ['songName', 'singer'])
  })

  test('配置中的 maxSongs 被规范化到 1—20，缺省提示词请求 10 首', async() => {
    const { ai, calls } = createHarness({
      config: { maxSongs: 999 },
      fetch: () => envelope(JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ songName: `歌${i}`, singer: `手${i}` })))),
    })
    const result = await ai.getRecommendList([], '')
    assert.equal(result.data.length, 20)
    assert.match(calls.fetches[0].body.messages[0].content, /最多 20 首/)

    const second = createHarness({ config: { maxSongs: 0 } })
    await second.ai.getRecommendList([], '')
    assert.match(second.calls.fetches[0].body.messages[0].content, /最多 1 首/)
  })

  test('从 IPC get-ai-config 读取配置后发起请求', async() => {
    const { ai, calls } = createHarness({ config: null })
    const result = await ai.getRecommendList(['民谣'], '')
    assert.equal(result.success, true)
    assert.equal(calls.invocations[0].channel, 'get-ai-config')
    assert.equal(calls.fetches.length, 1)
  })

  test('配置读取失败按 E-AI-002 降级且不发网络请求', async() => {
    const { ai, calls } = createHarness({
      config: null,
      invoker: async() => ({ ok: false, code: 'E-AI-006' }),
    })
    const result = await ai.getRecommendList(['民谣'], '')
    assert.equal(result.success, false)
    assert.equal(result.code, 'E-AI-002')
    assert.deepEqual(result.data, [])
    assert.equal(calls.fetches.length, 0)
  })

  test('密钥为空或接口地址不是 https 时按 E-AI-002 拒绝发送', async() => {
    for (const config of [{ apiKey: '' }, { apiUrl: 'http://api.example.test/v1' }, { apiUrl: 'not a url' }]) {
      const { ai, calls } = createHarness({ config })
      const result = await ai.getRecommendList(['民谣'], '')
      assert.equal(result.code, 'E-AI-002')
      assert.equal(calls.fetches.length, 0)
    }
  })

  test('enabled=false 时配置失效并不发送请求', async() => {
    const { ai, calls } = createHarness({ config: { enabled: false } })
    const result = await ai.getRecommendList(['民谣'], '')
    assert.equal(result.code, 'E-AI-002')
    assert.equal(calls.fetches.length, 0)
  })

  test('HTTP 状态码映射到对应错误码，所有失败都返回空数组且只请求一次', async t => {
    const cases = [
      [401, 'E-AI-002'],
      [403, 'E-AI-002'],
      [400, 'E-AI-002'],
      [404, 'E-AI-002'],
      [408, 'E-AI-001'],
      [429, 'E-AI-003'],
      [500, 'E-AI-004'],
      [503, 'E-AI-004'],
    ]
    for (const [status, code] of cases) {
      await t.test(`HTTP ${status} → ${code}`, async() => {
        const { ai, calls } = createHarness({ fetch: () => envelope('ignored', status) })
        const result = await ai.getRecommendList([], '')
        assert.deepEqual(result, {
          success: false,
          data: [],
          msg: getAiErrorMessage(code),
          code,
        })
        assert.equal(calls.fetches.length, 1)
      })
    }
  })

  test('网络异常映射到 E-AI-001，不重试', async() => {
    const { ai, calls } = createHarness({
      fetch: async() => { throw new TypeError('fetch failed') },
    })
    const result = await ai.getRecommendList([], '')
    assert.equal(result.code, 'E-AI-001')
    assert.equal(result.msg, getAiErrorMessage('E-AI-001'))
    assert.equal(calls.fetches.length, 1)
  })

  test('8 秒请求超时：测试注入 30ms，超时后中止信号并置空 inflight', async() => {
    let capturedSignal
    const { ai } = createHarness({
      requestTimeout: 30,
      fetch: ({ init }) => {
        capturedSignal = init.signal
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        })
      },
    })
    const started = Date.now()
    const result = await ai.getRecommendList([], '')
    const elapsed = Date.now() - started
    assert.equal(result.code, 'E-AI-001')
    assert.equal(result.success, false)
    assert.ok(elapsed >= 20 && elapsed < 1000, `unexpected elapsed ${elapsed}ms`)
    assert.equal(capturedSignal.aborted, true)
    assert.equal(ai.inflight, null)
  })

  test('即使 fetch 不响应 abort，超时 Promise 仍返回 E-AI-001', async() => {
    const { ai } = createHarness({ requestTimeout: 25, fetch: () => new Promise(() => {}) })
    const result = await ai.getRecommendList([], '')
    assert.equal(result.code, 'E-AI-001')
    assert.equal(ai.inflight, null)
  })

  test('200 响应体不是 JSON、缺少 content 或 content 为空均映射到 E-AI-005', async t => {
    const responses = [
      { ok: true, status: 200, text: async() => 'not json' },
      { ok: true, status: 200, text: async() => JSON.stringify({ choices: [] }) },
      { ok: true, status: 200, text: async() => JSON.stringify({ choices: [{ message: { content: '   ' } }] }) },
      { ok: true, status: 200, text: async() => JSON.stringify({ choices: [{ message: { content: ['x'] } }] }) },
    ]
    for (const [index, response] of responses.entries()) {
      await t.test(`response #${index + 1}`, async() => {
        const { ai } = createHarness({ fetch: () => response })
        const result = await ai.getRecommendList([], '')
        assert.equal(result.code, 'E-AI-005')
        assert.equal(result.success, false)
      })
    }
  })

  test('读取响应体时的网络错误映射到 E-AI-001', async() => {
    const { ai } = createHarness({
      fetch: () => ({ ok: true, status: 200, text: async() => { throw new TypeError('socket closed') } }),
    })
    assert.equal((await ai.getRecommendList([], '')).code, 'E-AI-001')
  })

  test('模型返回非 JSON 或非数组结构时返回 E-AI-005', async() => {
    for (const content of ['抱歉，我无法推荐', '{"songName":"不是数组"}']) {
      const { ai } = createHarness({ fetch: () => envelope(content) })
      const result = await ai.getRecommendList([], '')
      assert.equal(result.code, 'E-AI-005')
      assert.deepEqual(result.data, [])
    }
  })

  test('合法 JSON 数组但字段全部非法时按空结果 success=true、data=[] 处理', async() => {
    const { ai } = createHarness({ fetch: () => envelope('[{"title":"字段名错误"},{"songName":null}]') })
    assert.deepEqual(await ai.getRecommendList([], ''), {
      success: true,
      data: [],
      msg: 'ok',
      code: null,
    })
  })

  test('模型合法返回空数组时 success=true、data=[]，按空结果而非错误处理', async() => {
    const { ai } = createHarness({ fetch: () => envelope('```json\n[]\n```') })
    assert.deepEqual(await ai.getRecommendList([], ''), {
      success: true,
      data: [],
      msg: 'ok',
      code: null,
    })
  })

  test('并发调用返回同一个 Promise，只发一次请求，settle 后释放锁', async() => {
    let release
    const gate = new Promise(resolve => { release = resolve })
    let count = 0
    const { ai, calls } = createHarness({
      fetch: async() => {
        count++
        await gate
        return envelope(`[{"songName":"歌曲${count}","singer":"歌手"}]`)
      },
    })
    const first = ai.getRecommendList([], '第一次')
    const second = ai.getRecommendList([], '第二次')
    assert.strictEqual(first, second)
    assert.strictEqual(ai.inflight, first)
    release()
    const [a, b] = await Promise.all([first, second])
    assert.deepEqual(a, b)
    assert.equal(a.data[0].songName, '歌曲1')
    assert.equal(count, 1)
    assert.equal(calls.fetches.length, 1)
    assert.equal(ai.inflight, null)
    const third = await ai.getRecommendList([], '第三次')
    assert.equal(third.data[0].songName, '歌曲2')
    assert.equal(count, 2)
  })

  test('inflight 在失败后也会释放，下一次调用可重新请求', async() => {
    let count = 0
    const { ai } = createHarness({
      fetch: async() => {
        count++
        if (count === 1) throw new Error('offline')
        return envelope('[{"songName":"恢复","singer":"歌手"}]')
      },
    })
    assert.equal((await ai.getRecommendList([], '')).code, 'E-AI-001')
    assert.equal(ai.inflight, null)
    const recovered = await ai.getRecommendList([], '')
    assert.equal(recovered.success, true)
    assert.equal(recovered.data[0].songName, '恢复')
    assert.equal(count, 2)
  })

  test('日志仅记录事件、数量、耗时与错误码，不泄露密钥、用户原文和歌名', async() => {
    const secretText = '深夜私人心情-不应出现在日志'
    const { ai, calls } = createHarness({
      fetch: ({ calls: local }) => {
        if (local.fetches.length === 1) return envelope('[{"songName":"私密歌名","singer":"私密歌手"}]')
        return envelope('not json')
      },
    })
    await ai.getRecommendList(['私密偏好'], secretText)
    await ai.getRecommendList(['私密偏好'], secretText)
    const serialized = JSON.stringify(calls.logs)
    for (const forbidden of [BASE_CONFIG.apiKey, secretText, '私密偏好', '私密歌名', '私密歌手']) {
      assert.equal(serialized.includes(forbidden), false, `log leaked ${forbidden}`)
    }
    assert.equal(calls.logs.some(entry => entry[2].event === 'ai_recommend_succeeded'), true)
    assert.equal(calls.logs.some(entry => entry[2].event === 'ai_recommend_failed' && entry[2].code === 'E-AI-005'), true)
  })
})

describe('听歌偏好与本地偏好 IPC（AI-001、AI-002、A-06）', () => {
  test('空历史返回 empty=true 且不发起网络请求', async() => {
    const { ai, calls } = createHarness({ historyResult: { ok: true, data: [] } })
    assert.deepEqual(await ai.getUserPreference(), { empty: true, tags: [], weak: true })
    assert.equal(calls.invocations[0].channel, 'get-play-history')
    assert.deepEqual(calls.invocations[0].params, { limit: 200 })
    assert.equal(calls.fetches.length, 0)
    assert.deepEqual(ai.historyList, [])
    assert.deepEqual(ai.preferenceTags, [])
  })

  test('历史少于 5 条时 weak=true，按权重生成标签并缓存到实例', async() => {
    const history = [
      historyRecord({ song: { id: '1', name: '晴天', singer: '周杰伦', album: '', duration: 200, genre: ['华语', '流行'] } }),
      historyRecord({ song: { id: '2', name: '青花瓷', singer: '周杰伦', album: '', duration: 200, genre: ['华语', '古风'] } }),
    ]
    const { ai, calls } = createHarness({ historyResult: { ok: true, data: history } })
    const result = await ai.getUserPreference()
    assert.equal(result.empty, false)
    assert.equal(result.weak, true)
    assert.deepEqual(result.tags, ['华语', '流行', '古风', '周杰伦'])
    assert.deepEqual(ai.preferenceTags, result.tags)
    assert.equal(ai.historyList.length, 2)
    assert.equal(calls.fetches.length, 0)
  })

  test('读取历史失败返回 E-AI-006 降级结果，不抛出异常', async() => {
    const { ai } = createHarness({ historyResult: { ok: false, data: [], code: 'E-AI-006' } })
    const result = await ai.getUserPreference()
    assert.deepEqual(result, { empty: true, tags: [], weak: true, error: 'E-AI-006' })
  })

  test('IPC invoker 抛异常时 getUserPreference 也不向界面抛出', async() => {
    const { ai } = createHarness({ invoker: async() => { throw new Error('ipc disconnected') } })
    const result = await ai.getUserPreference()
    assert.equal(result.empty, true)
    assert.equal(result.error, 'E-AI-006')
  })

  test('savePreferenceLocal 成功时经 IPC 发送规范化标签与时间戳', async() => {
    const { ai, calls } = createHarness()
    const saved = await ai.savePreferenceLocal(['轻音乐', '轻音乐', '', 'a'.repeat(30), '二', '三', '四', '五'])
    assert.equal(saved, true)
    assert.deepEqual(calls.invocations[0], {
      channel: 'save-ai-preference',
      params: {
        tags: ['轻音乐', 'aaaaaaaaaaaaaaaa', '二', '三', '四'],
        updatedAt: NOW,
      },
    })
  })

  test('savePreferenceLocal 在 IPC 返回失败或抛异常时返回 false 而不抛出', async() => {
    for (const invoker of [
      async() => ({ ok: false, code: 'E-AI-006' }),
      async() => { throw new Error('disk full') },
    ]) {
      const { ai } = createHarness({ invoker })
      assert.equal(await ai.savePreferenceLocal(['民谣']), false)
    }
    const { ai } = createHarness({ config: null, invoker: undefined })
    assert.equal(await ai.savePreferenceLocal(['民谣']), true)
  })

  test('loadPreferenceLocal 返回清洗后的标签；无记录或异常返回空数组', async() => {
    for (const [response, expected] of [
      [{ ok: true, data: { tags: ['古风', '古风', '', 'a'.repeat(30), '二', '三', '四', '五'] } }, ['古风', 'aaaaaaaaaaaaaaaa', '二', '三', '四']],
      [{ ok: false, data: null }, []],
      [['民谣', '民谣', 'x'.repeat(20)], ['民谣', 'xxxxxxxxxxxxxxxx']],
    ]) {
      const { ai } = createHarness({ invoker: async() => response })
      assert.deepEqual(await ai.loadPreferenceLocal(), expected)
      assert.deepEqual(ai.preferenceTags, expected)
    }
    const { ai } = createHarness({ invoker: async() => { throw new Error('corrupt') } })
    assert.deepEqual(await ai.loadPreferenceLocal(), [])
  })
})

describe('歌曲简介生成与 7 天缓存（AI-005）', () => {
  test('首次生成清洗并截断至 200 字，第二次命中缓存不再请求，强制刷新才重新请求', async() => {
    let clock = NOW
    let count = 0
    const { ai, calls } = createHarness({
      now: () => clock,
      fetch: () => {
        count++
        return count === 1 ? envelope('简介： “第一行\n第二行”\n```') : envelope(`第 ${count} 次生成`)
      },
    })
    const first = await ai.aiSongDesc('晴天', '周杰伦')
    assert.deepEqual(first, { success: true, content: '第一行 第二行', code: null, msg: 'ok', cached: false })
    assert.equal(calls.fetches.length, 1)
    assert.match(calls.fetches[0].body.messages[0].content, /不要编造专辑销量、榜单名次/)
    assert.equal(calls.fetches[0].body.max_tokens, 360)
    clock = NOW + 1000
    const second = await ai.aiSongDesc('晴天', '周杰伦')
    assert.equal(second.content, '第一行 第二行')
    assert.equal(second.cached, true)
    assert.equal(calls.fetches.length, 1)
    const forced = await ai.aiSongDesc('晴天', '周杰伦', { forceRefresh: true })
    assert.equal(forced.content, '第 2 次生成')
    assert.equal(forced.cached, false)
    assert.equal(calls.fetches.length, 2)
  })

  test('缓存键由歌名与歌手共同决定，不同歌手不串缓存', async() => {
    const { ai } = createHarness()
    await ai.aiSongDesc('晴天', '周杰伦')
    await ai.aiSongDesc('晴天', '翻唱歌手')
    assert.equal(ai.descCache.size, 2)
    assert.equal(ai.descCache.has('晴天｜周杰伦'), true)
    assert.equal(ai.descCache.has('晴天｜翻唱歌手'), true)
  })

  test('缓存超过 7 天过期并重新请求', async() => {
    let clock = NOW
    let count = 0
    const { ai, calls } = createHarness({
      now: () => clock,
      fetch: () => envelope(`版本${++count}`),
    })
    await ai.aiSongDesc('夜曲', '周杰伦')
    clock = NOW + 7 * 24 * 60 * 60 * 1000
    const refreshed = await ai.aiSongDesc('夜曲', '周杰伦')
    assert.equal(refreshed.cached, false)
    assert.equal(refreshed.content, '版本2')
    assert.equal(calls.fetches.length, 2)
  })

  test('简介结果超过 200 字符时按码点截断', async() => {
    const { ai } = createHarness({ fetch: () => envelope('心'.repeat(260)) })
    const result = await ai.aiSongDesc('歌', '手')
    assert.equal(result.success, true)
    assert.equal(Array.from(result.content).length, 200)
  })

  test('简介请求失败返回对应错误码和空内容，不写入缓存', async() => {
    const { ai } = createHarness({ fetch: () => envelope('error', 500) })
    const result = await ai.aiSongDesc('歌', '手')
    assert.deepEqual(result, {
      success: false,
      content: '',
      code: 'E-AI-004',
      msg: getAiErrorMessage('E-AI-004'),
      cached: false,
    })
    assert.equal(ai.descCache.size, 0)
  })

  test('清洗后内容为空按 E-AI-005 失败', async() => {
    const { ai } = createHarness({ fetch: () => envelope('```text\n   \n```') })
    assert.equal((await ai.aiSongDesc('歌', '手')).code, 'E-AI-005')
  })

  test('歌名或歌手为空时直接失败且不发请求', async() => {
    const { ai, calls } = createHarness()
    for (const [name, singer] of [['', '歌手'], ['歌名', ''], [null, null]]) {
      const result = await ai.aiSongDesc(name, singer)
      assert.equal(result.success, false)
      assert.equal(result.code, 'E-AI-005')
    }
    assert.equal(calls.fetches.length, 0)
  })

  test('简介生成期间不写密钥、歌名或正文到日志', async() => {
    const { ai, calls } = createHarness({ fetch: () => envelope('一段不应进入日志的正文') })
    await ai.aiSongDesc('不应进入日志的歌名', '歌手')
    const serialized = JSON.stringify(calls.logs)
    assert.equal(serialized.includes(BASE_CONFIG.apiKey), false)
    assert.equal(serialized.includes('不应进入日志的正文'), false)
    assert.equal(serialized.includes('不应进入日志的歌名'), false)
  })
})

describe('离线演示模式（仅当配置显式 demoMode=true）', () => {
  test('getRuntimeMode 准确区分未配置、已配置真实服务与本地演示模式', async() => {
    const real = createHarness({ config: { apiKey: '', apiUrl: '' } })
    assert.deepEqual(await real.ai.getRuntimeMode(), { ready: true, demoMode: false, configured: false, demoAudioPath: '' })
    const demo = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '' } })
    assert.deepEqual(await demo.ai.getRuntimeMode(), { ready: true, demoMode: true, configured: true, demoAudioPath: '' })
    const broken = createHarness({ config: null, invoker: async() => ({ ok: false }) })
    assert.deepEqual(await broken.ai.getRuntimeMode(), { ready: false, demoMode: false, configured: false, demoAudioPath: '', code: 'E-AI-002' })
  })

  test('演示模式无需密钥或 HTTPS，不发起 fetch，也能按深夜轻音乐返回合法列表', async() => {
    const { ai, calls } = createHarness({
      config: { demoMode: true, apiKey: '', apiUrl: '', maxSongs: 10 },
      demoDelayMs: 0,
    })
    const result = await ai.getRecommendList([], '推荐适合深夜听的轻音乐')
    assert.equal(result.success, true)
    assert.equal(result.code, null)
    assert.ok(result.data.length > 0 && result.data.length <= 10)
    assert.ok(result.data.every(song => Object.keys(song).join(',') === 'songName,singer'))
    assert.ok(result.data.slice(0, 3).some(song => ['River Flows in You', 'Kiss the Rain', '夜的钢琴曲五', '城南花已开'].includes(song.songName)))
    assert.equal(calls.fetches.length, 0)
    assert.equal(calls.logs.some(entry => entry[2].event === 'ai_recommend_succeeded' && entry[2].demoMode === true), true)
  })

  test('演示模式按通勤/轻快/华语与专注/学习/纯音乐分别给出相关示例', async() => {
    const commute = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '' }, demoDelayMs: 0 })
    const pop = await commute.ai.getRecommendList([], '来一些适合通勤的轻快华语歌曲')
    assert.equal(pop.success, true)
    assert.ok(pop.data.some(song => ['周杰伦', '田馥甄', '朴树', '买辣椒也用券', '苏打绿'].includes(song.singer)))

    const focus = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '' }, demoDelayMs: 0 })
    const instrumental = await focus.ai.getRecommendList([], '推荐适合专注学习的纯音乐')
    assert.equal(instrumental.success, true)
    const vocalTitles = new Set(['晴天', '稻香', '七里香', '小幸运', '起风了', '平凡之路', '后来'])
    assert.ok(instrumental.data.length > 0)
    assert.equal(instrumental.data.some(song => vocalTitles.has(song.songName)), false)
  })

  test('演示模式仍受 maxSongs 限制并只输出两个白名单字段', async() => {
    const { ai } = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '', maxSongs: 2 }, demoDelayMs: 0 })
    const result = await ai.getRecommendList([], '适合深夜安静聆听的轻音乐')
    assert.equal(result.success, true)
    assert.equal(result.data.length, 2)
    result.data.forEach(song => {
      assert.deepEqual(Object.keys(song), ['songName', 'singer'])
      assert.equal(typeof song.songName, 'string')
      assert.equal(typeof song.singer, 'string')
    })
  })

  test('演示模式“换一批”轮换候选池；指定偏好歌手时优先返回该歌手示例', async() => {
    const { ai } = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '' }, demoDelayMs: 0 })
    const first = await ai.getRecommendList([], '推荐适合深夜听的轻音乐')
    const second = await ai.getRecommendList([], '推荐适合深夜听的轻音乐')
    assert.notDeepEqual(first.data, second.data)
    assert.notEqual(first.data[0].songName, second.data[0].songName)

    const tagged = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '' }, demoDelayMs: 0 })
    const result = await tagged.ai.getRecommendList(['民谣', '周杰伦'], '')
    assert.equal(result.success, true)
    assert.equal(result.data[0].singer, '周杰伦')
  })

  test('演示模式无匹配关键词时返回默认精选混排；关闭 enabled 仍遵守配置失效', async() => {
    const fallback = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '' }, demoDelayMs: 0 })
    const result = await fallback.ai.getRecommendList([], '随便来点好听的')
    assert.equal(result.success, true)
    assert.equal(result.data[0].songName, '晴天')
    assert.ok(result.data.some(song => song.songName === 'Counting Stars'))

    const disabled = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '', enabled: false }, demoDelayMs: 0 })
    const denied = await disabled.ai.getRecommendList([], '推荐适合深夜听的轻音乐')
    assert.equal(denied.success, false)
    assert.equal(denied.code, 'E-AI-002')
    assert.equal(disabled.calls.fetches.length, 0)
  })

  test('演示歌曲心得透明标注为本地示例，按同一 7 天缓存工作且不发起 fetch', async() => {
    let clock = NOW
    const { ai, calls } = createHarness({
      config: { demoMode: true, apiKey: '', apiUrl: '' },
      demoDelayMs: 0,
      now: () => clock,
    })
    const first = await ai.aiSongDesc('晴天', '周杰伦')
    assert.equal(first.success, true)
    assert.equal(first.cached, false)
    assert.ok(Array.from(first.content).length <= 200)
    assert.match(first.content, /本地示例文案|本地示例/)
    clock = NOW + 1000
    const second = await ai.aiSongDesc('晴天', '周杰伦')
    assert.equal(second.cached, true)
    assert.equal(second.content, first.content)
    const unknown = await ai.aiSongDesc('完全未知的演示歌曲', '示例歌手')
    assert.equal(unknown.success, true)
    assert.match(unknown.content, /未调用真实大模型/)
    assert.equal(calls.fetches.length, 0)
  })

  test('demoMode 必须是布尔 true，字符串 true 不会开启演示模式', async() => {
    const { ai, calls } = createHarness({ config: { demoMode: 'true', apiKey: '', apiUrl: '' }, demoDelayMs: 0 })
    const mode = await ai.getRuntimeMode()
    assert.equal(mode.demoMode, false)
    assert.equal(mode.configured, false)
    const result = await ai.getRecommendList([], '推荐适合深夜听的轻音乐')
    assert.equal(result.code, 'E-AI-002')
    assert.equal(calls.fetches.length, 0)
  })

  test('默认定时器已绑定全局对象，修复 Chromium 中 Illegal invocation 的实机回归', async() => {
    const originalSetTimeout = globalThis.setTimeout
    let calls = 0
    globalThis.setTimeout = function receiverSensitive(callback, delay, ...args) {
      if (this !== globalThis) throw new TypeError('Illegal invocation')
      calls++
      return originalSetTimeout(callback, delay, ...args)
    }
    try {
      const { ai } = createHarness({ config: { demoMode: true, apiKey: '', apiUrl: '' } })
      const result = await ai.getRecommendList([], '推荐适合深夜听的轻音乐')
      assert.equal(result.success, true)
      assert.ok(calls > 0)
    } finally {
      globalThis.setTimeout = originalSetTimeout
    }
  })
})
