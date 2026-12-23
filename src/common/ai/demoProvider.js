/*
 * Copyright 2026 Yang Kaijie
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 */

'use strict'

const { normalizeInlineText } = require('./textUtils.js')

/**
 * Local demo catalog for classroom presentation only.
 *
 * When ai-config.json explicitly contains `"demoMode": true`, AiRecommend uses
 * this small curated data set instead of calling a third-party model. The UI
 * labels this state clearly. It is never mixed with real API mode.
 */
const DEMO_LIBRARY = Object.freeze([
  // Instrumental / quiet
  { songName: 'River Flows in You', singer: 'Yiruma', tags: ['轻音乐', '纯音乐', '钢琴', '深夜', '安静', '舒缓', '专注', '学习'] },
  { songName: 'Kiss the Rain', singer: 'Yiruma', tags: ['轻音乐', '纯音乐', '钢琴', '深夜', '安静', '舒缓', '雨天'] },
  { songName: '夜的钢琴曲五', singer: '石进', tags: ['轻音乐', '纯音乐', '钢琴', '深夜', '安静', '舒缓', '专注'] },
  { songName: '街道的寂寞', singer: '石进', tags: ['轻音乐', '纯音乐', '钢琴', '深夜', '安静', '专注'] },
  { songName: '城南花已开', singer: '三亩地', tags: ['轻音乐', '纯音乐', '深夜', '安静', '舒缓', '治愈'] },
  { songName: '风居住的街道', singer: '矶村由纪子', tags: ['轻音乐', '纯音乐', '钢琴', '古风', '国风', '深夜', '安静', '舒缓', '专注'] },
  { songName: 'Flower Dance', singer: 'DJ Okawari', tags: ['轻音乐', '纯音乐', '专注', '学习', '轻快'] },
  { songName: 'Luv Letter', singer: 'DJ Okawari', tags: ['轻音乐', '纯音乐', '钢琴', '专注', '学习', '舒缓'] },
  { songName: 'A Little Story', singer: 'Valentin', tags: ['轻音乐', '纯音乐', '专注', '学习', '轻快'] },
  { songName: 'Time Travel', singer: 'Hideyuki Hashimoto', tags: ['轻音乐', '纯音乐', '钢琴', '专注', '学习', '安静'] },
  { songName: 'Experience', singer: 'Ludovico Einaudi', tags: ['轻音乐', '纯音乐', '钢琴', '专注', '学习', '沉浸'] },
  { songName: 'Nuvole Bianche', singer: 'Ludovico Einaudi', tags: ['轻音乐', '纯音乐', '钢琴', '深夜', '安静', '舒缓'] },
  { songName: 'Merry Christmas Mr. Lawrence', singer: '坂本龙一', tags: ['轻音乐', '纯音乐', '钢琴', '深夜', '安静', '沉浸'] },
  { songName: 'D大调卡农', singer: '帕赫贝尔', tags: ['纯音乐', '古典', '轻音乐', '专注', '学习', '轻快'] },
  { songName: 'The Truth That You Leave', singer: 'Pianoboy 高至豪', tags: ['轻音乐', '纯音乐', '钢琴', '深夜', '安静', '舒缓'] },
  { songName: '秋日私语', singer: '理查德·克莱德曼', tags: ['纯音乐', '钢琴', '轻音乐', '舒缓', '安静'] },
  { songName: 'Summer', singer: '久石让', tags: ['纯音乐', '轻音乐', '钢琴', '专注', '学习', '轻快'] },
  { songName: 'One Summer’s Day', singer: '久石让', tags: ['纯音乐', '轻音乐', '钢琴', '专注', '沉浸'] },

  // Chinese pop / commute / light and bright
  { songName: '晴天', singer: '周杰伦', tags: ['华语', '流行', '青春', '怀旧', '通勤'] },
  { songName: '稻香', singer: '周杰伦', tags: ['华语', '流行', '轻快', '治愈', '通勤', '青春'] },
  { songName: '青花瓷', singer: '周杰伦', tags: ['华语', '流行', '古风', '国风', '舒缓', '安静'] },
  { songName: '告白气球', singer: '周杰伦', tags: ['华语', '流行', '轻快', '甜蜜', '通勤'] },
  { songName: '七里香', singer: '周杰伦', tags: ['华语', '流行', '青春', '怀旧', '夏天'] },
  { songName: '简单爱', singer: '周杰伦', tags: ['华语', '流行', '轻快', '青春', '通勤'] },
  { songName: '兰亭序', singer: '周杰伦', tags: ['华语', '流行', '古风', '国风', '舒缓'] },
  { songName: '东风破', singer: '周杰伦', tags: ['华语', '流行', '古风', '国风', '舒缓', '怀旧'] },
  { songName: '小幸运', singer: '田馥甄', tags: ['华语', '流行', '青春', '轻快', '治愈', '通勤'] },
  { songName: '起风了', singer: '买辣椒也用券', tags: ['华语', '流行', '青春', '治愈', '通勤'] },
  { songName: '平凡之路', singer: '朴树', tags: ['华语', '流行', '民谣', '摇滚', '通勤', '治愈', '公路', '励志'] },
  { songName: '生如夏花', singer: '朴树', tags: ['华语', '民谣', '流行', '青春', '治愈'] },
  { songName: 'New Boy', singer: '朴树', tags: ['华语', '流行', '轻快', '青春', '通勤'] },
  { songName: '旅行的意义', singer: '陈绮贞', tags: ['华语', '民谣', '流行', '轻快', '通勤', '旅行'] },
  { songName: '小情歌', singer: '苏打绿', tags: ['华语', '流行', '轻快', '青春', '治愈'] },
  { songName: '夜空中最亮的星', singer: '逃跑计划', tags: ['华语', '流行', '摇滚', '青春', '治愈', '励志', '通勤'] },
  { songName: '追光者', singer: '岑宁儿', tags: ['华语', '流行', '青春', '治愈', '安静', '舒缓'] },
  { songName: '隐形的翅膀', singer: '张韶涵', tags: ['华语', '流行', '励志', '青春', '治愈'] },
  { songName: '后来', singer: '刘若英', tags: ['华语', '流行', '怀旧', '抒情'] },
  { songName: '童话', singer: '光良', tags: ['华语', '流行', '怀旧', '抒情', '治愈'] },
  { songName: '如愿', singer: '王菲', tags: ['华语', '流行', '治愈', '舒缓', '安静'] },
  { songName: '海阔天空', singer: 'Beyond', tags: ['粤语', '摇滚', '励志', '通勤'] },
  { songName: '光辉岁月', singer: 'Beyond', tags: ['粤语', '摇滚', '励志'] },
  { songName: '光年之外', singer: 'G.E.M.邓紫棋', tags: ['华语', '流行', '燃'] },
  { songName: '逆战', singer: '张杰', tags: ['华语', '流行', '摇滚', '燃', '运动', '励志'] },
  { songName: '怒放的生命', singer: '汪峰', tags: ['华语', '摇滚', '励志', '运动'] },

  // Folk
  { songName: '成都', singer: '赵雷', tags: ['华语', '民谣', '吉他', '舒缓', '深夜', '怀旧'] },
  { songName: '南方姑娘', singer: '赵雷', tags: ['华语', '民谣', '吉他', '舒缓', '安静'] },
  { songName: '理想', singer: '赵雷', tags: ['华语', '民谣', '吉他', '怀旧'] },
  { songName: '南山南', singer: '马頔', tags: ['华语', '民谣', '吉他', '深夜', '安静', '舒缓', '怀旧'] },
  { songName: '理想三旬', singer: '陈鸿宇', tags: ['华语', '民谣', '吉他', '深夜', '安静', '沉浸'] },
  { songName: '奇妙能力歌', singer: '陈粒', tags: ['华语', '民谣', '吉他', '安静', '舒缓'] },
  { songName: '走马', singer: '陈粒', tags: ['华语', '民谣', '吉他', '安静', '舒缓'] },
  { songName: '斑马，斑马', singer: '宋冬野', tags: ['华语', '民谣', '吉他', '安静', '舒缓', '怀旧'] },
  { songName: '安和桥', singer: '宋冬野', tags: ['华语', '民谣', '吉他', '安静', '舒缓', '怀旧'] },
  { songName: '董小姐', singer: '宋冬野', tags: ['华语', '民谣', '吉他', '安静', '怀旧'] },
  { songName: '借我', singer: '谢春花', tags: ['华语', '民谣', '吉他', '安静', '舒缓'] },
  { songName: '春风十里', singer: '鹿先森乐队', tags: ['华语', '民谣', '吉他', '怀旧'] },

  // Traditional Chinese style
  { songName: '发如雪', singer: '周杰伦', tags: ['华语', '流行', '古风', '国风', '抒情'] },
  { songName: '菊花台', singer: '周杰伦', tags: ['华语', '流行', '古风', '国风', '抒情'] },
  { songName: '千里之外', singer: '周杰伦、费玉清', tags: ['华语', '流行', '古风', '国风'] },
  { songName: '新贵妃醉酒', singer: '李玉刚', tags: ['华语', '古风', '国风', '戏腔'] },
  { songName: '卷珠帘', singer: '霍尊', tags: ['华语', '古风', '国风', '舒缓'] },
  { songName: '辞九门回忆', singer: '等什么君', tags: ['华语', '古风', '国风', '戏腔'] },
  { songName: '牵丝戏', singer: '银临、Aki阿杰', tags: ['华语', '古风', '国风', '戏腔'] },
  { songName: '红昭愿', singer: '音阙诗听', tags: ['华语', '古风', '国风', '轻快'] },
  { songName: '知否知否', singer: '胡夏、郁可唯', tags: ['华语', '古风', '国风', '抒情'] },
  { songName: '倾尽天下', singer: '河图', tags: ['华语', '古风', '国风', '叙事'] },

  // Global pop / exercise
  { songName: 'Believer', singer: 'Imagine Dragons', tags: ['欧美', '摇滚', '运动', '燃', '励志'] },
  { songName: 'Counting Stars', singer: 'OneRepublic', tags: ['欧美', '流行', '轻快', '运动', '通勤', '励志'] },
  { songName: 'Stronger', singer: 'Kelly Clarkson', tags: ['欧美', '流行', '运动', '燃', '励志'] },
  { songName: 'Fight Song', singer: 'Rachel Platten', tags: ['欧美', '流行', '运动', '燃', '励志'] },
  { songName: 'Something Just Like This', singer: 'The Chainsmokers、Coldplay', tags: ['欧美', '流行', '轻快', '通勤', '运动', '励志'] },
  { songName: 'Viva La Vida', singer: 'Coldplay', tags: ['欧美', '摇滚', '励志'] },
  { songName: 'Shape of You', singer: 'Ed Sheeran', tags: ['欧美', '流行', '轻快', '运动'] },
  { songName: 'Roar', singer: 'Katy Perry', tags: ['欧美', '流行', '运动', '燃', '励志'] },
  { songName: 'On Top of the World', singer: 'Imagine Dragons', tags: ['欧美', '流行', '轻快', '通勤', '治愈', '励志'] },
  { songName: 'Sugar', singer: 'Maroon 5', tags: ['欧美', '流行', '轻快', '通勤'] },
])

