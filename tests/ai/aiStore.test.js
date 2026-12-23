'use strict'

const { describe, test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { AiStore, AI_STORE_FILES, DEFAULT_CONFIG } = require('../../src/main/ai/aiStore.js')
const { registerAiHandlers } = require('../../src/main/ipc/aiHandlers.js')
const { AI_CHANNELS } = require('../../src/common/ai/channels.js')

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0)

function makeStore(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lx-ai-store-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return { dir, store: new AiStore({ baseDir: dir, now: () => NOW, ...options }) }
}

function record(index = 0, overrides = {}) {
  return {
    song: { id: `h${index}`, name: `歌${index}`, singer: `歌手${index}`, album: '', duration: 100, genre: ['民谣'] },
    playTime: NOW + index,
    playDuration: 100,
    isSkip: false,
    ...overrides,
  }
}

describe('主进程本地持久化（A-01、A-06）', () => {
  test('四个键对应的文件独立，首次运行返回安全默认值', t => {
    const { store, dir } = makeStore(t)
    assert.deepEqual(store.readHistory(), [])
    assert.deepEqual(store.getPreference(), { version: 1, tags: [], updatedAt: 0 })
    assert.deepEqual(store.getConfig(), DEFAULT_CONFIG)
    assert.equal(fs.existsSync(dir), true)
    assert.equal(fs.readdirSync(dir).length, 0)
    assert.equal(AI_STORE_FILES.history, 'play-history.json')
    assert.equal(AI_STORE_FILES.preference, 'ai-preference.json')
    assert.equal(AI_STORE_FILES.config, 'ai-config.json')
  })

  test('appendHistory 以原子替换写入并只保存规范化后的最小字段', t => {
    const { store, dir } = makeStore(t)
    const result = store.appendHistory({
      ...record(1, { extra: '不应落盘', playTime: NOW }),
      song: {
        id: 'h1', name: '  晴天\u0000 ', singer: '周杰伦', album: ' 叶惠美 ', duration: 200,
        genre: ['华语', '华语', ' 流行 '], url: 'https://secret.invalid/audio', raw: 'drop me',
      },
    })
    assert.deepEqual(result, { ok: true, count: 1 })
    const [saved] = store.readHistory()
    assert.deepEqual(saved, {
      song: { id: 'h1', name: '晴天', singer: '周杰伦', album: '叶惠美', duration: 200, genre: ['华语', '流行'] },
      playTime: NOW,
      playDuration: 100,
      isSkip: false,
    })
    assert.deepEqual(fs.readdirSync(dir), ['play-history.json'])
    assert.equal(fs.readFileSync(path.join(dir, 'play-history.json'), 'utf8').includes('secret.invalid'), false)
    const persisted = JSON.parse(fs.readFileSync(path.join(dir, 'play-history.json'), 'utf8'))
    assert.equal(persisted.version, 1)
    assert.equal(Array.isArray(persisted.items), true)
  })

  test('非法播放记录被拒绝且不覆盖已有历史', t => {
    const { store } = makeStore(t)
    store.appendHistory(record(1))
    for (const invalid of [
      null, {}, { song: { name: '', singer: '' }, playTime: NOW, playDuration: 1 },
      { ...record(2), playTime: -1 }, { ...record(3), playDuration: -5 },
    ]) {
      const result = store.appendHistory(invalid)
      assert.equal(result.ok, false)
      assert.equal(result.code, 'E-AI-006')
    }
    assert.equal(store.readHistory().length, 1)
  })

  test('历史按最新在前读取，最多保存 200 条并支持 limit', t => {
    const { store } = makeStore(t)
    for (let index = 0; index < 205; index++) assert.equal(store.appendHistory(record(index)).ok, true)
    const all = store.readHistory()
    assert.equal(all.length, 200)
    assert.equal(all[0].playTime, NOW + 204)
    assert.equal(all[0].song.name, '歌204')
    assert.equal(all[199].playTime, NOW + 5)
    const recent = store.readHistory(5)
    assert.equal(recent.length, 5)
    assert.equal(recent[0].song.name, '歌204')
    assert.equal(recent[4].song.name, '歌200')
    assert.equal(store.readHistory(0).length, 1)
    assert.equal(store.readHistory(9999).length, 200)
  })

  test('偏好写入校验标签、去重去空、最多 5 个并持久化更新时间', t => {
    const { store } = makeStore(t)
    const result = store.savePreference({
      tags: [' 民谣 ', '民谣', '', 'a'.repeat(25), '轻音乐', '古风', '电子', '爵士'],
      updatedAt: 123456789,
    })
    assert.equal(result.ok, true)
    assert.equal(result.msg, 'ok')
    const expected = ['民谣', 'aaaaaaaaaaaaaaaa', '轻音乐', '古风', '电子']
    assert.deepEqual(store.getPreference(), { version: 1, tags: expected, updatedAt: 123456789 })
    assert.deepEqual(result.data, { tags: expected, updatedAt: 123456789 })
  })

  test('偏好写入缺少 updatedAt 时使用本地时钟；非法载荷返回 E-AI-006', t => {
    const { store } = makeStore(t)
    assert.equal(store.savePreference({ tags: ['轻音乐'] }).ok, true)
    assert.equal(store.getPreference().updatedAt, NOW)
    for (const payload of [null, {}, { tags: '民谣' }, { tags: 42 }]) {
      const result = store.savePreference(payload)
      assert.equal(result.ok, false)
      assert.equal(result.code, 'E-AI-006')
    }
  })

  test('配置文件读取字段白名单、类型校验与范围钳制', t => {
    const { store, dir } = makeStore(t)
    fs.writeFileSync(path.join(dir, 'ai-config.json'), JSON.stringify({
      enabled: false,
      apiUrl: ' https://api.example.test/v1 ',
      model: ' model-a ',
      apiKey: ' sk-local-secret ',
      timeout: 10,
      maxSongs: 999,
      historyLimit: -8,
      arbitrary: 'drop',
    }), 'utf8')
    assert.deepEqual(store.getConfig(), {
      enabled: false,
      demoMode: false,
      demoAudioPath: '',
      apiUrl: 'https://api.example.test/v1',
      model: 'model-a',
      apiKey: 'sk-local-secret',
      timeout: 3000,
      maxSongs: 20,
      historyLimit: 1,
    })
    fs.writeFileSync(path.join(dir, 'ai-config.json'), JSON.stringify({ timeout: 999999, maxSongs: 'bad', apiKey: 42 }), 'utf8')
    const clamped = store.getConfig()
    assert.equal(clamped.timeout, 30000)
    assert.equal(clamped.maxSongs, 10)
    assert.equal(clamped.apiKey, '')
  })

  test('损坏的 JSON 文件按空记录/默认配置容错，不使应用崩溃', t => {
    const { store, dir } = makeStore(t)
    for (const name of Object.values(AI_STORE_FILES)) fs.writeFileSync(path.join(dir, name), '{broken', 'utf8')
    assert.deepEqual(store.readHistory(), [])
    assert.deepEqual(store.getPreference(), { version: 1, tags: [], updatedAt: 0 })
    assert.deepEqual(store.getConfig(), DEFAULT_CONFIG)
    assert.equal(store.savePreference({ tags: ['古风'], updatedAt: NOW }).ok, true)
    assert.deepEqual(store.getPreference().tags, ['古风'])
  })

  test('写盘失败时 appendHistory/savePreference 返回 E-AI-006 且不抛出', t => {
    const broken = Object.create(fs)
    broken.writeFileSync = () => { throw new Error('disk full') }
    const { store } = makeStore(t, { fsImpl: broken })
    const appended = store.appendHistory(record(1))
    assert.equal(appended.ok, false)
    assert.equal(appended.code, 'E-AI-006')
    const saved = store.savePreference({ tags: ['轻音乐'], updatedAt: NOW })
    assert.equal(saved.ok, false)
    assert.equal(saved.code, 'E-AI-006')
  })
})

