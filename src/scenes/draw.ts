// 角色与掉落物的代码绘制 (原创小黄龙, 无外部素材)
import Phaser from 'phaser'
import { TUNING, UI } from '../config/tuning'
import type { Drop } from '../game/types'

type G = Phaser.GameObjects.Graphics

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k
function mix(c1: number, c2: number, k: number): number {
  const r = lerp((c1 >> 16) & 255, (c2 >> 16) & 255, k)
  const gr = lerp((c1 >> 8) & 255, (c2 >> 8) & 255, k)
  const b = lerp(c1 & 255, c2 & 255, k)
  return (Math.round(r) << 16) | (Math.round(gr) << 8) | Math.round(b)
}

export type BgState = {
  /** 连续档位位置 0..6, 小数部分为向下一档的过渡 */
  stage: number
  /** 狂热混合 0..1 */
  fever: number
  tMs: number
  /** 云累计漂移像素 (由场景按档位速度积分, 避免变速时跳动); 缺省按 tMs 匀速 */
  cloudDrift?: number
}

const SKY_BANDS = 32

/** 天空渐变 (分条近似) + 缓慢漂移的云 + 山丘 + 奶油地面, 全部代码绘制 */
export function drawBackground(g: G, bg: BgState = { stage: 0, fever: 0, tMs: 0 }): void {
  const sk = UI.skyStages
  const lo = Math.max(0, Math.min(sk.length - 1, Math.floor(bg.stage)))
  const hi = Math.min(sk.length - 1, lo + 1)
  const k = Math.max(0, Math.min(1, bg.stage - lo))
  const top = mix(mix(sk[lo][0], sk[hi][0], k), UI.feverSky[0], bg.fever * UI.feverSkyMix)
  const bot = mix(mix(sk[lo][1], sk[hi][1], k), UI.feverSky[1], bg.fever * UI.feverSkyMix)
  const h = TUNING.height / SKY_BANDS
  for (let i = 0; i < SKY_BANDS; i++) {
    g.fillStyle(mix(top, bot, i / (SKY_BANDS - 1)), 1)
    g.fillRect(0, i * h, TUNING.width, h + 1)
  }
  // 星星点缀: 夜空档渐显, 轻微闪烁
  const starA = Math.max(0, Math.min(1, bg.stage - UI.starsFromStage))
  if (starA > 0.001) {
    for (let i = 0; i < 24; i++) {
      const sx = (i * 97 + 31) % TUNING.width
      const sy = (i * 53 + 17) % (TUNING.catchY - 140)
      const tw = 0.6 + 0.4 * Math.sin(bg.tMs / 400 + i * 1.7)
      g.fillStyle(0xfff6c8, starA * tw)
      g.fillCircle(sx, sy, i % 3 === 0 ? 2 : 1.3)
    }
  }
  // 云朵: 缓慢向右漂移并循环
  const span = TUNING.width + 160
  const drift = bg.cloudDrift ?? (bg.tMs / 1000) * UI.cloudDriftPxPerSec
  g.fillStyle(0xffffff, 0.55)
  for (const [x, y, r] of [[60, 120, 26], [96, 128, 20], [280, 220, 24], [250, 228, 18], [90, 380, 22]]) {
    const cx = ((((x + drift) % span) + span) % span) - 80
    g.fillCircle(cx, y, r)
  }
  // 山丘 (随天色略微变暗)
  const dusk = Math.min(1, bg.stage / 3) // 第 4 档起山丘保持最暗
  g.fillStyle(mix(0x9ddc8a, 0x4f4a8a, dusk), 0.9)
  g.fillEllipse(70, TUNING.catchY + 14, 260, 110)
  g.fillStyle(mix(0x86cf7a, 0x433d7a, dusk), 0.9)
  g.fillEllipse(290, TUNING.catchY + 20, 280, 90)
  g.fillStyle(UI.creamColor, 1)
  g.fillRoundedRect(-20, TUNING.catchY + 12, TUNING.width + 40, TUNING.height, 24)
}

/** 睡眠变暗 (在掉落物之后、角色之前绘制, 角色保持明亮) */
export function drawSleepDim(g: G, amount: number): void {
  if (amount <= 0.001) return
  g.fillStyle(0x0a1030, UI.sleepDim * amount)
  g.fillRect(0, 0, TUNING.width, TUNING.height)
}

