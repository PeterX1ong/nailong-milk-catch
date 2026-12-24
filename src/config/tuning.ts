// 唯一调参来源。数值全部来自 docs/GAME_DESIGN.md, 不要在别处写魔法数字。
import type { DropSpec, Stage } from '../game/types'

export interface Tuning {
  // 画布与移动 (px, px/s)
  readonly width: number
  readonly height: number
  readonly catchY: number
  readonly catchHalfWidth: number
  readonly spawnMargin: number
  readonly keyboardSpeed: number
  // 局内 (ms)
  readonly roundMs: number
  readonly hearts: number
  readonly starMs: number
  readonly sleepMs: number
  readonly comboStep: number
  readonly feverMs: number
  readonly feverMultiplier: number
  readonly feverIntervalFactor: number
  readonly drops: readonly DropSpec[]
  readonly stages: readonly Stage[]
}

const s = (fromSec: number, intervalMs: number, speed: number): Stage =>
  Object.freeze({ fromMs: fromSec * 1000, intervalMs, speed })
const d = (kind: DropSpec['kind'], weight: number, points: number, comboGain: number): DropSpec =>
  Object.freeze({ kind, weight, points, comboGain })

export const TUNING: Tuning = Object.freeze({
  width: 360,
  height: 640,
  catchY: 560,
  catchHalfWidth: 36,
  spawnMargin: 20,
  keyboardSpeed: 420,

  roundMs: 60000,
  hearts: 3,
  starMs: 5000,
  sleepMs: 2000,
  comboStep: 10,
  feverMs: 5000,
  feverMultiplier: 2,
  feverIntervalFactor: 0.75,

  drops: Object.freeze([
    d('milk', 65, 10, 1),
    d('gold', 10, 30, 2),
    d('star', 5, 0, 0),
    d('pepper', 12, 0, 0),
    d('clock', 8, 0, 0),
  ]),
  stages: Object.freeze([s(0, 1000, 160), s(15, 880, 200), s(30, 760, 240), s(45, 640, 280)]),
})

/** 纯表现层常量 (颜色/字号/动画), 不影响玩法数值 */
export const UI = Object.freeze({
  skyColor: 0xbfe6ff,
  creamColor: 0xfff3b0,
  dragonColor: 0xffd93d,
  dragonShade: 0xf4b400,
  textColor: '#5a4300',
  accentColor: '#2b7bd6',
  dangerColor: '#d62b2b',
  fontFamily: 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif',
  dragonCenterY: 592,
  dropRadius: 18,
  popupMs: 700,
  shakeMs: 160,
  shakeIntensity: 0.008,
})
