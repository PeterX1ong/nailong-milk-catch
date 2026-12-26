// WebAudio 合成音效 (无音频素材文件)。逻辑层不依赖本模块; 仅 GameScene 调用。
// 静音时不创建 AudioContext、不播放; 首次用户交互时才创建/解锁。

export const MUTE_KEY = 'nailong-milk-catch:muted:v1'

type Wave = OscillatorType
type Ctx = AudioContext

const Ctor: typeof AudioContext | undefined =
  typeof window === 'undefined'
    ? undefined
    : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

let muted = loadMuted()
let ctx: Ctx | null = null
let unlocked = false

export const isMuted = (): boolean => muted

export function setMuted(v: boolean): void {
  muted = v
  try {
    localStorage.setItem(MUTE_KEY, v ? '1' : '0')
  } catch {
    /* 存储不可用: 仅保留内存状态 */
  }
}

export function toggleMuted(): boolean {
  setMuted(!muted)
  return muted
}

/** 首次指针/按键交互时调用: 解锁 AudioContext (静音时不创建) */
export function unlock(): void {
  unlocked = true
  if (muted) return
  const c = getCtx()
  if (c && c.state === 'suspended') void c.resume()
}

function getCtx(): Ctx | null {
  if (muted || !unlocked || !Ctor) return null
  if (!ctx) {
    try {
      ctx = new Ctor()
    } catch {
      return null
    }
  }
  return ctx
}

/** 单个音: 起止频率滑动, 指数衰减包络 */
function tone(freq: number, dur: number, opt: { wave?: Wave; to?: number; vol?: number; at?: number } = {}): void {
  const c = getCtx()
  if (!c) return
  const t0 = c.currentTime + (opt.at ?? 0)
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = opt.wave ?? 'sine'
  o.frequency.setValueAtTime(freq, t0)
  if (opt.to) o.frequency.exponentialRampToValueAtTime(opt.to, t0 + dur)
  const v = opt.vol ?? 0.12
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(v, t0 + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g).connect(c.destination)
  o.start(t0)
  o.stop(t0 + dur + 0.02)
}

const semis = (base: number, n: number): number => base * 2 ** (n / 12)

export const sfx = {
  /** 接奶瓶: 短促上行音, 音高随连击升高 (最多升 12 个半音) */
  milk(combo: number): void {
    const f = semis(520, Math.min(12, combo % 13))
    tone(f, 0.1, { wave: 'triangle', to: f * 1.5 })
  },
  /** 金奶瓶: 小琶音 */
  gold(): void {
    ;[0, 4, 7, 12].forEach((n, i) => tone(semis(660, n), 0.14, { wave: 'triangle', at: i * 0.055 }))
  },
  /** 星星: 清脆铃声 */
  star(): void {
    tone(1568, 0.5, { wave: 'sine', vol: 0.1 })
    tone(2349, 0.4, { wave: 'sine', vol: 0.06, at: 0.02 })
    tone(3136, 0.3, { wave: 'sine', vol: 0.04, at: 0.04 })
  },
  /** 辣椒: 低沉嗡鸣 */
  pepper(): void {
    tone(110, 0.35, { wave: 'sawtooth', to: 70, vol: 0.14 })
    tone(116, 0.35, { wave: 'square', to: 74, vol: 0.05 })
  },
  /** 闹钟: 下行催眠音 */
  clock(): void {
    ;[0, -3, -7, -12].forEach((n, i) => tone(semis(700, n), 0.22, { wave: 'sine', at: i * 0.12 }))
  },
  /** 狂热触发: 小号角 */
  fever(): void {
    const seq: Array<[number, number]> = [[0, 0], [0, 0.12], [5, 0.24], [9, 0.4]]
    for (const [n, at] of seq) tone(semis(392, n), at === 0.4 ? 0.4 : 0.14, { wave: 'sawtooth', vol: 0.07, at })
  },
  /** 结算: 结束音 */
  end(): void {
    ;[0, -4, -7].forEach((n, i) => tone(semis(523, n), 0.28, { wave: 'triangle', at: i * 0.16 }))
  },
  /** 按钮点击 */
  click(): void {
    tone(880, 0.06, { wave: 'square', vol: 0.05 })
  },
}