const INTENTS = Object.freeze([
  ['轻音乐', ['轻音乐', '纯音乐', '钢琴', '舒缓', '安静', '治愈']],
  ['安静', ['安静', '舒缓', '深夜', '轻音乐']],
  ['舒缓', ['舒缓', '深夜', '安静', '轻音乐']],
  ['助眠', ['助眠', '深夜', '舒缓', '安静', '轻音乐']],
  ['深夜', ['深夜', '安静', '舒缓', '轻音乐']],
  ['通勤', ['通勤', '轻快', '华语', '流行']],
  ['轻快', ['轻快', '通勤', '流行']],
  ['华语', ['华语', '流行']],
  ['专注', ['专注', '学习', '纯音乐', '钢琴']],
  ['学习', ['学习', '专注', '纯音乐', '钢琴']],
  ['纯音乐', ['纯音乐', '轻音乐', '钢琴']],
  ['古风', ['古风', '国风', '华语']],
  ['国风', ['国风', '古风', '华语']],
  ['民谣', ['民谣', '吉他', '华语']],
  ['吉他', ['吉他', '民谣']],
  ['运动', ['运动', '燃']],
  ['跑步', ['跑步', '运动', '燃']],
  ['健身', ['运动', '燃', '励志']],
  ['燃', ['燃', '励志', '摇滚', '运动']],
  ['励志', ['励志', '燃', '治愈']],
  ['治愈', ['治愈', '轻音乐', '舒缓', '安静']],
  ['欧美', ['欧美', '流行']],
  ['粤语', ['粤语', '摇滚', '励志']],
  ['钢琴', ['钢琴', '纯音乐', '轻音乐']],
  ['怀旧', ['怀旧', '青春']],
  ['青春', ['青春', '怀旧']],
  ['雨天', ['雨天', '安静', '舒缓']],
])

