import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/config/tuning'
import { FrameGate } from '../src/game/frameGate'
import { resolveDrop } from '../src/game/rules'
import { pickKind, spawnInterval, stageAt } from '../src/game/spawn'
import type { Kind, State } from '../src/game/types'
import { BEST_KEY, createBestStore } from '../src/storage/best'
import { V, boot, drop, idle, rngOf, stateAt, tuned } from './helpers'

/** 规则层: 依次对状态结算一串 [kind, caught], 返回最终状态 */
function chain(s: State, ...seq: Array<[Kind, boolean]>): State {
  return seq.reduce((acc, [k, c]) => resolveDrop(acc, k, c), s)
}

describe('1 计分', () => {
  it('规则层: 普通+金各一次再接星星 → 40 分, 3 连击, +5000ms', () => {
    const s0 = stateAt({ remainingMs: 30000 })
    const s = chain(s0, ['milk', true], ['gold', true], ['star', true])
    expect(s.score).toBe(40)
    expect(s.combo).toBe(3)
    expect(s.remainingMs).toBe(35000)
    expect(s0.score).toBe(0) // 不改输入
  })

  it('回合层: 事件顺序与快照', () => {
    // 角色在 180; 0/900/1800 ms 依次生成奶瓶/金瓶/星星, 1750/2650/3550 ms 到线
    const g = boot(rngOf([drop('milk', V.x180), drop('gold', V.x180), drop('star', V.x180)]))
    expect(g.log.order).toEqual(['drop:spawn', 'round:update'])
    g.run(3550)
    const s = g.state()
    expect(s.score).toBe(40)
    expect(s.combo).toBe(3)
    expect(s.elapsedMs).toBe(3550)
    expect(s.remainingMs).toBe(60000 - 3550 + 5000)
    expect(g.log['drop:resolve'].map((e) => [e.kind, e.caught, e.points])).toEqual([
      ['milk', true, 10],
      ['gold', true, 30],
      ['star', true, 0],
    ])
  })
})

describe('2 计分边界 (狂热结束前 1ms / 结束瞬间)', () => {
  it('+90 / +30', () => {
    const base = { feverUntilMs: 5000, combo: 0 }
    const a = resolveDrop(stateAt({ ...base, elapsedMs: 4999 }), 'gold', true)
    const b = resolveDrop(stateAt({ ...base, elapsedMs: 5000 }), 'gold', true)
    expect(a.score).toBe(90)
    expect(b.score).toBe(30)
  })
})

describe('3 连击', () => {
  it('连接 10 个普通瓶 100 分, 第 11 个 +30 → 130, 仅第 10 个触发狂热', () => {
    let s = stateAt({ elapsedMs: 1000 })
    const triggers: number[] = []
    for (let i = 1; i <= 11; i++) {
      const prev = s.feverUntilMs
      s = resolveDrop(s, 'milk', true)
      if (s.feverUntilMs !== prev) triggers.push(i)
      if (i === 10) expect(s.score).toBe(100)
    }
    expect(s.score).toBe(130)
    expect(triggers).toEqual([10])
    expect(s.feverUntilMs).toBe(1000 + TUNING.feverMs)
  })
})

describe('4 连击边界', () => {
  it('9 接金瓶到 11, 狂热内到 20, 再漏金瓶', () => {
    let s = stateAt({ elapsedMs: 1000, combo: 9, maxCombo: 9 })
    const fevers: number[] = []
    const apply = (k: Kind, caught: boolean) => {
      const prev = s.feverUntilMs
      s = resolveDrop(s, k, caught)
      if (s.feverUntilMs !== prev) fevers.push(s.feverUntilMs)
    }
    apply('gold', true)
    expect(s.score).toBe(30) // 命中前未狂热, 不翻倍
    expect(s.combo).toBe(11)
    s = { ...s, elapsedMs: 2000 }
    for (let i = 0; i < 9; i++) apply('milk', true)
    expect(s.combo).toBe(20)
    expect(s.score).toBe(30 + 9 * 30) // 狂热内每瓶 ×3
    expect(fevers).toEqual([6000, 7000]) // 两次触发, 期限按第二次刷新
    s = { ...s, elapsedMs: 3000 }
    apply('gold', false)
    expect(s.combo).toBe(0)
    expect(s.maxCombo).toBe(20)
    expect(s.elapsedMs < s.feverUntilMs).toBe(true) // 断连不取消狂热
    expect(resolveDrop(s, 'milk', true).score - s.score).toBe(30) // 仍三倍
  })
})

