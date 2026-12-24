import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/config/tuning'
import { FrameGate } from '../src/game/frameGate'
import { resolveDrop } from '../src/game/rules'
import { pickKind, stageAt } from '../src/game/spawn'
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
    // 角色在 180; 0/1000/2000 ms 依次生成奶瓶/金瓶/星星, 3500/4500/5500 ms 到线
    const g = boot(rngOf([drop('milk', V.x180), drop('gold', V.x180), drop('star', V.x180)]))
    expect(g.log.order).toEqual(['drop:spawn', 'round:update'])
    g.run(5500)
    const s = g.state()
    expect(s.score).toBe(40)
    expect(s.combo).toBe(3)
    expect(s.elapsedMs).toBe(5500)
    expect(s.remainingMs).toBe(60000 - 5500 + 5000)
    expect(g.log['drop:resolve'].map((e) => [e.kind, e.caught, e.points])).toEqual([
      ['milk', true, 10],
      ['gold', true, 30],
      ['star', true, 0],
    ])
  })
})

describe('2 计分边界 (狂热结束前 1ms / 结束瞬间)', () => {
  it('+60 / +30', () => {
    const base = { feverUntilMs: 5000, combo: 0 }
    const a = resolveDrop(stateAt({ ...base, elapsedMs: 4999 }), 'gold', true)
    const b = resolveDrop(stateAt({ ...base, elapsedMs: 5000 }), 'gold', true)
    expect(a.score).toBe(60)
    expect(b.score).toBe(30)
  })
})

describe('3 连击', () => {
  it('连接 10 个普通瓶 100 分, 第 11 个 +20 → 120, 仅第 10 个触发狂热', () => {
    let s = stateAt({ elapsedMs: 1000 })
    const triggers: number[] = []
    for (let i = 1; i <= 11; i++) {
      const prev = s.feverUntilMs
      s = resolveDrop(s, 'milk', true)
      if (s.feverUntilMs !== prev) triggers.push(i)
      if (i === 10) expect(s.score).toBe(100)
    }
    expect(s.score).toBe(120)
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
    expect(s.score).toBe(30 + 9 * 20) // 狂热内每瓶 ×2
    expect(fevers).toEqual([6000, 7000]) // 两次触发, 期限按第二次刷新
    s = { ...s, elapsedMs: 3000 }
    apply('gold', false)
    expect(s.combo).toBe(0)
    expect(s.maxCombo).toBe(20)
    expect(s.elapsedMs < s.feverUntilMs).toBe(true) // 断连不取消狂热
    expect(resolveDrop(s, 'milk', true).score - s.score).toBe(20) // 仍双倍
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
    // 0/1000/2000 辣椒 (3500/4500/5500 到线), 3000 金瓶 (6500 到线); 一步推进 8000ms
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
    expect(s.elapsedMs).toBe(5500)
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
  it('首件 u=0,v=0 → 奶瓶 x=20, 3500ms 到线, 第二件 1000ms 生成', () => {
    const g = boot(rngOf([[0, 0]]))
    expect(g.log['drop:spawn']).toEqual([{ id: 1, kind: 'milk', x: 20, y: 0, speed: 160 }])
    g.run(999)
    expect(g.log['drop:spawn']).toHaveLength(1)
    g.run(1)
    expect(g.log['drop:spawn']).toHaveLength(2)
    expect(g.log['drop:spawn'][1].id).toBe(2)
    g.run(2499) // 3499ms: 尚未到线
    expect(g.log['drop:resolve']).toHaveLength(0)
    expect(g.state().drops[0].y).toBeCloseTo((160 * 3499) / 1000, 6)
    g.run(1) // 3500ms: 刚好到线, 角色在 180 → 漏接
    expect(g.log['drop:resolve']).toEqual([{ id: 1, kind: 'milk', caught: false, points: 0 }])
  })
})

describe('7 生成边界', () => {
  it('u 依次为 0.6499/0.65/0.75/0.80/0.92/0.9999', () => {
    const us = [0.6499, 0.65, 0.75, 0.8, 0.92, 0.9999]
    expect(us.map((u) => pickKind(u))).toEqual(['milk', 'gold', 'star', 'pepper', 'clock', 'clock'])
  })
})

describe('8 切档', () => {
  it('15000/30000/45000 前 1ms 与整点', () => {
    const f = (ms: number) => stageAt(ms).speed
    expect([f(14999), f(15000)]).toEqual([160, 200])
    expect([f(29999), f(30000)]).toEqual([200, 240])
    expect([f(44999), f(45000)]).toEqual([240, 280])
    expect(f(1e9)).toBe(280) // 第四档封顶
  })

  it('回合层: 14000 生成沿旧档, 15000 生成切入下一档, 下次为 15880; 旧物速度不变', () => {
    const g = boot(rngOf([]))
    g.run(14000)
    const old = g.log['drop:spawn'].at(-1)!
    expect(old).toMatchObject({ id: 15, speed: 160 })
    expect(g.state().nextSpawnMs).toBe(15000)
    g.run(999) // 14999
    expect(g.log['drop:spawn']).toHaveLength(15)
    g.run(1) // 15000
    const first = g.log['drop:spawn'].at(-1)!
    expect(first.speed).toBe(200)
    expect(g.state().nextSpawnMs).toBe(15880)
    g.run(879) // 15879
    expect(g.log['drop:spawn']).toHaveLength(16)
    g.run(1) // 15880
    expect(g.log['drop:spawn']).toHaveLength(17)
    // 旧物 (id 15, 14000 生成) 到 16000 时 y 仍按 160px/s
    const g2 = boot(rngOf([]))
    g2.run(16000)
    const y = g2.state().drops.find((d) => d.id === 15)!.y
    expect(y).toBeCloseTo(160 * 2, 6)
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

  it('加时后仍为第四档', () => {
    expect(stageAt(62000)).toEqual(TUNING.stages[3])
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
    hit.run(3499)
    expect(hit.log['drop:resolve'][0]).toMatchObject({ caught: true, points: 10 })

    const miss = boot(rngOf([drop('milk', V.x180)]))
    miss.run(1, { dragDx: -36.01, axis: 0 }) // 角色 143.99, 横距 36.01
    miss.run(3499)
    expect(miss.log['drop:resolve'][0]).toMatchObject({ caught: false, points: 0 })
  })

  it('命中时刻按帧内均匀移动插值角色位置', () => {
    // 物品 x=260 在 3500 到线; 3000→4000 一帧向右拖 160: 3500 时角色在 260
    const g = boot(rngOf([drop('milk', V.x260)]))
    g.run(3000)
    g.run(1000, { dragDx: 160, axis: 0 })
    expect(g.log['drop:resolve'][0].caught).toBe(true)
    expect(g.state().playerX).toBe(324) // 帧末 340 被限制到 324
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
    expect(froms).toEqual([0, 15000, 30000, 45000])
    expect(Object.isFrozen(TUNING)).toBe(true)
    expect(idle.axis).toBe(0)
  })
})
