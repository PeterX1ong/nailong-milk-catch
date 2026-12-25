import { TUNING, type Tuning } from '../config/tuning'
import type { Kind, State } from './types'

export function createInitialState(tuning: Tuning = TUNING): State {
  return {
    elapsedMs: 0,
    remainingMs: tuning.roundMs,
    hearts: tuning.hearts,
    score: 0,
    combo: 0,
    maxCombo: 0,
    feverUntilMs: 0,
    sleepUntilMs: 0,
    playerX: tuning.width / 2,
    drops: [],
    nextSpawnMs: 0,
    end: null,
  }
}

/** 以 state.elapsedMs 为当前时刻结算一次命中/漏接, 不修改输入 */
export function resolveDrop(
  state: State,
  kind: Kind,
  caught: boolean,
  tuning: Tuning = TUNING,
): State {
  const next: State = { ...state, drops: [...state.drops] }
  if (state.end !== null) return next
  const spec = tuning.drops.find((row) => row.kind === kind)
  if (!spec) return next

  if (!caught) {
    if (spec.comboGain > 0) next.combo = 0 // 漏瓶断连, 不扣心; 其余类型漏接无影响
    return next
  }

  switch (kind) {
    case 'milk':
    case 'gold': {
      // 先按命中前的倍率计分, 再加连击
      const fever = state.elapsedMs < state.feverUntilMs
      next.score += spec.points * (fever ? tuning.feverMultiplier : 1)
      next.combo += spec.comboGain
      next.maxCombo = Math.max(next.maxCombo, next.combo)
      if (Math.floor(next.combo / tuning.comboStep) > Math.floor(state.combo / tuning.comboStep)) {
        next.feverUntilMs = state.elapsedMs + tuning.feverMs
      }
      break
    }
    case 'star':
      next.remainingMs = Math.min(tuning.maxRemainingMs, state.remainingMs + tuning.starMs)
      break
    case 'pepper':
      next.hearts = Math.max(0, state.hearts - 1)
      next.combo = 0
      next.feverUntilMs = 0 // 吃辣椒同时结束狂热
      if (next.hearts === 0) next.end = 'hearts'
      break
    case 'clock':
      next.sleepUntilMs = state.elapsedMs + tuning.sleepMs
      break
  }
  return next
}