describe('5 伤害', () => {
  it('3 心接辣椒 → 2 心零连击; 随后漏普通瓶不扣心', () => {
    const s0 = stateAt({ combo: 5, maxCombo: 5 })
    const s1 = resolveDrop(s0, 'pepper', true)
    expect(s1.hearts).toBe(2)
    expect(s1.combo).toBe(0)
    expect(s1.end).toBeNull()
    const s2 = resolveDrop(s1, 'milk', false)
    expect(s2.hearts).toBe(2)
  })

  it('最后一心: 辣椒与金瓶晚于它的帧内到线 → 只结算一次, 金瓶不计分', () => {
    // 0/700/1400 辣椒 (1600/2300/3000 到线), 2100 金瓶 (3700 到线); 一步推进 8000ms
    const g = boot(
      rngOf([
        drop('pepper', V.x180),
        drop('pepper', V.x180),
        drop('pepper', V.x180),
        drop('gold', V.x180),
      ]),
    )
    g.run(8000)
    const s = g.state()
    expect(s.end).toBe('hearts')
    expect(s.hearts).toBe(0)
    expect(s.score).toBe(0)
    expect(s.elapsedMs).toBe(3000)
    expect(g.log['round:end']).toHaveLength(1)
    expect(g.log['drop:resolve']).toHaveLength(3)
    const spawnsAtEnd = g.log['drop:spawn'].length
    g.run(1000)
    expect(g.log['drop:spawn']).toHaveLength(spawnsAtEnd)
    expect(g.log['round:end']).toHaveLength(1)
  })

  it('最后一心: 同一时刻先到的辣椒终局, 后到的金瓶 (id 更大) 不计分; 反之金瓶先计分', () => {
    // 构造精确同刻: id1 以 280px/s 在 0 生成 (2000ms 到线), id2 以 560px/s 在 1000 生成 (1000ms 到线)
    const t = tuned({
      hearts: 1,
      stages: [
        { fromMs: 0, intervalMs: 1000, speed: 280 },
        { fromMs: 1000, intervalMs: 1000, speed: 560 },
      ],
    })
    const pepperFirst = boot(rngOf([drop('pepper', V.x180), drop('gold', V.x180)]), t)
    pepperFirst.run(3000)
    expect(pepperFirst.state().end).toBe('hearts')
    expect(pepperFirst.state().score).toBe(0)
    expect(pepperFirst.state().elapsedMs).toBe(2000)
    expect(pepperFirst.log['drop:resolve']).toHaveLength(1)
    expect(pepperFirst.log['drop:spawn']).toHaveLength(2) // 2000ms 的生成被跳过
    expect(pepperFirst.log['round:end']).toHaveLength(1)

    const goldFirst = boot(rngOf([drop('gold', V.x180), drop('pepper', V.x180)]), t)
    goldFirst.run(3000)
    expect(goldFirst.state().score).toBe(30)
    expect(goldFirst.state().end).toBe('hearts')
  })
})

describe('6 生成', () => {
  it('首件 u=0,v=0 → 奶瓶 x=20, 1600ms (=560/350) 到线, 第二件 700ms 生成', () => {
    const g = boot(rngOf([[0, 0]]))
    expect(g.log['drop:spawn']).toEqual([{ id: 1, kind: 'milk', x: 20, y: 0, speed: 350 }])
    g.run(699)
    expect(g.log['drop:spawn']).toHaveLength(1)
    g.run(1)
    expect(g.log['drop:spawn']).toHaveLength(2)
    expect(g.log['drop:spawn'][1].id).toBe(2)
    g.run(899) // 1599ms: 尚未到线
    expect(g.log['drop:resolve']).toHaveLength(0)
    expect(g.state().drops[0].y).toBeCloseTo((350 * 1599) / 1000, 6)
    g.run(1) // 1600ms: 刚好到线, 角色在 180 → 漏接
    expect(g.log['drop:resolve']).toEqual([{ id: 1, kind: 'milk', caught: false, points: 0 }])
  })

  it('狂热期间生成间隔 ×0.5', () => {
    // 奶瓶 x=180 在 1750 接住; 连击 9 → 10 触发狂热需预置, 这里直接用规则层状态验证间隔系数
    expect(TUNING.feverIntervalFactor).toBe(0.5)
    expect(spawnInterval(TUNING.stages[0], true, TUNING.feverIntervalFactor)).toBeCloseTo(350, 9)
    expect(spawnInterval(TUNING.stages[3], true, TUNING.feverIntervalFactor)).toBeCloseTo(240, 9) // 440×0.5=220 被下限钳制
  })

  it('回合层: 狂热中生成后下一次间隔 700×0.5=350', () => {
    // 10 个奶瓶 x=180 依次到线 (700ms 间隔), 第 10 个 (id10, 6300 生成, 7900 到线) 触发狂热
    const g = boot(rngOf(Array.from({ length: 30 }, () => drop('milk', V.x180))))
    g.run(7900)
    expect(g.state().combo).toBe(10)
    expect(g.state().feverUntilMs).toBe(7900 + TUNING.feverMs)
    const next = g.state().nextSpawnMs // 7700 生成的 id12 已排定 8400 (非狂热时预约, 不重排)
    expect(next).toBe(8400)
    g.run(500) // 8400 生成, 狂热中 → 间隔 350
    expect(g.state().nextSpawnMs).toBeCloseTo(8400 + 350, 9)
  })
})

