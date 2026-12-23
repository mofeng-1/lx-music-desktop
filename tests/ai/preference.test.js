'use strict'

const { describe, test } = require('node:test')
const assert = require('node:assert/strict')
const {
  MAX_HISTORY,
  calculatePreferenceScores,
  extractPreferenceTags,
  normalizeHistory,
} = require('../../src/common/ai/preference.js')

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0)

function record(overrides = {}) {
  const {
    name = '测试歌曲',
    singer = '歌手甲',
    genre = [],
    duration = 100,
    playDuration = duration,
    isSkip = false,
    playTime = NOW,
  } = overrides
  return {
    song: { id: 's1', name, singer, album: '', duration, genre },
    playTime,
    playDuration,
    isSkip,
  }
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`)
}

describe('偏好提取（SDS 5.6.3）', () => {
  test('空历史返回 empty=true、空标签与 weak=true', () => {
    assert.deepEqual(extractPreferenceTags([], { now: NOW }), { empty: true, tags: [], weak: true })
  })

  test('非数组或全部非法记录按空历史降级', () => {
    assert.deepEqual(extractPreferenceTags(null, { now: NOW }), { empty: true, tags: [], weak: true })
    const invalid = [{ song: {}, playTime: 'x', playDuration: NaN }]
    assert.equal(extractPreferenceTags(invalid, { now: NOW }).empty, true)
  })

  test('近期完整收听的歌手得分为 0.40、曲风得分为 0.35', () => {
    const result = calculatePreferenceScores([
      record({ singer: '林间风', genre: ['民谣'], playDuration: 100 }),
    ], { now: NOW })
    close(result.singerScores.get('林间风'), 0.4)
    close(result.genreScores.get('民谣'), 0.35)
  })

  test('跳过记录的贡献乘 0.5 惩罚', () => {
    const result = calculatePreferenceScores([
      record({ singer: '被跳过', genre: ['摇滚'], isSkip: true }),
    ], { now: NOW })
    close(result.singerScores.get('被跳过'), 0.2)
    close(result.genreScores.get('摇滚'), 0.175)
  })

  test('完成率按实际播放时长 / 总时长线性计入', () => {
    const result = calculatePreferenceScores([
      record({ singer: '半首', genre: ['电子'], playDuration: 50 }),
    ], { now: NOW })
    close(result.singerScores.get('半首'), 0.2)
    close(result.genreScores.get('电子'), 0.175)
  })

  test('时间衰减为 exp(-天数 / 30)，30 天前权重为 e⁻¹', () => {
    const result = calculatePreferenceScores([
      record({ singer: '旧爱', genre: ['古风'], playTime: NOW - 30 * 86400000 }),
    ], { now: NOW })
    close(result.singerScores.get('旧爱'), 0.4 * Math.exp(-1))
    close(result.genreScores.get('古风'), 0.35 * Math.exp(-1))
  })

  test('未来时间戳不会获得大于 1 的衰减乘子', () => {
    const result = calculatePreferenceScores([
      record({ singer: '未来', playTime: NOW + 30 * 86400000 }),
    ], { now: NOW })
    close(result.singerScores.get('未来'), 0.4)
  })

  test('多歌手以顿号/斜线等分隔并分别累计，重复曲风只计一次', () => {
    const result = calculatePreferenceScores([
      record({ singer: '甲、乙', genre: ['民谣', '民谣', '轻音乐'] }),
    ], { now: NOW })
    close(result.singerScores.get('甲'), 0.4)
    close(result.singerScores.get('乙'), 0.4)
    close(result.genreScores.get('民谣'), 0.35)
    close(result.genreScores.get('轻音乐'), 0.35)
  })

  test('总时长未知但实际有时长时仍按完整收听计算贡献', () => {
    const result = calculatePreferenceScores([
      record({ duration: 0, playDuration: 30, singer: '未知时长' }),
    ], { now: NOW })
    close(result.singerScores.get('未知时长'), 0.4)
  })

  test('历史不足 5 条时 weak=true，达到 5 条时 weak=false', () => {
    const four = Array.from({ length: 4 }, (_, index) => record({ name: `歌${index}` }))
    const five = [...four, record({ name: '歌4' })]
    assert.equal(extractPreferenceTags(four, { now: NOW }).weak, true)
    assert.equal(extractPreferenceTags(five, { now: NOW }).weak, false)
  })

  test('标签优先放高分曲风，再补歌手，去重后最多 5 个', () => {
    const history = [
      record({ singer: '周杰伦', genre: ['华语', '流行'] }),
      record({ singer: '王菲', genre: ['流行', '轻音乐'] }),
      record({ singer: '民谣歌手', genre: ['民谣'] }),
    ]
    const result = extractPreferenceTags(history, { now: NOW })
    assert.deepEqual(result.tags, ['流行', '华语', '轻音乐', '周杰伦', '王菲'])
    assert.equal(result.tags.length, 5)
    assert.equal(result.weak, true)
  })

  test('曲风累计分不超过 0.1 时不进入标签，歌手仍可作为偏好', () => {
    const result = extractPreferenceTags([
      record({ singer: '老唱片', genre: ['年代曲'], playTime: NOW - 120 * 86400000 }),
    ], { now: NOW })
    assert.deepEqual(result.tags, ['老唱片'])
  })

  test('跳过惩罚使稳定完整收听的歌手排在只被跳过的歌手之前', () => {
    const result = extractPreferenceTags([
      record({ name: 'A1', singer: '歌手甲', isSkip: true }),
      record({ name: 'B1', singer: '歌手乙', isSkip: false }),
    ], { now: NOW })
    assert.deepEqual(result.tags, ['歌手乙', '歌手甲'])
  })

  test('近期完整收听优先于 30 天前的同权重记录', () => {
    const result = extractPreferenceTags([
      record({ name: 'old', singer: '旧歌手', playTime: NOW - 30 * 86400000 }),
      record({ name: 'new', singer: '新歌手', playTime: NOW }),
    ], { now: NOW })
    assert.deepEqual(result.tags, ['新歌手', '旧歌手'])
  })

  test('标签中的控制字符、零宽字符被清理且空标签被丢弃', () => {
    const result = extractPreferenceTags([
      record({ singer: '甲\u200b乙', genre: ['\u0000民谣\u202e'] }),
    ], { now: NOW })
    assert.deepEqual(result.tags, ['民谣', '甲乙'])
    result.tags.forEach(tag => assert.equal(/[\u0000-\u001f\u200b\u202e]/.test(tag), false))
  })

  test('normalizeHistory 截断到最近 200 条并丢弃缺字段记录', () => {
    const history = Array.from({ length: 205 }, (_, index) => record({ name: `歌${index}` }))
    history.splice(10, 0, { song: { name: '', singer: '无歌名' }, playTime: NOW, playDuration: 1 })
    const normalized = normalizeHistory(history)
    assert.equal(normalized.length, MAX_HISTORY)
    assert.equal(normalized[0].song.name, '歌0')
    assert.equal(normalized[199].song.name, '歌199')
  })
})