describe('AI IPC 处理器（主进程边界）', () => {
  function register(store) {
    const map = new Map()
    const ipcMain = { handle(name, handler) { map.set(name, handler) } }
    registerAiHandlers({ ipcMain, store })
    return { map, ipcMain }
  }

  test('只注册 5 个列明的本地通道并返回可序列化结果对象', async t => {
    const { store } = makeStore(t)
    const { map } = register(store)
    assert.deepEqual([...map.keys()].sort(), Object.values(AI_CHANNELS).sort())
    assert.equal(map.size, 5)

    assert.deepEqual(await map.get('get-play-history')(null, { limit: 20 }), { ok: true, data: [] })
    assert.deepEqual(await map.get('record-play-history')(null, record(1)), { ok: true, count: 1 })
    const history = await map.get('record-play-history')(null, record(2))
    assert.deepEqual(history, { ok: true, count: 2 })
    const read = await map.get('get-play-history')(null, { limit: 1 })
    assert.equal(read.ok, true)
    assert.equal(read.data.length, 1)
    assert.equal(read.data[0].song.name, '歌2')

    assert.equal((await map.get('save-ai-preference')(null, { tags: ['古风'], updatedAt: NOW })).ok, true)
    const pref = await map.get('get-ai-preference')()
    assert.deepEqual(pref, { ok: true, data: { version: 1, tags: ['古风'], updatedAt: NOW } })
    const config = await map.get('get-ai-config')()
    assert.equal(config.ok, true)
    assert.deepEqual(config.data, DEFAULT_CONFIG)
    assert.equal(JSON.stringify(config).includes('sk-test-SECRET-123'), false)
  })

  test('重复调用 registerAiHandlers 不会重复注册或抛异常', () => {
    const map = new Map()
    const ipcMain = { handle(name, handler) { assert.equal(map.has(name), false); map.set(name, handler) } }
    const store = {}
    registerAiHandlers({ ipcMain, store })
    registerAiHandlers({ ipcMain, store })
    assert.equal(map.size, 5)
  })

  test('store 抛出异常时处理器转为 ok=false 的可序列化降级结果', async() => {
    const failing = {
      readHistory: () => { throw new Error('io') },
      savePreference: () => { throw new Error('io') },
      getPreference: () => { throw new Error('io') },
      getConfig: () => { throw new Error('io') },
      appendHistory: () => { throw new Error('io') },
    }
    const { map } = register(failing)
    for (const channel of ['get-play-history', 'save-ai-preference', 'get-ai-preference', 'get-ai-config', 'record-play-history']) {
      const result = await map.get(channel)(null, {})
      assert.equal(result.ok, false, channel)
      assert.equal(result.code, 'E-AI-006', channel)
      assert.equal(typeof result.msg, 'string', channel)
    }
  })
})
