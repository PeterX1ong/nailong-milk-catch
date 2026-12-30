// 背景音乐: 乐谱 (纯数据) + lookahead 调度核心 (不依赖 DOM/WebAudio)。
// 网页版 (src/scenes/sfx.ts) 与微信小游戏版 (minigame/src/audio.ts) 共用, 各端只需提供 BgmBackend。
// 风格: C 大调五声音阶旋律 + C-Am-F-G 和弦进行 + 简单低音线; 8 小节 x 8 步 = 64 步, 0.25s/步 = 16s 无缝循环。

export type BgmWave = 'sine' | 'square' | 'sawtooth' | 'triangle'

/** 后端: now() 返回音频时钟秒数 (上下文不可用/静音时返回 null); note() 在绝对时间 t 安排一个音 */
export interface BgmBackend {
  now(): number | null
  note(t: number, freq: number, dur: number, wave: BgmWave, vol: number, to?: number): void
}

export interface BgmTimer {
  set(fn: () => void, ms: number): unknown
  clear(id: unknown): void
}

export type BgmMood = 'menu' | 'play' | 'result'

export const BGM = Object.freeze({
  stepsPerBar: 8,
  stepSec: 0.25, // 120 BPM 的八分音符
  lookaheadSec: 0.25, // 每次 tick 向前安排多远
  tickMs: 60, // 调度器唤醒间隔
  startDelaySec: 0.06,
  melodyBaseHz: 523.25, // C5
  bassBaseHz: 130.81, // C3
  // 音量: 远低于音效 (音效 0.05~0.14)
  melodyVol: 0.045,
  arpVol: 0.02,
  bassVol: 0.05,
  percVol: 0.04,
  moodGain: { menu: 1, play: 1, result: 0.4 } as Record<BgmMood, number>,
  // 狂热: 加速 + 升 2 个半音 + 加打击乐层 + 略增音量
  feverTempo: 1.25,
  feverSemitones: 2,
  feverGain: 1.15,
})

/** 和弦进行 (每小节一个), 根音相对 C 的半音, 和弦音相对 C 的半音 (均落在 C 大调内) */
export const CHORDS: ReadonlyArray<{ name: string; root: number; tones: readonly number[] }> = [
  { name: 'C', root: 0, tones: [0, 4, 7] },
  { name: 'Am', root: -3, tones: [-3, 0, 4] },
  { name: 'F', root: -7, tones: [-7, -3, 0] },
  { name: 'G', root: -5, tones: [-5, -1, 2] },
]

/** 8 小节: 前 4 小节主旋律, 后 4 小节变奏; 数值为相对 C5 的半音, null 为休止 */
const _ = null
export const MELODY: ReadonlyArray<number | null> = [
  // A 段: C Am F G
  4, _, 7, 4, 9, _, 7, 4,
  4, _, 9, 7, 4, _, 2, 0,
  0, _, 4, 9, 7, _, 4, 2,
  2, 4, 7, _, 9, 7, 4, 2,
  // B 段 (高八度味道的变奏)
  7, _, 12, 9, 7, _, 4, 7,
  9, _, 12, 9, 7, _, 4, 0,
  9, _, 7, 4, 2, 4, 7, 9,
  7, _, 4, 2, 0, _, _, _,
]

export const LOOP_STEPS = MELODY.length
export const LOOP_BARS = LOOP_STEPS / BGM.stepsPerBar
export const loopSeconds = (tempo = 1): number => (LOOP_STEPS * BGM.stepSec) / tempo

const hz = (base: number, semis: number): number => base * 2 ** (semis / 12)

export interface BgmNote {
  at: number // 相对该步起点的秒数 (未除速度)
  freq: number
  dur: number
  wave: BgmWave
  vol: number
  to?: number
}