describe('7 生成边界', () => {
  it('u 依次为 0.5999/0.60/0.67/0.72/0.89/0.9999', () => {
    const us = [0.5999, 0.6, 0.67, 0.72, 0.89, 0.9999]
    expect(us.map((u) => pickKind(u))).toEqual(['milk', 'gold', 'star', 'pepper', 'clock', 'clock'])
  })
})

describe('8 切档', () => {
  it('15000/30000/45000 前 1ms 与整点', () => {
    const f = (ms: number) => stageAt(ms).speed
    expect([f(14999), f(15000)]).toEqual([350, 420])
    expect([f(29999), f(30000)]).toEqual([420, 490])
    expect([f(44999), f(45000)]).toEqual([490, 570])
    expect([f(59999), f(60000)]).toEqual([570, 640])
    expect([f(74999), f(75000)]).toEqual([640, 710])
    expect([f(89999), f(90000)]).toEqual([710, 780])
    expect(f(1e9)).toBe(780) // 第七档封顶, 90 秒后不再升档
    expect(stageAt(1e9)).toEqual(TUNING.stages[6])
  })

  it('回合层: 14700 生成沿旧档, 15400 生成切入下一档, 下次为 16010; 旧物速度不变', () => {
    // 间隔 700: 生成于 0,700,...,14700 (id 22), 下一次 15400 才跨过 15000
    const g = boot(rngOf([]))
    g.run(14700)
    const old = g.log['drop:spawn'].at(-1)!
    expect(old).toMatchObject({ id: 22, speed: 350 })
    expect(g.state().nextSpawnMs).toBe(15400)
    g.run(699) // 15399
    expect(g.log['drop:spawn']).toHaveLength(22)
    g.run(1) // 15400
    const first = g.log['drop:spawn'].at(-1)!
    expect(first.speed).toBe(420)
    expect(g.state().nextSpawnMs).toBe(16010)
    g.run(609) // 16009
    expect(g.log['drop:spawn']).toHaveLength(23)
    g.run(1) // 16010
    expect(g.log['drop:spawn']).toHaveLength(24)
    // 旧物 (id 22, 14700 生成) 到 15400 时 y 仍按 350px/s
    const g2 = boot(rngOf([]))
    g2.run(15400)
    const y = g2.state().drops.find((d) => d.id === 22)!.y
    expect(y).toBeCloseTo(245, 6)
  })
})

describe('9 计时', () => {
  it('推进到 59999 显示 1 秒, 再 1ms 以 time 结束, 不再生成', () => {
    const g = boot(rngOf([]))
    g.run(59999)
    expect(Math.ceil(g.state().remainingMs / 1000)).toBe(1)
    expect(g.state().end).toBeNull()
    g.run(1)
    const s = g.state()
    expect(s.end).toBe('time')
    expect(s.remainingMs).toBe(0)
    expect(s.elapsedMs).toBe(60000)
    expect(g.log['round:end']).toHaveLength(1)
    const n = g.log['drop:spawn'].length
    g.run(5000)
    expect(g.log['drop:spawn']).toHaveLength(n)
    expect(g.log['round:end']).toHaveLength(1)
  })
})

