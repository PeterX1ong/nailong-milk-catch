// 角色与掉落物的代码绘制 (原创小黄龙, 无外部素材)
import Phaser from 'phaser'
import { TUNING, UI } from '../config/tuning'
import type { Drop } from '../game/types'

type G = Phaser.GameObjects.Graphics

export function drawBackground(g: G): void {
  g.fillStyle(UI.skyColor, 1)
  g.fillRect(0, 0, TUNING.width, TUNING.height)
  g.fillStyle(0xffffff, 0.55)
  for (const [x, y, r] of [[60, 120, 26], [96, 128, 20], [280, 220, 24], [250, 228, 18], [90, 380, 22]]) {
    g.fillCircle(x, y, r)
  }
  g.fillStyle(UI.creamColor, 1)
  g.fillRoundedRect(-20, TUNING.catchY + 12, TUNING.width + 40, TUNING.height, 24)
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
  // 尾巴
  g.fillStyle(UI.dragonShade, 1)
  g.fillTriangle(x + 26, cy + 14, x + 48, cy + 4, x + 34, cy + 30)
  // 身体
  g.fillStyle(UI.dragonColor, 1)
  g.fillCircle(x, cy, 34)
  g.fillStyle(0xfff3b0, 1)
  g.fillEllipse(x, cy + 12, 40, 26) // 肚皮
  // 小角与背鳍
  g.fillStyle(UI.dragonShade, 1)
  g.fillTriangle(x - 16, cy - 28, x - 8, cy - 28, x - 13, cy - 42)
  g.fillTriangle(x + 8, cy - 28, x + 16, cy - 28, x + 13, cy - 42)
  // 脸
  g.lineStyle(3, 0x5a4300, 1)
  if (sleeping) {
    g.beginPath()
    g.moveTo(x - 17, cy - 6)
    g.lineTo(x - 7, cy - 6)
    g.moveTo(x + 7, cy - 6)
    g.lineTo(x + 17, cy - 6)
    g.strokePath()
  } else {
    g.fillStyle(0x3a2a00, 1)
    g.fillCircle(x - 12, cy - 6, 4)
    g.fillCircle(x + 12, cy - 6, 4)
    g.fillStyle(0xffffff, 1)
    g.fillCircle(x - 11, cy - 7, 1.3)
    g.fillCircle(x + 13, cy - 7, 1.3)
  }
  g.fillStyle(0xff9c9c, 0.7)
  g.fillCircle(x - 22, cy + 3, 5)
  g.fillCircle(x + 22, cy + 3, 5)
  // 嘴 (睡眠闭嘴, 否则张开接奶瓶)
  if (sleeping) {
    g.beginPath()
    g.moveTo(x - 6, cy + 6)
    g.lineTo(x + 6, cy + 6)
    g.strokePath()
  } else {
    g.fillStyle(0x8a3b1d, 1)
    g.fillEllipse(x, cy + 6, 16, 12)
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
