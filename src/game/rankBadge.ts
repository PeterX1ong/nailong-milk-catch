// 段位徽章 (盾牌 + 星星), 代码绘制, 无外部素材。
// 只依赖 Phaser Graphics 与微信 Gfx 共有的四个方法, 两端共用同一份绘制。
import { type Rank, rainbow } from './rank'

export interface BadgeG {
  fillStyle(color: number, alpha?: number): unknown
  fillCircle(x: number, y: number, r: number): unknown
  fillRect(x: number, y: number, w: number, h: number): unknown
  fillTriangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): unknown
}

const shade = (c: number, k: number): number => {
  const ch = (s: number) => Math.round(((c >> s) & 255) * k)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

function shield(g: BadgeG, cx: number, cy: number, r: number, color: number, a: number): void {
  g.fillStyle(color, a)
  g.fillRect(cx - r, cy - r, r * 2, r * 0.9)
  g.fillTriangle(cx - r, cy - r + r * 0.9, cx + r, cy - r + r * 0.9, cx, cy + r * 1.15)
}

function star(g: BadgeG, cx: number, cy: number, R: number, color: number, a: number): void {
  const r = R * 0.45
  const p = (i: number, rad: number): [number, number] => {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5
    return [cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]
  }
  g.fillStyle(color, a)
  for (let i = 0; i < 5; i++) {
    const [tx, ty] = p(i * 2, R)
    const [ax, ay] = p(i * 2 - 1, r)
    const [bx, by] = p(i * 2 + 1, r)
    g.fillTriangle(cx, cy, ax, ay, tx, ty)
    g.fillTriangle(cx, cy, tx, ty, bx, by)
  }
}

/** 以 (cx, cy) 为中心, r 为盾牌半宽。奶瓶之神用彩虹流光 + 光晕。 */
export function drawRankBadge(g: BadgeG, rank: Rank, cx: number, cy: number, r: number, tMs = 0, alpha = 1): void {
  const god = rank.id === 'god'
  const base = god ? rainbow(tMs) : rank.color
  if (god) {
    for (let i = 3; i >= 1; i--) {
      g.fillStyle(0xffd23f, (0.12 * alpha * (1 + Math.sin(tMs / 200))) / i)
      g.fillCircle(cx, cy, r * (1.2 + i * 0.25))
    }
  }
  shield(g, cx, cy, r, shade(base, 0.55), alpha) // 外框
  shield(g, cx, cy, r * 0.84, base, alpha)
  shield(g, cx, cy - r * 0.05, r * 0.6, shade(base, 0.8), alpha * 0.55) // 内凹暗面
  star(g, cx, cy - r * 0.1, r * 0.55, god ? 0xffffff : 0xfff8dc, alpha)
  if (rank.grand) {
    // 王者及以上: 两侧小星
    star(g, cx - r * 0.92, cy - r * 0.95, r * 0.22, 0xffd23f, alpha)
    star(g, cx + r * 0.92, cy - r * 0.95, r * 0.22, 0xffd23f, alpha)
  }
}