/** 纯函数: 某一步 (0..LOOP_STEPS-1) 应发出的所有音 (基础音量, 未乘情绪/狂热增益) */
export function notesForStep(step: number, fever: boolean): BgmNote[] {
  const s = ((step % LOOP_STEPS) + LOOP_STEPS) % LOOP_STEPS
  const bar = Math.floor(s / BGM.stepsPerBar)
  const beat = s % BGM.stepsPerBar
  const chord = CHORDS[bar % CHORDS.length]
  const shift = fever ? BGM.feverSemitones : 0
  const out: BgmNote[] = []

  const m = MELODY[s]
  if (m !== null) out.push({ at: 0, freq: hz(BGM.melodyBaseHz, m + shift), dur: 0.22, wave: 'triangle', vol: BGM.melodyVol })

  // 低音: 1、3 拍根音, 2、4 拍五度
  if (beat === 0 || beat === 4) out.push({ at: 0, freq: hz(BGM.bassBaseHz, chord.root + shift), dur: 0.4, wave: 'sine', vol: BGM.bassVol })
  else if (beat === 2 || beat === 6) out.push({ at: 0, freq: hz(BGM.bassBaseHz, chord.root + 7 + shift), dur: 0.2, wave: 'sine', vol: BGM.bassVol * 0.8 })

  // 和弦分解: 反拍轻轻点缀
  if (beat % 2 === 1) {
    const tone = chord.tones[((beat - 1) / 2) % chord.tones.length]
    out.push({ at: 0, freq: hz(BGM.melodyBaseHz, tone + shift), dur: 0.16, wave: 'sine', vol: BGM.arpVol })
  }

  if (fever) {
    if (beat === 0 || beat === 4) out.push({ at: 0, freq: 150, to: 45, dur: 0.12, wave: 'sine', vol: BGM.percVol * 1.6 }) // 底鼓
    if (beat % 2 === 1) out.push({ at: 0, freq: 7000, dur: 0.03, wave: 'square', vol: BGM.percVol * 0.35 }) // 踩镲
  }
  return out
}

export interface Bgm {
  /** 首次用户交互后调用: 允许开始播放 */
  start(): void
  setMuted(v: boolean): void
  /** 页面隐藏 / onHide */
  pause(): void
  /** 页面恢复 / onShow */
  resume(): void
  setMood(m: BgmMood): void
  setFever(on: boolean): void
  /** 调度一次 (定时器调用; 测试可手动调用) */
  tick(): void
  readonly running: boolean
}

const defaultTimer: BgmTimer = {
  // 环境没有 setInterval 时降级为无 BGM (不影响玩法)
  set: (fn, ms) => (typeof setInterval === 'function' ? setInterval(fn, ms) : null),
  clear: (id) => {
    if (id !== null && typeof clearInterval === 'function') clearInterval(id as ReturnType<typeof setInterval>)
  },
}

export function createBgm(backend: BgmBackend, timer: BgmTimer = defaultTimer): Bgm {
  let started = false
  let muted = false
  let paused = false
  let mood: BgmMood = 'menu'
  let fever = false
  let step = 0
  let nextTime: number | null = null
  let timerId: unknown = null

  const shouldRun = (): boolean => started && !muted && !paused

  function sync(): void {
    if (shouldRun()) {
      if (timerId === null) {
        nextTime = null // 重新对齐音频时钟, 不补播错过的步
        timerId = timer.set(tick, BGM.tickMs)
        tick()
      }
    } else if (timerId !== null) {
      timer.clear(timerId)
      timerId = null
      nextTime = null
    }
  }

  function tick(): void {
    if (!shouldRun()) return
    const now = backend.now()
    if (now === null) {
      nextTime = null
      return
    }
    if (nextTime === null || nextTime < now - 0.5) nextTime = now + BGM.startDelaySec // 首次或严重落后 (切后台后) 重新对齐
    const tempo = fever ? BGM.feverTempo : 1
    const gain = BGM.moodGain[mood] * (fever ? BGM.feverGain : 1)
    while (nextTime < now + BGM.lookaheadSec) {
      for (const n of notesForStep(step, fever)) {
        backend.note(nextTime + n.at / tempo, n.freq, n.dur / tempo, n.wave, n.vol * gain, n.to)
      }
      step = (step + 1) % LOOP_STEPS
      nextTime += BGM.stepSec / tempo
    }
  }

  return {
    start() {
      started = true
      sync()
    },
    setMuted(v) {
      muted = v
      sync()
    },
    pause() {
      paused = true
      sync()
    },
    resume() {
      paused = false
      sync()
    },
    setMood(m) {
      mood = m
    },
    setFever(on) {
      fever = on
    },
    tick,
    get running() {
      return timerId !== null
    },
  }
}