const DEFAULT_MIX = ['晴天', '稻香', '平凡之路', '小幸运', '成都', '夜空中最亮的星', '起风了', '城南花已开', '夜的钢琴曲五', 'Counting Stars']

const DEMO_DESCRIPTIONS = Object.freeze({
  '晴天｜周杰伦': '《晴天》是周杰伦演唱的一首华语流行作品，旋律带着校园与青春回忆的气息，木吉他的质感让情绪温暖而略带遗憾，适合在傍晚或安静时聆听。本段为课堂演示的本地示例文案，并非真实模型生成。',
  '稻香｜周杰伦': '《稻香》以轻快的民谣律动和温暖的叙事，唤起对童年、乡间与简单生活的想象。节奏明朗却不喧闹，适合通勤、整理房间或需要一点鼓励的时候播放。本段为课堂演示的本地示例文案。',
  '青花瓷｜周杰伦': '《青花瓷》将华语流行旋律与古典意象相结合，歌词画面细腻，演唱含蓄温润。听感舒缓雅致，适合在安静的夜晚或阅读、品茶时细细感受。本段为课堂演示的本地示例文案，并非真实模型生成。',
  '平凡之路｜朴树': '《平凡之路》以朴树质朴而有力量的演唱，讲述走过迷茫后仍向前行进的心境。旋律由平静逐渐铺开，适合通勤、长途旅行或需要重新整理心情的时刻。本段为课堂演示的本地示例文案。',
  '成都｜赵雷': '《成都》是一首叙事感很强的民谣作品，赵雷用平实的嗓音描绘城市街巷与离别情绪，旋律舒缓、画面感浓，适合夜晚独自聆听。本段为课堂演示的本地示例文案，并非真实模型生成。',
  '南山南｜马頔': '《南山南》以克制的吉他和低回的人声营造出辽阔又孤独的氛围，歌词带有诗意的对照与思念。适合在深夜安静地听，让情绪慢慢沉淀。本段为课堂演示的本地示例文案。',
  '夜空中最亮的星｜逃跑计划': '《夜空中最亮的星》是一首充满青春气息的华语摇滚作品，副歌明亮而有穿透力，表达在迷茫中寻找方向、守望希望的信念，适合通勤、跑步或需要力量的时刻。本段为课堂演示的本地示例文案。',
  '起风了｜买辣椒也用券': '《起风了》以清澈而富有故事感的嗓音展开，旋律由低回逐渐走向开阔，带有成长、远行与回望的情绪。适合在通勤路上或一个人的傍晚聆听。本段为课堂演示的本地示例文案。',
  'River Flows in You｜Yiruma': '《River Flows in You》是一首广为流传的钢琴独奏曲，音符如溪流般连续而清澈，旋律温柔中带着克制的起伏。适合在深夜放松、专注学习或需要安静陪伴的时候播放。本段为课堂演示的本地示例文案。',
  '夜的钢琴曲五｜石进': '《夜的钢琴曲五》以简约的钢琴织体与流动的旋律，勾勒出夜晚独处时的安静思绪。没有强烈起伏，却能让人慢慢沉下心来，适合深夜、阅读或睡前播放。本段为课堂演示的本地示例文案。',
  '城南花已开｜三亩地': '《城南花已开》是一首温柔的中文轻音乐，旋律细腻而带有希望感，像春天里缓慢展开的画卷。适合在疲惫之后放松心情，也适合专注、阅读时作为背景音乐。本段为课堂演示的本地示例文案。',
  '风居住的街道｜矶村由纪子': '《风居住的街道》以二胡与钢琴的对话形成鲜明的东方意境，旋律轻柔而略带忧伤。乐器的交融让曲子既有古风的含蓄，又有现代纯音乐的舒展，适合安静夜晚聆听。本段为课堂演示的本地示例文案。',
  'Flower Dance｜DJ Okawari': '《Flower Dance》以跳跃的钢琴和富有律动的鼓点见长，开篇清亮灵动，随后节奏逐步丰富。它既有纯音乐的细腻，又充满向前的活力，适合学习、写作或通勤时播放。本段为课堂演示的本地示例文案。',
})

