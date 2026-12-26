import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/config/tuning'
import type { Drop } from '../src/game/types'
import { createRound } from '../src/game/round'
import type { State } from '../src/game/types'

/** 可复现的伪随机 (mulberry32) */
function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * 完美玩家上限: 角色可瞬移 (现实中做不到, 所以是理论上界)。
 * 每 5ms 一步, 站到最早到线的物品下方: 奶瓶/金瓶/星星去接, 辣椒/闹钟则躲开。
 */
/** 模拟上限: 10 分钟 (星星加时让完美玩家理论上可无限续命, 见 PR 说明) */
const SIM_CAP_MS = 600000

function perfectRun(seed: number) {
  const round = createRound(mulberry32(seed))
  let last = null as unknown as State
  let ends = 0
  let pointsSum = 0
  const seen = new Set<number>()
  let dup = false
  round.on('round:update', (s) => (last = s))
  round.on('round:end', () => ends++)
  round.on('drop:resolve', (e) => {
    if (seen.has(e.id)) dup = true
    seen.add(e.id)
    pointsSum += e.points
  })
  round.start()
  let at60 = -1
  while (last.end === null && last.elapsedMs < SIM_CAP_MS) {
    if (at60 < 0 && last.elapsedMs >= 60000) at60 = last.score
    const s = last
    const eta = (d: Drop) => (TUNING.catchY - d.y) / d.speed
    const next = [...s.drops].sort((a, b) => eta(a) - eta(b))[0]
    let target = s.playerX
    if (next) {
      if (next.kind === 'pepper' || next.kind === 'clock') {
        target = Math.abs(next.x - TUNING.width / 2) > TUNING.catchHalfWidth ? TUNING.width / 2 : next.x < TUNING.width / 2 ? TUNING.width - 20 : 20
      } else target = next.x
    }
    round.step(5, { dragDx: target - s.playerX, axis: 0 })
  }
  return { state: last, ends, dup, pointsSum, at60 }
}

describe('分数上限排查 (issue #8 §0)', () => {
  const runs = Array.from({ length: 30 }, (_, i) => perfectRun(1000 + i))

  it('完美瞬移玩家: 名义 60 秒内分数远低于 10000; 并输出续命情况供 PR 说明引用', () => {
    const at60 = runs.map((r) => r.at60)
    const alive = runs.filter((r) => r.state.end === null).length
    const mean = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)
    console.log(
      `perfect@60s: min=${Math.min(...at60)} max=${Math.max(...at60)} mean=${mean(at60)}; ` +
        `10min score: mean=${mean(runs.map((r) => r.state.score))}; 仍存活于10分钟上限: ${alive}/${runs.length}`,
    )
    expect(Math.max(...at60)).toBeLessThan(10000)
  })

  it('无重复结算: 每局只发一次 round:end, 每件物品只结算一次, 总分=各事件加分之和', () => {
    for (const r of runs) {
      expect(r.ends).toBe(r.state.end === null ? 0 : 1) // 只发一次 (未结束者为 0)
      expect(r.dup).toBe(false)
      expect(r.pointsSum).toBe(r.state.score)
    }
  })
})