describe('10 计时边界 (星星 59999 / 60000)', () => {
  // 单档、慢速使首件星星精确在 catchY*1000/speed ms 到线
  const starAt = (crossMs: number) =>
    tuned({
      catchY: crossMs,
      stages: [{ fromMs: 0, intervalMs: 1e9, speed: 1000 }],
    })

  it('59999 命中: 结束推迟到 65000', () => {
    const g = boot(rngOf([drop('star', V.x180)]), starAt(59999))
    g.run(59999)
    expect(g.state().remainingMs).toBe(5001)
    expect(g.state().end).toBeNull()
    g.run(5000) // 64999
    expect(g.state().end).toBeNull()
    g.run(1)
    expect(g.state().end).toBe('time')
    expect(g.state().elapsedMs).toBe(65000)
  })

  it('60000 命中: 准时结束, 星星无法救场', () => {
    const g = boot(rngOf([drop('star', V.x180)]), starAt(60000))
    g.run(70000)
    expect(g.state().end).toBe('time')
    expect(g.state().elapsedMs).toBe(60000)
    expect(g.state().remainingMs).toBe(0)
    expect(g.log['drop:resolve']).toHaveLength(0)
  })

  it('星星加时封顶: 剩余时间不超过 75000 ms', () => {
    const s = (ms: number) => stateAt({ remainingMs: ms })
    expect(resolveDrop(s(60000), 'star', true).remainingMs).toBe(65000)
    expect(resolveDrop(s(72000), 'star', true).remainingMs).toBe(75000)
    expect(resolveDrop(s(75000), 'star', true).remainingMs).toBe(75000)
  })

  it('加时后按已用时间继续升档: 62000 为第五档', () => {
    expect(stageAt(62000)).toEqual(TUNING.stages[4])
  })
})

describe('无尽递增与总时长上限', () => {
  it('狂热 + 第七档: 320×0.5=160 被下限钳制为 240; 非狂热不受影响', () => {
    const last = TUNING.stages[6]
    expect(spawnInterval(last, true, TUNING.feverIntervalFactor, TUNING.minSpawnIntervalMs)).toBe(240)
    expect(spawnInterval(last, false, TUNING.feverIntervalFactor, TUNING.minSpawnIntervalMs)).toBe(320)
    expect(spawnInterval(TUNING.stages[5], true)).toBe(240) // 350×0.5=175 → 240
    expect(spawnInterval(TUNING.stages[0], true)).toBe(350) // 未触及下限
  })

  it('星星连锁续命到接近上限, 仍在 150000ms 以 time 结算 (星星不能突破)', () => {
    // 560px/s: 每 1000ms 生成一颗星星 (u=0.7), 1000ms 后到线; v=0.7 → x=244, 角色提前移到 244 全接住
    const t = tuned({ stages: [{ fromMs: 0, intervalMs: 1000, speed: 560 }] })
    const g = boot(() => 0.7, t)
    g.run(500, { dragDx: 64, axis: 0 })
    let sawNearCap = false
    for (let i = 0; i < 400 && g.state().end === null; i++) {
      g.run(500)
      if (g.state().elapsedMs >= 149000 && g.state().end === null) sawNearCap = true
    }
    expect(sawNearCap).toBe(true) // 星星一直在续命, 直到硬上限才终止
    expect(g.state().end).toBe('time')
    expect(g.state().elapsedMs).toBe(150000)
    expect(g.state().remainingMs).toBe(0)
    expect(g.log['round:end']).toHaveLength(1)
    const spawns = g.log['drop:spawn'].length
    g.run(5000)
    expect(g.log['drop:spawn']).toHaveLength(spawns)
  })

  it('星星在 149999 与 150000 命中: 均在 150000 结算', () => {
    const t = tuned({ maxElapsedMs: 3000, roundMs: 2000, stages: [{ fromMs: 0, intervalMs: 1e9, speed: 560 }] })
    const g = boot(rngOf([drop('star', V.x180)]), t) // 1000 命中 → 剩余 1000+5000=6000, 上限仍为 3000
    g.run(10000)
    expect(g.state().end).toBe('time')
    expect(g.state().elapsedMs).toBe(3000)
  })
})

