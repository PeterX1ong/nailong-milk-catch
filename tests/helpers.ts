import { TUNING, type Tuning } from '../src/config/tuning'
import { createRound } from '../src/game/round'
import { createInitialState } from '../src/game/rules'
import type { Events, Input, Kind, Round, Stage, State } from '../src/game/types'

/** u 区间内的代表值 */
export const U: Record<Kind, number> = { milk: 0, gold: 0.65, star: 0.75, pepper: 0.85, clock: 0.95 }
/** x = 20 + 320v 对应的精确 v (二进制可精确表示) */
export const V = { x20: 0, x100: 0.25, x180: 0.5, x260: 0.75, x340: 1 - 2 ** -20 }

/** 注入随机序列: 先给出的 [u,v] 对依次取用, 之后恒为 tail (默认 0 → 奶瓶 x=20, 不会被站在 180 的角色接住) */
export function rngOf(pairs: Array<[number, number]>, tail = 0): () => number {
  const flat = pairs.flat()
  let i = 0
  return () => (i < flat.length ? flat[i++] : tail)
}
export const drop = (kind: Kind, v: number): [number, number] => [U[kind], v]

export const idle: Input = { dragDx: null, axis: 0 }

export function tuned(over: Partial<Tuning> & { stages?: Stage[] }): Tuning {
  return { ...TUNING, ...over }
}

type Log = { [K in keyof Events]: Events[K][] } & { order: Array<keyof Events> }

export function record(round: Round): Log {
  const log = {
    'drop:spawn': [],
    'drop:resolve': [],
    'fever:start': [],
    'round:update': [],
    'round:end': [],
    order: [],
  } as Log
  const names = ['drop:spawn', 'drop:resolve', 'fever:start', 'round:update', 'round:end'] as const
  for (const n of names) {
    round.on(n, ((p: unknown) => {
      ;(log[n] as unknown[]).push(p)
      log.order.push(n)
    }) as never)
  }
  return log
}

/** 创建、订阅、启动; 返回回合与最近快照读取器 */
export function boot(rng: () => number, tuning: Tuning = TUNING) {
  const round = createRound(rng, tuning)
  const log = record(round)
  let last: State = createInitialState(tuning)
  round.on('round:update', (s) => (last = s))
  round.start()
  return {
    round,
    log,
    state: () => last,
    /** 推进 ms 毫秒 (可一次性大步长) */
    run: (ms: number, input: Input = idle) => round.step(ms, input),
  }
}

/** 规则层测试用状态 */
export const stateAt = (over: Partial<State> = {}): State => ({ ...createInitialState(), ...over })