function getDemoDescription(songName, singer) {
  const name = normalizeInlineText(songName, 100)
  const artist = normalizeInlineText(singer, 80)
  return DEMO_DESCRIPTIONS[`${name}｜${artist}`] ??
    `《${name}》由${artist}演唱，本段为课堂演示用的本地示例听歌心得，未调用真实大模型，仅展示简介生成、清洗、截断与缓存流程。`
}

function normalizeForMatch(value) {
  return typeof value === 'string' ? value.normalize('NFKC').toLowerCase() : ''
}

function buildIntentWeights(sourceText) {
  const input = normalizeForMatch(sourceText || '')
  const weights = new Map()
  for (const [trigger, related] of INTENTS) {
    if (!input.includes(trigger.toLowerCase())) continue
    for (const tag of related) weights.set(tag, (weights.get(tag) || 0) + 1)
  }
  return weights
}

/**
 * Deterministically select a demo list from natural language and local tags.
 * `turn` rotates the candidate pool so "换一批" visibly changes the list.
 */
function selectDemoSongs({ tags = [], naturalText = '', maxSongs = 10, turn = 0 } = {}) {
  const limit = Math.min(20, Math.max(1, Number.isFinite(maxSongs) ? Math.floor(maxSongs) : 10))
  // Explicit natural-language intent should outrank stored profile tags.
  // Tags remain a fallback for a blank description or an unrecognized phrase.
  const textWeights = buildIntentWeights(naturalText || '')
  const tagWeights = buildIntentWeights((tags || []).join(' '))
  const normalizedTags = (tags || []).map(normalizeForMatch)
  const input = normalizeForMatch(naturalText || '')
  const ranked = DEMO_LIBRARY.map((song, index) => {
    let score = 0
    for (const tag of song.tags) score += 12 * (textWeights.get(tag) || 0) + (tagWeights.get(tag) || 0)
    const singer = normalizeForMatch(song.singer)
    for (const tag of normalizedTags) {
      if (!tag) continue
      if (singer.includes(tag) || tag.includes(singer)) score += 6
    }
    if (input.includes(singer) && singer.length >= 2) score += 5
    return { song, index, score }
  })
  const positive = ranked.filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.index - b.index)
  let pool
  if (positive.length) {
    pool = positive.map(item => item.song)
  } else {
    pool = DEFAULT_MIX.map(name => DEMO_LIBRARY.find(song => song.songName === name)).filter(Boolean)
  }
  const offset = pool.length ? ((Math.max(0, Math.floor(turn)) * 3) % pool.length) : 0
  const rotated = [...pool.slice(offset), ...pool.slice(0, offset)]
  return rotated.slice(0, Math.min(limit, rotated.length)).map(song => ({ songName: song.songName, singer: song.singer }))
}

function buildDemoRecommendationContent(options) {
  return JSON.stringify(selectDemoSongs(options))
}

module.exports = {
  DEFAULT_MIX,
  DEMO_LIBRARY,
  buildDemoRecommendationContent,
  getDemoDescription,
  selectDemoSongs,
}
