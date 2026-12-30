// 微信小游戏音效: 复用 src/audio/recipes.ts 的配方, 用 wx.createWebAudioContext 合成。
// 静音时不创建上下文、不播放; 首次触摸后才创建 (与网页版一致)。
import { createBgm } from '../../src/audio/bgm'
import { createSfx, MUTE_KEY, type ToneOpt } from '../../src/audio/recipes'
import { storage } from './storage'

let muted = storage.getItem(MUTE_KEY) === '1'
let unlocked = false
let ctx: WxWebAudioContext | null = null

export const isMuted = (): boolean => muted

export function toggleMuted(): boolean {
  muted = !muted
  bgm.setMuted(muted)
  try {
    storage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    /* 存储不可用: 仅保留内存状态 */
  }
  return muted
}

function getCtx(): WxWebAudioContext | null {
  if (muted || !unlocked) return null
  if (!ctx) {
    try {
      ctx = wx.createWebAudioContext()
    } catch {
      return null
    }
  }
  return ctx
}

export function unlock(): void {
  unlocked = true
  const c = getCtx()
  if (c && c.state === 'suspended') void c.resume?.()
  bgm.start()
}

/** 从后台恢复后重新 resume (iOS 切后台会挂起) */
export function resumeAudio(): void {
  const c = getCtx()
  if (c && c.state !== 'running') void c.resume?.()
  bgm.resume()
}

/** 小游戏进入后台: 暂停 BGM 调度 */
export function pauseAudio(): void {
  bgm.pause()
}

function tone(freq: number, dur: number, opt: ToneOpt = {}): void {
  const c = getCtx()
  if (!c) return
  try {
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
    o.connect(g)
    g.connect(c.destination)
    o.start(t0)
    o.stop(t0 + dur + 0.02)
  } catch {
    /* 音频失败不影响玩法 */
  }
}

export const sfx = createSfx(tone)

export const bgm = createBgm({
  now: () => getCtx()?.currentTime ?? null,
  note(t, freq, dur, wave, vol, to) {
    const c = getCtx()
    if (!c) return
    try {
      const o = c.createOscillator()
      const g = c.createGain()
      o.type = wave
      o.frequency.setValueAtTime(freq, t)
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(vol, t + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      o.connect(g)
      g.connect(c.destination)
      o.start(t)
      o.stop(t + dur + 0.02)
    } catch {
      /* 音频失败不影响玩法 */
    }
  },
})
bgm.setMuted(muted)
