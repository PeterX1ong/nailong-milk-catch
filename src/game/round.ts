import { TUNING, type Tuning } from '../config/tuning'
import { createInitialState, resolveDrop } from './rules'
import { pickKind, spawnInterval, spawnX, stageAt } from './spawn'
import type { Drop, Events, Input, Round, State } from './types'

type Live = { drop: Drop; t0: number }

/**
 * 每局创建新实例。不依赖 Phaser/DOM/真实时钟: 时间只由 step(dtMs) 推进。
 * tuning 为可选的第二参数 (默认 TUNING), 仅供测试构造精确同刻场景。
 */
export function createRound(rng: () => number, tuning: Tuning = TUNING): Round {
  const listeners = new Map<keyof Events, Set<(p: never) => void>>()
  let state: State = createInitialState(tuning)
  let live: Live[] = []
  let nextId = 1
  let started = false

  const minX = tuning.catchHalfWidth
  const maxX = tuning.width - tuning.catchHalfWidth

  function emit<K extends keyof Events>(name: K, payload: Events[K]): void {
    const set = listeners.get(name) as Set<(p: Events[K]) => void> | undefined
    if (!set) return
    for (const fn of [...set]) fn(payload)
  }

  function snapshot(): State {
    return {
      ...state,
      drops: live.map((l) => ({
        ...l.drop,
        y: (l.drop.speed * (state.elapsedMs - l.t0)) / 1000,
      })),
    }
  }

  // 先乘后除, 使 560*1000/160 等整点时刻在浮点下精确
  const crossMs = (l: Live): number => l.t0 + (tuning.catchY * 1000) / l.drop.speed

  function spawn(t: number): void {
    const stage = stageAt(t, tuning.stages)
    const u = rng()
    const kind = pickKind(u, tuning.drops)
    const v = rng()
    const drop: Drop = { id: nextId++, kind, x: spawnX(v, tuning), y: 0, speed: stage.speed }
    live.push({ drop, t0: t })
    // 按生成时的档位与狂热状态排定下一次; 已预约的生成不因切档/狂热重排
    const fever = t < state.feverUntilMs
    state.nextSpawnMs = t + spawnInterval(stage, fever, tuning.feverIntervalFactor, tuning.minSpawnIntervalMs)
    emit('drop:spawn', { ...drop })
  }

  function advanceTo(t: number, velocity: number): void {
    const dt = t - state.elapsedMs
    const tEnd = state.elapsedMs + state.remainingMs
    state.playerX = Math.min(maxX, Math.max(minX, state.playerX + velocity * dt))
    state.elapsedMs = t
    state.remainingMs = Math.max(0, tEnd - t)
    // 总时长硬上限: 星星续命也不能超过 maxElapsedMs
    if (t >= tuning.maxElapsedMs) state.remainingMs = 0
  }

  function resolveDue(t: number): boolean {
    const due = live.filter((l) => crossMs(l) <= t).sort((a, b) => a.drop.id - b.drop.id)
    for (const l of due) {
      live = live.filter((x) => x !== l)
      const caught = Math.abs(l.drop.x - state.playerX) <= tuning.catchHalfWidth
      const before = state
      state = resolveDrop(before, l.drop.kind, caught, tuning)
      emit('drop:resolve', {
        id: l.drop.id,
        kind: l.drop.kind,
        caught,
        points: state.score - before.score,
      })
      if (state.feverUntilMs > before.feverUntilMs) {
        emit('fever:start', { untilMs: state.feverUntilMs })
      }
      if (state.end !== null) return true // 心数归零: 跳过后续物品和生成
    }
    return false
  }

  return {
    on(name, fn) {
      let set = listeners.get(name)
      if (!set) listeners.set(name, (set = new Set()))
      set.add(fn as (p: never) => void)
      return () => {
        set.delete(fn as (p: never) => void)
      }
    },

    start() {
      if (started) return
      started = true
      spawn(0)
      emit('round:update', snapshot())
    },

    step(dtMs, input: Input) {
      if (!started || state.end !== null || !(dtMs > 0)) return
      const target = state.elapsedMs + dtMs
      // 拖动优先于键盘; 帧内按均匀速度移动
      const move =
        input.dragDx !== null ? input.dragDx : (input.axis * tuning.keyboardSpeed * dtMs) / 1000
      const velocity = move / dtMs

      for (;;) {
        const tEnd = Math.min(state.elapsedMs + state.remainingMs, tuning.maxElapsedMs)
        const sleeping = state.sleepUntilMs > state.elapsedMs
        let tNext = Math.min(target, tEnd, state.nextSpawnMs)
        for (const l of live) tNext = Math.min(tNext, crossMs(l))
        if (sleeping) tNext = Math.min(tNext, state.sleepUntilMs)

        // 睡眠期间移动 (拖动与键盘) 无效, 位移被丢弃, 醒后无跳移
        advanceTo(tNext, sleeping ? 0 : velocity)

        // 1. 剩余时间归零或达到总时长上限先结算为 time, 星星无法救场
        if (tNext >= tEnd) {
          state.end = 'time'
          break
        }
        // 2. 睡眠/狂热到期、档位均由时间比较得出, 无需事件
        // 3. 按生成 id 升序处理到线物品
        if (resolveDue(tNext)) break
        // 4. 到生成时刻则生成
        if (state.nextSpawnMs <= tNext) spawn(tNext)
        if (tNext >= target) break
      }

      emit('round:update', snapshot())
      if (state.end !== null) emit('round:end', snapshot())
    },
  }
}
