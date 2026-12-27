import { describe, expect, it } from 'vitest'
import { rainbow, rankForScore, rankIndexForScore, rankProgress, RANKS } from '../src/game/rank'
import { drawRankBadge, type BadgeG } from '../src/game/rankBadge'
import { createSfx } from '../src/audio/recipes'

const TABLE: Array<[string, number]> = [
  ['青铜', 0],
  ['白银', 1000],
  ['黄金', 2000],
  ['铂金', 3200],
  ['钻石', 4600],
  ['星耀', 6200],
  ['王者', 8000],
  ['奶瓶之神', 10000],
]

describe('段位表', () => {
  it('与 issue 一致', () => {
    expect(RANKS.map((r) => [r.name, r.min])).toEqual(TABLE)
    expect(RANKS.map((r) => r.css)).toEqual(['#b08d57', '#c0c8d4', '#f5b301', '#7fd4c1', '#4fc3f7', '#a06cd5', '#e63946', '#f5b301'])
  })
  for (let i = 0; i < TABLE.length; i++) {
    const [name, min] = TABLE[i]
    it(`${name}: 下限 ${min}`, () => {
      expect(rankForScore(min).name).toBe(name)
      if (i > 0) expect(rankForScore(min - 1).name).toBe(TABLE[i - 1][0])
    })
  }
  it('极端值', () => {
    expect(rankForScore(-5).name).toBe('青铜')
    expect(rankForScore(Number.NaN).name).toBe('青铜')
    expect(rankIndexForScore(1e9)).toBe(7)
  })
})

describe('段位进度', () => {
  it('段内进度与差分', () => {
    const p = rankProgress(1500)
    expect(p.rank.name).toBe('白银')
    expect(p.next?.name).toBe('黄金')
    expect(p.remaining).toBe(500)
    expect(p.ratio).toBeCloseTo(0.5)
  })
  it('下限处与下限-1', () => {
    expect(rankProgress(2000).remaining).toBe(1200)
    expect(rankProgress(1999).remaining).toBe(1)
  })
  it('王者与奶瓶之神封顶, 隐藏段位不露出', () => {
    for (const s of [8000, 9999, 10000, 50000]) {
      const p = rankProgress(s)
      expect(p.next).toBeNull()
      expect(p.remaining).toBe(0)
      expect(p.ratio).toBe(1)
    }
  })
})

describe('徽章与音效', () => {
  it('每个段位都能绘制且颜色合法', () => {
    const calls: number[] = []
    const g: BadgeG = {
      fillStyle: (c) => calls.push(c),
      fillCircle: () => {},
      fillRect: () => {},
      fillTriangle: () => {},
    }
    for (const r of RANKS) drawRankBadge(g, r, 0, 0, 20, 123)
    expect(calls.length).toBeGreaterThan(RANKS.length)
    expect(calls.every((c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff)).toBe(true)
    for (const t of [0, 500, 1e6]) expect(rainbow(t)).toBeLessThanOrEqual(0xffffff)
  })
  it('晋升音效可用', () => {
    let n = 0
    const sfx = createSfx(() => n++)
    sfx.promote()
    sfx.promoteGrand()
    expect(n).toBeGreaterThan(5)
  })
})
