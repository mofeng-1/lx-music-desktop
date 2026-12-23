// Prepare isolated, repeatable demo data for classroom presentation.
// No real API key and no external model are used when demoMode=true.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const runtimeDir = path.resolve(process.argv[2] || path.join(here, 'demo-runtime', 'userData'))
const aiDir = path.join(runtimeDir, 'LxDatas', 'ai')
// The demo profile is disposable: recreate it on every launch so favorites,
// playback queue, caches and AI seed data start from the same clean state.
if (fs.existsSync(runtimeDir)) fs.rmSync(runtimeDir, { recursive: true, force: true })
fs.mkdirSync(aiDir, { recursive: true })

const require = createRequire(import.meta.url)
const { extractPreferenceTags } = require('../src/common/ai/preference.js')
const { AI_STORE_FILES } = require('../src/main/ai/aiStore.js')
const now = Date.now()

// Generate an original, soft pentatonic melody locally for offline player
// demonstration. It is synthetic example audio, not any recommended song.
const demoAudioPath = path.join(runtimeDir, 'demo-assets', 'ai-rec-demo-melody.wav')
fs.mkdirSync(path.dirname(demoAudioPath), { recursive: true })
const sampleRate = 22050
const durationSeconds = 24
const samples = sampleRate * durationSeconds
const pcm = Buffer.alloc(44 + samples * 2)
pcm.write('RIFF', 0, 'ascii'); pcm.writeUInt32LE(36 + samples * 2, 4); pcm.write('WAVE', 8, 'ascii')
pcm.write('fmt ', 12, 'ascii'); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22)
pcm.writeUInt32LE(sampleRate, 24); pcm.writeUInt32LE(sampleRate * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34)
pcm.write('data', 36, 'ascii'); pcm.writeUInt32LE(samples * 2, 40)
const melody = [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 523.25]
for (let i = 0; i < samples; i++) {
  const t = i / sampleRate
  const noteTime = t % 0.6
  const note = melody[Math.floor(t / 0.6) % melody.length]
  const pluck = Math.min(1, noteTime / 0.025) * Math.exp(-noteTime * 4.2)
  const pad = Math.sin(2 * Math.PI * 130.81 * t) * 0.055 + Math.sin(2 * Math.PI * 196 * t) * 0.04
  const lead = Math.sin(2 * Math.PI * note * t) * 0.34 + Math.sin(2 * Math.PI * note * 2 * t) * 0.09
  const fade = Math.min(1, t / 1.2, (durationSeconds - t) / 1.8)
  const value = Math.max(-1, Math.min(1, (lead * pluck + pad) * fade * 0.72))
  pcm.writeInt16LE(Math.round(value * 32767), 44 + i * 2)
}
fs.writeFileSync(demoAudioPath, pcm)

const seeds = [
  { id: 'demo-qingtian', name: '晴天', singer: '周杰伦', album: '叶惠美', duration: 269, genre: ['华语', '流行'], hoursAgo: 1.2, ratio: 1 },
  { id: 'demo-daoxiang', name: '稻香', singer: '周杰伦', album: '魔杰座', duration: 223, genre: ['华语', '流行'], hoursAgo: 7.5, ratio: 0.96 },
  { id: 'demo-qinghuaci', name: '青花瓷', singer: '周杰伦', album: '我很忙', duration: 239, genre: ['华语', '国风'], hoursAgo: 18, ratio: 0.94 },
  { id: 'demo-chengdu', name: '成都', singer: '赵雷', album: '无法长大', duration: 329, genre: ['民谣'], hoursAgo: 29, ratio: 0.91, isSkip: false },
  { id: 'demo-nanfang', name: '南方姑娘', singer: '赵雷', album: '赵小雷', duration: 257, genre: ['民谣'], hoursAgo: 46, ratio: 0.88 },
  { id: 'demo-nanshan', name: '南山南', singer: '马頔', album: '孤岛', duration: 315, genre: ['民谣'], hoursAgo: 70, ratio: 0.86 },
]

const items = seeds.map(seed => ({
  song: {
    id: seed.id,
    name: seed.name,
    singer: seed.singer,
    album: seed.album,
    duration: seed.duration,
    genre: seed.genre,
  },
  playTime: now - Math.round(seed.hoursAgo * 60 * 60 * 1000),
  playDuration: Math.round(seed.duration * seed.ratio),
  isSkip: seed.isSkip === true,
}))

const config = {
  enabled: true,
  demoMode: true,
  demoAudioPath,
  apiUrl: '',
  model: 'local-demo',
  apiKey: '',
  timeout: 8000,
  maxSongs: 10,
  historyLimit: 200,
}

const preference = extractPreferenceTags(items, { now })
const storedPreference = { version: 1, tags: preference.tags, updatedAt: now }

fs.writeFileSync(path.join(aiDir, AI_STORE_FILES.config), JSON.stringify(config, null, 2), 'utf8')
fs.writeFileSync(path.join(aiDir, AI_STORE_FILES.history), JSON.stringify({ version: 1, items }, null, 2), 'utf8')
fs.writeFileSync(path.join(aiDir, AI_STORE_FILES.preference), JSON.stringify(storedPreference, null, 2), 'utf8')

console.log(`[演示数据] 已准备 ${items.length} 条本地示例听歌记录`)
console.log(`[演示数据] 本地偏好标签：${preference.tags.join('、') || '（无）'}`)
console.log(`[演示数据] 配置：demoMode=true（离线示例库，不调用真实大模型）`)
console.log(`[演示数据] 隔离目录：${runtimeDir}`)
console.log(`[演示数据] 离线示例音频：${demoAudioPath}`)