describe('11 睡眠与暂停', () => {
  // 560px/s: 0 生成的钟 1000ms 到线, 1000 生成的钟 2000ms 到线
  const t = tuned({ stages: [{ fromMs: 0, intervalMs: 1000, speed: 560 }] })
  const rng = () =>
    rngOf([
      drop('clock', V.x180),
      drop('clock', V.x180),
      drop('milk', V.x180), // 2000 生成, 3000 到线, 睡眠中被动接取
    ])

  it('1 秒和 2 秒各中一次钟 → 4 秒醒来, 期间可被动得分', () => {
    const g = boot(rng(), t)
    g.run(1000)
    expect(g.state().sleepUntilMs).toBe(3000)
    g.run(1000)
    expect(g.state().sleepUntilMs).toBe(4000) // 再中刷新
    g.run(1000) // 3000: 睡眠中被动接住
    expect(g.state().score).toBe(10)
    g.run(999)
    expect(g.state().sleepUntilMs > g.state().elapsedMs).toBe(true)
    g.run(1)
    expect(g.state().sleepUntilMs > g.state().elapsedMs).toBe(false)
  })

  it('睡眠期间拖动与键盘无效, 醒后恢复且无跳移', () => {
    const g = boot(rng(), t)
    g.run(2000) // 睡到 4000
    g.run(500, { dragDx: 100, axis: 0 })
    g.run(500, { dragDx: null, axis: 1 })
    expect(g.state().playerX).toBe(180) // 睡眠中位移被丢弃
    g.run(1000) // 3000 → 4000 无输入, 醒来
    g.run(1000, { dragDx: 30, axis: 0 })
    expect(g.state().playerX).toBe(210) // 醒后从当前位置继续, 无跳移
  })

  it('跨醒来时刻的帧只有醒着的那段位移生效', () => {
    const g = boot(rng(), t)
    g.run(2000) // sleepUntil 4000
    g.run(1500) // 3500 (全程睡眠)
    g.run(1000, { dragDx: 100, axis: 0 }) // 3500→4500, 前 500 睡眠, 后 500 醒着 → +50
    expect(g.state().playerX).toBeCloseTo(230, 9)
  })

  it('隐藏页面 10 秒不耗游戏时间, 恢复首帧也不补算', () => {
    const gate = new FrameGate()
    const g = boot(rng(), t)
    const frame = (delta: number) => {
      const dt = gate.consume(delta)
      if (dt !== null) g.run(dt)
    }
    frame(2000)
    const at = g.state().elapsedMs
    gate.hide()
    frame(10000)
    expect(g.state().elapsedMs).toBe(at)
    gate.show()
    frame(10000) // 恢复后的第一帧 (含后台时长) 丢弃
    expect(g.state().elapsedMs).toBe(at)
    frame(16)
    expect(g.state().elapsedMs).toBe(at + 16)
  })
})

describe('5b 辣椒结束狂热', () => {
  it('吃辣椒: 清零连击并结束狂热; 漏辣椒无影响', () => {
    const s0 = stateAt({ elapsedMs: 1000, feverUntilMs: 5000, combo: 12, maxCombo: 12 })
    const hit = resolveDrop(s0, 'pepper', true)
    expect(hit.feverUntilMs).toBe(0)
    expect(hit.combo).toBe(0)
    expect(hit.hearts).toBe(2)
    // 狂热结束后瓶分恢复 ×1
    expect(resolveDrop({ ...hit, elapsedMs: 1001 }, 'milk', true).score).toBe(10)
    expect(resolveDrop(s0, 'pepper', false).feverUntilMs).toBe(5000)
  })

  it('金瓶 +2 连击跨阈值仍触发狂热 (9 → 11)', () => {
    const s = resolveDrop(stateAt({ elapsedMs: 1000, combo: 9 }), 'gold', true)
    expect(s.feverUntilMs).toBe(1000 + TUNING.feverMs)
  })
})

