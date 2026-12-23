'use strict'

const { describe, test } = require('node:test')
const assert = require('node:assert/strict')
const {
  PlayHistoryTracker,
  parseIntervalSeconds,
  toHistorySong,
} = require('../../src/renderer/core/aiHistoryTracker.js')

const NOW = Date.UTC(2026, 11, 20, 12, 0, 0)

function song(overrides = {}) {
  return {
    id: 'track-1',
    name: '晴天',
    singer: '周杰伦',
    interval: '01:40',
    meta: { albumName: '叶惠美', songId: 'x', qualitys: [] },
    ...overrides,
  }
}

function trackerWithClock(minPlaySeconds = 1) {
  const emitted = []
  const clock = { now: NOW }
  const tracker = new PlayHistoryTracker({
    now: () => clock.now,
    emit: record => emitted.push(record),
    minPlaySeconds,
  })
  return { tracker, emitted, clock }
}

describe('听歌历史采集（AI-001，仅观察既有播放状态）', () => {
  test('时长解析支持 mm:ss 与 hh:mm:ss，非法值返回 0', () => {
    assert.equal(parseIntervalSeconds('03:55'), 235)
    assert.equal(parseIntervalSeconds('01:02:03'), 3723)
    assert.equal(parseIntervalSeconds(' 00:59 '), 59)
    for (const invalid of ['', 'abc', '1:xx', '1:-2', null, undefined, -1, {}]) {
      assert.equal(parseIntervalSeconds(invalid), 0)
    }
  })

  test('上游 MusicInfo 被映射为最小历史歌曲对象，不落盘原始元数据', () => {
    const mapped = toHistorySong(song({
      genre: [' 流行 ', '流行', '华语'],
      meta: { albumName: ' 叶惠美 ', rawStreamUrl: 'https://secret.invalid/a.mp3' },
    }))
    assert.deepEqual(mapped, {
      id: 'track-1',
      name: '晴天',
      singer: '周杰伦',
      album: '叶惠美',
      duration: 100,
      genre: ['流行', '华语'],
    })
    assert.equal(JSON.stringify(mapped).includes('secret.invalid'), false)
    assert.equal(toHistorySong({ name: '', singer: '无歌名' }), null)
    assert.equal(toHistorySong(null), null)
  })

  test('自然播放到结束生成一条完整记录，isSkip=false', () => {
    const { tracker, emitted, clock } = trackerWithClock()
    tracker.onTrackChange(song())
    tracker.onPlaying()
    clock.now += 100000
    tracker.onNaturalEnd()
    assert.equal(emitted.length, 1)
    assert.deepEqual(emitted[0], {
      song: { id: 'track-1', name: '晴天', singer: '周杰伦', album: '叶惠美', duration: 100, genre: [] },
      playTime: NOW,
      playDuration: 100,
      isSkip: false,
    })
  })

  test('切歌时实际播放不足 30% 记为跳过', () => {
    const { tracker, emitted, clock } = trackerWithClock()
    tracker.onTrackChange(song())
    tracker.onPlaying()
    clock.now += 29999
    tracker.onTrackChange(song({ id: 'track-2', name: '下一首' }))
    assert.equal(emitted.length, 1)
    assert.equal(emitted[0].playDuration, 29)
    assert.equal(emitted[0].isSkip, true)
  })

  test('切歌时达到 30% 不记为跳过，达到 100% 的时长被封顶', () => {
    const exact = trackerWithClock()
    exact.tracker.onTrackChange(song())
    exact.tracker.onPlaying()
    exact.clock.now += 30000
    exact.tracker.onTrackChange(null)
    assert.equal(exact.emitted[0].playDuration, 30)
    assert.equal(exact.emitted[0].isSkip, false)

    const over = trackerWithClock()
    over.tracker.onTrackChange(song())
    over.tracker.onPlaying()
    over.clock.now += 180000
    over.tracker.onTrackChange(null)
    assert.equal(over.emitted[0].playDuration, 100)
    assert.equal(over.emitted[0].isSkip, false)
  })

  test('暂停只冻结累计时长，不产生记录；暂停间隔不计入播放时长', () => {
    const { tracker, emitted, clock } = trackerWithClock()
    tracker.onTrackChange(song())
    tracker.onPlaying()
    clock.now += 20000
    tracker.onPaused()
    assert.equal(emitted.length, 0)
    clock.now += 3600000
    tracker.onPlaying()
    clock.now += 20000
    tracker.onTrackChange(song({ id: 'track-2' }))
    assert.equal(emitted.length, 1)
    assert.equal(emitted[0].playDuration, 40)
    assert.equal(emitted[0].isSkip, false)
  })

  test('重复 onPlaying 不重复计时', () => {
    const { tracker, emitted, clock } = trackerWithClock()
    tracker.onTrackChange(song())
    tracker.onPlaying()
    tracker.onPlaying()
    clock.now += 30000
    tracker.onNaturalEnd()
    assert.equal(emitted[0].playDuration, 30)
  })

  test('不足 1 秒的意外触发不生成噪声记录', () => {
    const { tracker, emitted, clock } = trackerWithClock()
    tracker.onTrackChange(song())
    tracker.onPlaying()
    clock.now += 999
    tracker.onTrackChange(null)
    assert.equal(emitted.length, 0)
  })

  test('时长未知时，切换前不足 15 秒按跳过处理，达到 15 秒不按跳过', () => {
    const short = trackerWithClock()
    short.tracker.onTrackChange(song({ interval: null }))
    short.tracker.onPlaying()
    short.clock.now += 14000
    short.tracker.onTrackChange(null)
    assert.equal(short.emitted[0].isSkip, true)

    const long = trackerWithClock()
    long.tracker.onTrackChange(song({ interval: null }))
    long.tracker.onPlaying()
    long.clock.now += 15000
    long.tracker.onTrackChange(null)
    assert.equal(long.emitted[0].isSkip, false)
  })

  test('自然结束即使提前停止也不记跳过，重复结束或销毁不会重复上报', () => {
    const { tracker, emitted, clock } = trackerWithClock()
    tracker.onTrackChange(song())
    tracker.onPlaying()
    clock.now += 20000
    tracker.onNaturalEnd()
    tracker.onPaused()
    tracker.onNaturalEnd()
    tracker.dispose()
    assert.equal(emitted.length, 1)
    assert.equal(emitted[0].isSkip, false)
  })

  test('同一歌曲的重复状态通知不会重置正在进行的播放会话', () => {
    const { tracker, emitted, clock } = trackerWithClock()
    const info = song()
    tracker.onTrackChange(info)
    tracker.onPlaying()
    clock.now += 10000
    tracker.onTrackChange(info)
    clock.now += 10000
    tracker.onNaturalEnd()
    assert.equal(emitted.length, 1)
    assert.equal(emitted[0].playTime, NOW)
    assert.equal(emitted[0].playDuration, 20)
  })

  test('应用退出时 dispose 收尾当前会话；未开始播放的会话不产生记录', () => {
    const { tracker, emitted, clock } = trackerWithClock()
    tracker.onTrackChange(song())
    tracker.dispose()
    assert.equal(emitted.length, 0)
    clock.now += 1000
    tracker.onTrackChange(song())
    tracker.onPlaying()
    clock.now += 40000
    tracker.dispose()
    assert.equal(emitted.length, 1)
    assert.equal(emitted[0].playDuration, 40)
    assert.equal(emitted[0].isSkip, false)
    tracker.dispose()
    assert.equal(emitted.length, 1)
  })
})