/** 狂热屏幕边缘脉冲光晕 */
export function drawFeverGlow(g: G, amount: number, tMs: number): void {
  if (amount <= 0.001) return
  const pulse = 0.6 + 0.4 * Math.sin(tMs / 140)
  const w = TUNING.width
  const hh = TUNING.height
  for (let i = 0; i < 6; i++) {
    const t = 8 + i * 9
    g.fillStyle(0xffb020, (0.16 - i * 0.022) * pulse * amount)
    g.fillRect(0, 0, w, t / 2 + 4)
    g.fillRect(0, hh - t / 2 - 4, w, t / 2 + 4)
    g.fillRect(0, 0, t / 2 + 4, hh)
    g.fillRect(w - t / 2 - 4, 0, t / 2 + 4, hh)
  }
}

export function drawHeart(g: G, x: number, y: number, full: boolean): void {
  g.fillStyle(full ? 0xff5a6a : 0xffffff, full ? 1 : 0.45)
  g.fillCircle(x - 5, y - 3, 6)
  g.fillCircle(x + 5, y - 3, 6)
  g.fillTriangle(x - 10.5, y, x + 10.5, y, x, y + 12)
}

export function drawDragon(g: G, x: number, fever: boolean, sleeping: boolean, tMs: number): void {
  const cy = UI.dragonCenterY
  if (fever) {
    const pulse = 1 + 0.08 * Math.sin(tMs / 90)
    g.fillStyle(0xfff27a, 0.22)
    g.fillCircle(x, cy, 62 * pulse)
    g.fillStyle(0xfff27a, 0.3)
    g.fillCircle(x, cy, 48 * pulse)
  }
  // 原创小黄龙 (头身一体圆润): 亮黄圆身 + 奶油大肚皮 + 绿大眼 + 张口笑 + 粉肉垫棕爪 + 小尾巴;
  // 头顶小绿叶芽是本作角色的原创识别点。无角/背鳍/翅膀。
  const CLAW = 0x8a5a2b
  const PAD = 0xff9fb8
  // 小尾巴 (身后, 略深一点的黄)
  g.fillStyle(UI.dragonShade, 1)
  g.fillEllipse(x + 36, cy + 20, 22, 14)
  g.fillCircle(x + 46, cy + 15, 6)
  // 脚: 黄色圆脚 + 三枚棕色小爪
  for (const s of [-1, 1]) {
    g.fillStyle(UI.dragonColor, 1)
    g.fillEllipse(x + s * 16, cy + 31, 24, 13)
    g.fillStyle(CLAW, 1)
    for (const o of [-6, 0, 6]) g.fillCircle(x + s * 16 + o, cy + 36, 2.2)
  }
  // 圆身 (头身一体, 宽 ≈ 接取宽 72)
  g.fillStyle(UI.dragonColor, 1)
  g.fillEllipse(x, cy, 72, 68)
  // 奶油大椭圆肚皮
  g.fillStyle(0xfff3b0, 1)
  g.fillEllipse(x, cy + 15, 44, 32)
  // 短小手臂: 黄臂 + 粉肉垫 + 棕爪
  for (const s of [-1, 1]) {
    g.fillStyle(UI.dragonColor, 1)
    g.fillCircle(x + s * 35, cy + 8, 8)
    g.fillStyle(PAD, 1)
    g.fillCircle(x + s * 36, cy + 9, 4.5)
    g.fillStyle(CLAW, 1)
    for (const o of [-4, 0, 4]) g.fillCircle(x + s * 41, cy + 9 + o, 2)
  }
  // 头顶小绿叶芽 (原创区分)
  g.fillStyle(0x3f9b3f, 1)
  g.fillRect(x - 1.5, cy - 42, 3, 10)
  g.fillStyle(0x66cc55, 1)
  g.fillEllipse(x - 7, cy - 44, 14, 7)
  g.fillEllipse(x + 7, cy - 47, 14, 7)
  // 眼睛: 大圆绿眼 + 黑瞳孔 + 白高光 (睡眠闭眼)
  if (sleeping) {
    g.lineStyle(3, 0x5a4300, 1)
      g.beginPath()
      g.moveTo(x - 20, cy - 8)
      g.lineTo(x - 7, cy - 8)
      g.moveTo(x + 7, cy - 8)
      g.lineTo(x + 20, cy - 8)
      g.strokePath()
  } else {
    for (const s of [-1, 1]) {
      g.fillStyle(0x4cc04a, 1)
      g.fillCircle(x + s * 14, cy - 8, 9)
      g.fillStyle(0x111111, 1)
      g.fillCircle(x + s * 14, cy - 7, 5)
      g.fillStyle(0xffffff, 1)
      g.fillCircle(x + s * 14 - 2, cy - 10, 2.2)
      g.fillCircle(x + s * 14 + 2, cy - 5, 1)
    }
  }
  g.fillStyle(0xff9c9c, 0.6)
  g.fillCircle(x - 27, cy + 4, 5)
  g.fillCircle(x + 27, cy + 4, 5)
  // 嘴: 睡眠闭嘴, 否则张开的笑口 (深色口腔 + 上排白牙 + 小舌头)
  if (sleeping) {
    g.lineStyle(3, 0x5a4300, 1)
      g.beginPath()
      g.moveTo(x - 6, cy + 5)
      g.lineTo(x + 6, cy + 5)
      g.strokePath()
  } else {
    g.fillStyle(0x6b1f1a, 1)
    g.fillEllipse(x, cy + 8, 24, 16)
    g.fillStyle(0xff8a8a, 1)
    g.fillEllipse(x, cy + 13, 12, 6)
    g.fillStyle(0xffffff, 1)
    g.fillRoundedRect(x - 8, cy + 1, 16, 4, 2)
  }
}