describe('12 输入', () => {
  it('拖到左右边界, 同时按方向键: 中心限制在 36 与 324', () => {
    const g = boot(rngOf([]))
    g.run(100, { dragDx: -1000, axis: 1 }) // 拖动优先于键盘
    expect(g.state().playerX).toBe(36)
    g.run(100, { dragDx: 5000, axis: -1 })
    expect(g.state().playerX).toBe(324)
    g.run(100, { dragDx: null, axis: -1 })
    expect(g.state().playerX).toBeCloseTo(324 - 42, 9)
    g.run(1000, { dragDx: null, axis: -1 })
    expect(g.state().playerX).toBe(36)
  })

  it('键盘每秒 420px', () => {
    const g = boot(rngOf([]))
    g.run(100, { dragDx: null, axis: 1 })
    expect(g.state().playerX).toBeCloseTo(180 + 42, 9)
  })

  it('横距 36 接住, 36.01 漏接', () => {
    const hit = boot(rngOf([drop('milk', V.x180)]))
    hit.run(1, { dragDx: -36, axis: 0 }) // 角色 144, 横距 36
    hit.run(1599)
    expect(hit.log['drop:resolve'][0]).toMatchObject({ caught: true, points: 10 })

    const miss = boot(rngOf([drop('milk', V.x180)]))
    miss.run(1, { dragDx: -36.01, axis: 0 }) // 角色 143.99, 横距 36.01
    miss.run(1599)
    expect(miss.log['drop:resolve'][0]).toMatchObject({ caught: false, points: 0 })
  })

  it('命中时刻按帧内均匀移动插值角色位置', () => {
    // 物品 x≈340 在 1600 到线; 1000→2000 一帧向右拖 400: 1600 时角色已到右边界 324 (横距 16 → 接住)
    const g = boot(rngOf([drop('milk', V.x340)]))
    g.run(1000)
    g.run(1000, { dragDx: 400, axis: 0 })
    expect(g.log['drop:resolve'][0].caught).toBe(true)
    expect(g.state().playerX).toBe(324) // 帧末 580 被限制到 324
  })
})

describe('13 存档', () => {
  function mockStorage(initial?: string) {
    const data = new Map<string, string>()
    if (initial !== undefined) data.set(BEST_KEY, initial)
    let rejectWrites = false
    const writes: string[] = []
    return {
      data,
      writes,
      reject: () => (rejectWrites = true),
      api: {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => {
          if (rejectWrites) throw new Error('quota')
          writes.push(v)
          data.set(k, v)
        },
      },
    }
  }

  it('损坏记录后结算 100、100、80, 再写入 120 被拒', () => {
    const m = mockStorage('{not json')
    const store = createBestStore(() => m.api)
    expect(store.readBest()).toBe(0)

    const isNew = (score: number) => {
      const old = store.readBest()
      store.saveBest(score)
      return score > old
    }
    expect(isNew(100)).toBe(true)
    expect(isNew(100)).toBe(false)
    expect(isNew(80)).toBe(false)
    expect(m.writes).toEqual(['{"version":1,"bestScore":100}']) // 仅严格提高时写入
    m.reject()
    expect(isNew(120)).toBe(true)
    expect(m.data.get(BEST_KEY)).toBe('{"version":1,"bestScore":100}')
    expect(store.readBest()).toBe(120) // 页面内重开仍显示 120
    expect(store.saveBest(90)).toBe(120)
  })

  it.each([
    ['缺失', undefined],
    ['版本不对', '{"version":2,"bestScore":50}'],
    ['负数', '{"version":1,"bestScore":-1}'],
    ['小数', '{"version":1,"bestScore":1.5}'],
    ['字符串', '{"version":1,"bestScore":"9"}'],
    ['超出安全整数', '{"version":1,"bestScore":9007199254740993}'],
    ['null', 'null'],
  ])('非法记录按 0 处理: %s', (_n, raw) => {
    const store = createBestStore(() => mockStorage(raw).api)
    expect(store.readBest()).toBe(0)
  })

  it('合法记录被读取; 存储本身抛错时降级为内存', () => {
    expect(createBestStore(() => mockStorage('{"version":1,"bestScore":320}').api).readBest()).toBe(320)
    const store = createBestStore(() => {
      throw new Error('denied')
    })
    expect(store.readBest()).toBe(0)
    expect(store.saveBest(50)).toBe(50)
    expect(store.readBest()).toBe(50)
  })
})

describe('tuning', () => {
  it('stages 升序且 TUNING 只读', () => {
    const froms = TUNING.stages.map((s) => s.fromMs)
    expect(froms).toEqual([0, 15000, 30000, 45000, 60000, 75000, 90000])
    expect(TUNING.stages.map((s) => [s.intervalMs, s.speed]).slice(4)).toEqual([[390, 640], [350, 710], [320, 780]])
    expect(TUNING.minSpawnIntervalMs).toBe(240)
    expect(TUNING.maxElapsedMs).toBe(150000)
    expect(Object.isFrozen(TUNING)).toBe(true)
    expect(idle.axis).toBe(0)
  })
})
