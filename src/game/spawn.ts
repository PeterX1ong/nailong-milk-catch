import { TUNING } from '../config/tuning'
import type { DropSpec, Kind, Stage } from './types'

/** 按起始时间取最后一个符合的档位 */
export function stageAt(elapsedMs: number, stages: readonly Stage[] = TUNING.stages): Stage {
  let found = stages[0]
  for (const st of stages) if (elapsedMs >= st.fromMs) found = st
  return found
}

/** 按表顺序累计权重, 区间左闭右开 */
export function pickKind(u: number, drops: readonly DropSpec[] = TUNING.drops): Kind {
  const total = drops.reduce((sum, row) => sum + row.weight, 0)
  let acc = 0
  for (const row of drops) {
    acc += row.weight
    // 用除法而非 u*total, 保证 0.65/0.75/0.8/0.92 等边界与字面量逐位一致
    if (u < acc / total) return row.kind
  }
  return drops[drops.length - 1].kind
}

/** x = spawnMargin + (width - 2*spawnMargin) * v */
export function spawnX(v: number, t: { width: number; spawnMargin: number } = TUNING): number {
  return t.spawnMargin + (t.width - 2 * t.spawnMargin) * v
}

/** 下一次生成间隔: max(档位间隔 × (狂热 ? 系数 : 1), 下限) */
export function spawnInterval(
  stage: Stage,
  fever: boolean,
  factor: number = TUNING.feverIntervalFactor,
  minMs: number = TUNING.minSpawnIntervalMs,
): number {
  return Math.max(fever ? stage.intervalMs * factor : stage.intervalMs, minMs)
}