export function drawDrop(g: G, d: Drop): void {
  const { x, y } = d
  switch (d.kind) {
    case 'milk':
    case 'gold': {
      const gold = d.kind === 'gold'
      g.fillStyle(gold ? 0xffc400 : 0xffffff, 1)
      g.fillRoundedRect(x - 10, y - 8, 20, 28, 6)
      g.fillStyle(gold ? 0xfff0a0 : 0xdff1ff, 1)
      g.fillRect(x - 7, y - 1, 14, 14)
      g.fillStyle(gold ? 0xe09a00 : 0xff9cb5, 1)
      g.fillRoundedRect(x - 8, y - 14, 16, 7, 3)
      g.fillEllipse(x, y - 17, 8, 9)
      if (gold) {
        g.lineStyle(2, 0xfff6c0, 1)
        g.strokeRoundedRect(x - 10, y - 8, 20, 28, 6)
      }
      break
    }
    case 'star': {
      g.fillStyle(0xffe14a, 1)
      const pts: Phaser.Math.Vector2[] = []
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 19 : 8
        const a = -Math.PI / 2 + (i * Math.PI) / 5
        pts.push(new Phaser.Math.Vector2(x + r * Math.cos(a), y + r * Math.sin(a)))
      }
      g.fillPoints(pts, true)
      g.lineStyle(2, 0xe09a00, 1)
      g.strokePoints(pts, true)
      break
    }
    case 'pepper': {
      g.fillStyle(0xe02424, 1)
      g.fillEllipse(x, y + 3, 16, 32)
      g.fillStyle(0xff6b5a, 0.8)
      g.fillEllipse(x - 3, y, 4, 18)
      g.fillStyle(0x2e9e3a, 1)
      g.fillRoundedRect(x - 5, y - 17, 10, 7, 3)
      break
    }
    case 'clock': {
      g.fillStyle(0xff7a7a, 1)
      g.fillCircle(x - 12, y - 14, 6)
      g.fillCircle(x + 12, y - 14, 6)
      g.fillStyle(0x4aa3ff, 1)
      g.fillCircle(x, y, 19)
      g.fillStyle(0xffffff, 1)
      g.fillCircle(x, y, 15)
      g.lineStyle(2.5, 0x2b4a7a, 1)
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x, y - 10)
      g.moveTo(x, y)
      g.lineTo(x + 7, y + 3)
      g.strokePath()
      break
    }
  }
}
