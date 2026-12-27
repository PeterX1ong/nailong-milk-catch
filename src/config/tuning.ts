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
  readonly maxRemainingMs: number
  readonly maxElapsedMs: number
  readonly minSpawnIntervalMs: number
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
  maxRemainingMs: 75000,
  maxElapsedMs: 150000,
  minSpawnIntervalMs: 240,
  sleepMs: 2000,
  comboStep: 10,
  feverMs: 5000,
  feverMultiplier: 3,
  feverIntervalFactor: 0.5,

  drops: Object.freeze([
    d('milk', 60, 10, 1),
    d('gold', 7, 30, 2),
    d('star', 5, 0, 0),
    d('pepper', 17, 0, 0),
    d('clock', 11, 0, 0),
  ]),
  stages: Object.freeze([s(0, 700, 350), s(15, 610, 420), s(30, 520, 490), s(45, 440, 570),
    s(60, 390, 640),
    s(75, 350, 710),
    s(90, 320, 780),
  ]),
})

/** 纯表现层常量 (颜色/字号/动画), 不影响玩法数值 */
export const UI = Object.freeze({
  /** 按难度档位切换的天空渐变 [顶, 底]: 清晨蓝 → 正午亮蓝 → 黄昏橙粉 → 暮色紫蓝 → 深紫暮色 → 夜空 → 夜空(云加速) */
  skyStages: [
    [0x9fd8ff, 0xe3f5ff],
    [0x3f9bf5, 0xa6dcff],
    [0xf2786a, 0xffcfae],
    [0x3d3585, 0x9a8fe0],
    [0x24195c, 0x6a4fa8],
    [0x0b1033, 0x2a2f6b],
    [0x0b1033, 0x2a2f6b],
  ] as ReadonlyArray<readonly [number, number]>,
  /** 狂热暖色渐变 [顶, 底] 与混合强度 */
  feverSky: [0xff8a3c, 0xffe27a] as readonly [number, number],
  feverSkyMix: 0.75,
  skyBlendPerSec: 1.2, // 档位切换渐变速度 (档位/秒)
  feverBlendPerSec: 4,
  sleepBlendPerSec: 5,
  sleepDim: 0.38,
  cloudDriftPxPerSec: 6,
  /** 第 7 档 (封顶档) 云漂移倍率 */
  cloudDriftFastFactor: 3,
  /** 星星点缀: 档位位置从 starsFromStage 渐显, 到 starsFromStage+1 全显 */
  starsFromStage: 4,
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
