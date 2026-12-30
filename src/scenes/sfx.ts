// WebAudio 合成音效 (无音频素材文件)。逻辑层不依赖本模块; 仅 GameScene 调用。
// 静音时不创建 AudioContext、不播放; 首次用户交互时才创建/解锁。

import { createBgm } from '../audio/bgm'
import { createSfx, MUTE_KEY, type ToneOpt } from '../audio/recipes'

export { MUTE_KEY }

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
  bgm.setMuted(v)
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
  bgm.start()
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
function tone(freq: number, dur: number, opt: ToneOpt = {}): void {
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

export const sfx = createSfx(tone)

/** 背景音乐: 与 sfx 共用 AudioContext 与静音状态 (setMuted/toggleMuted 联动) */
export const bgm = createBgm({
  now: () => getCtx()?.currentTime ?? null,
  note(t, freq, dur, wave, vol, to) {
    const c = getCtx()
    if (!c) return
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = wave
    o.frequency.setValueAtTime(freq, t)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(c.destination)
    o.start(t)
    o.stop(t + dur + 0.02)
  },
})
bgm.setMuted(muted)
