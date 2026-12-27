// 段位系统 (逻辑层同源模块): 网页版与微信小游戏版共用。按单局分数判定, 不影响玩法数值。

export interface Rank {
  id: string
  name: string
  /** 分数下限 (含) */
  min: number
  /** 主色 0xRRGGBB (奶瓶之神为基色, 绘制时做彩虹流光) */
  color: number
  /** 文字用 CSS 颜色 */
  css: string
  /** 隐藏段位: 未达成前不在进度提示中露出 */
  hidden?: boolean
  /** 隆重弹窗 (王者及以上) */
  grand?: boolean
}

export const RANKS: readonly Rank[] = [
  { id: 'bronze', name: '青铜', min: 0, color: 0xb08d57, css: '#b08d57' },
  { id: 'silver', name: '白银', min: 1000, color: 0xc0c8d4, css: '#c0c8d4' },
  { id: 'gold', name: '黄金', min: 2000, color: 0xf5b301, css: '#f5b301' },
  { id: 'platinum', name: '铂金', min: 3200, color: 0x7fd4c1, css: '#7fd4c1' },
  { id: 'diamond', name: '钻石', min: 4600, color: 0x4fc3f7, css: '#4fc3f7' },
  { id: 'starlight', name: '星耀', min: 6200, color: 0xa06cd5, css: '#a06cd5' },
  { id: 'king', name: '王者', min: 8000, color: 0xe63946, css: '#e63946', grand: true },
  { id: 'god', name: '奶瓶之神', min: 10000, color: 0xf5b301, css: '#f5b301', hidden: true, grand: true },
]

/** 段位序号: 最大的 min <= score; 非法分数 (负数/NaN) 按最低段位 */
export function rankIndexForScore(score: number): number {
  let idx = 0
  for (let i = 0; i < RANKS.length; i++) if (score >= RANKS[i].min) idx = i
  return idx
}

export const rankForScore = (score: number): Rank => RANKS[rankIndexForScore(score)]

export interface RankProgress {
  rank: Rank
  index: number
  next: Rank | null
  /** 下一个可见段位 (隐藏段位不露出, 为 null 表示封顶) */
  /** 距下一段位还差多少分; 封顶为 0 */
  remaining: number
  /** 当前段内进度 0..1; 已最高为 1 */
  ratio: number
}

export function rankProgress(score: number): RankProgress {
  const s = Number.isFinite(score) ? Math.max(0, score) : 0
  const index = rankIndexForScore(s)
  const rank = RANKS[index]
  const upcoming = RANKS[index + 1] ?? null
  const next = upcoming && !upcoming.hidden ? upcoming : null // 隐藏段位不作为目标露出, 王者即显示封顶
  if (!next) return { rank, index, next: null, remaining: 0, ratio: 1 }
  return { rank, index, next, remaining: next.min - s, ratio: (s - rank.min) / (next.min - rank.min) }
}

/** 彩虹色 (奶瓶之神徽章流光), t 为毫秒 */
export function rainbow(tMs: number, offset = 0): number {
  const h = (((tMs / 1500 + offset) % 1) + 1) % 1
  const f = (n: number) => {
    const k = (n + h * 12) % 12 // HSL(h, 1, 0.6) → RGB
    return Math.round(255 * (0.6 - 0.4 * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return (f(0) << 16) | (f(8) << 8) | f(4)
}
