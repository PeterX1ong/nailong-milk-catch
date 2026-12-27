// 极薄的 Canvas 2D 绘制辅助: 颜色用 0xRRGGBB + alpha, 圆角/椭圆/三角形一行调用。
// 不使用 ctx.roundRect (部分基础库缺失), 全部用 arc/arcTo/ellipse 基础 API。

export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k

export function mix(c1: number, c2: number, k: number): number {
  const r = lerp((c1 >> 16) & 255, (c2 >> 16) & 255, k)
  const g = lerp((c1 >> 8) & 255, (c2 >> 8) & 255, k)
  const b = lerp(c1 & 255, c2 & 255, k)
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)
}

export const css = (c: number, a = 1): string =>
  `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`

export class Gfx {
  constructor(readonly ctx: CanvasRenderingContext2D) {}

  fillStyle(c: number, a = 1): void {
    this.ctx.fillStyle = css(c, a)
  }
  lineStyle(w: number, c: number, a = 1): void {
    this.ctx.lineWidth = w
    this.ctx.strokeStyle = css(c, a)
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    this.ctx.fillRect(x, y, w, h)
  }
  fillCircle(x: number, y: number, r: number): void {
    const c = this.ctx
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  /** w/h 为完整宽高 */
  fillEllipse(x: number, y: number, w: number, h: number): void {
    const c = this.ctx
    c.beginPath()
    c.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2)
    c.fill()
  }
  fillTriangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): void {
    this.polygon([[x1, y1], [x2, y2], [x3, y3]])
    this.ctx.fill()
  }
  private rrect(x: number, y: number, w: number, h: number, r: number): void {
    const c = this.ctx
    c.beginPath()
    c.moveTo(x + r, y)
    c.arcTo(x + w, y, x + w, y + h, r)
    c.arcTo(x + w, y + h, x, y + h, r)
    c.arcTo(x, y + h, x, y, r)
    c.arcTo(x, y, x + w, y, r)
    c.closePath()
  }
  fillRoundedRect(x: number, y: number, w: number, h: number, r: number): void {
    this.rrect(x, y, w, h, r)
    this.ctx.fill()
  }
  strokeRoundedRect(x: number, y: number, w: number, h: number, r: number): void {
    this.rrect(x, y, w, h, r)
    this.ctx.stroke()
  }
  polygon(pts: ReadonlyArray<readonly [number, number]>): void {
    const c = this.ctx
    c.beginPath()
    pts.forEach(([px, py], i) => (i === 0 ? c.moveTo(px, py) : c.lineTo(px, py)))
    c.closePath()
  }
  /** 折线, 多段 [x1,y1,x2,y2] */
  strokeLines(segs: ReadonlyArray<readonly [number, number, number, number]>): void {
    const c = this.ctx
    c.beginPath()
    for (const [x1, y1, x2, y2] of segs) {
      c.moveTo(x1, y1)
      c.lineTo(x2, y2)
    }
    c.stroke()
  }
}
