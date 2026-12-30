import { describe, expect, it } from 'vitest'
import { BGM, CHORDS, LOOP_BARS, LOOP_STEPS, MELODY, createBgm, loopSeconds, notesForStep, type BgmBackend, type BgmTimer } from '../src/audio/bgm'

const PENTA = new Set([0, 2, 4, 7, 9])

describe('BGM 乐谱', () => {
  it('8 小节 x 8 步, 循环 16 秒 (在 8~16s 内)', () => {
    expect(LOOP_STEPS).toBe(64)
    expect(LOOP_BARS).toBe(8)
    expect(loopSeconds()).toBeGreaterThanOrEqual(8)
    expect(loopSeconds()).toBeLessThanOrEqual(16)
  })
  it('和弦进行 C-Am-F-G', () => {
    expect(CHORDS.map((c) => c.name)).toEqual(['C', 'Am', 'F', 'G'])
  })
  it('旋律全部落在 C 大调五声音阶', () => {
    for (const m of MELODY) if (m !== null) expect(PENTA.has(((m % 12) + 12) % 12)).toBe(true)
  })
  it('每步音符有效且音量远低于音效', () => {
    for (let s = 0; s < LOOP_STEPS; s++)
      for (const fever of [false, true])
        for (const n of notesForStep(s, fever)) {
          expect(n.freq).toBeGreaterThan(20)
          expect(n.dur).toBeGreaterThan(0)
          expect(n.vol).toBeLessThanOrEqual(0.08)
        }
  })
  it('狂热: 升调且多出打击乐层', () => {
    const calm = notesForStep(0, false)
    const hot = notesForStep(0, true)
    expect(hot.length).toBeGreaterThan(calm.length)
    expect(hot[0].freq).toBeGreaterThan(calm[0].freq)
  })
  it('步号取模, 循环首尾衔接', () => {
    expect(notesForStep(LOOP_STEPS, false)).toEqual(notesForStep(0, false))
    expect(notesForStep(-1, false)).toEqual(notesForStep(LOOP_STEPS - 1, false))
  })
})

function rig() {
  let clock: number | null = 0
  const notes: Array<{ t: number; vol: number }> = []
  const timers = new Map<number, () => void>()
  let id = 0
  const backend: BgmBackend = {
    now: () => clock,
    note: (t, _f, _d, _w, vol) => void notes.push({ t, vol }),
  }
  const timer: BgmTimer = {
    set: (fn) => (timers.set(++id, fn), id),
    clear: (i) => void timers.delete(i as number),
  }
  return { bgm: createBgm(backend, timer), notes, timers, setClock: (v: number | null) => (clock = v) }
}

describe('BGM 调度核心', () => {
  it('start 前/静音/暂停时不调度', () => {
    const r = rig()
    r.bgm.tick()
    expect(r.notes.length).toBe(0)
    r.bgm.setMuted(true)
    r.bgm.start()
    expect(r.timers.size).toBe(0)
    expect(r.bgm.running).toBe(false)
  })
  it('重复 start/resume 不叠加调度器', () => {
    const r = rig()
    r.bgm.start()
    r.bgm.start()
    r.bgm.resume()
    r.bgm.pause()
    r.bgm.pause()
    r.bgm.resume()
    r.bgm.resume()
    expect(r.timers.size).toBe(1)
  })
  it('lookahead: 按音频时钟向前安排, 不重复不漏步', () => {
    const r = rig()
    r.bgm.start()
    const first = r.notes.length
    expect(first).toBeGreaterThan(0)
    expect(Math.max(...r.notes.map((n) => n.t))).toBeLessThan(BGM.lookaheadSec + BGM.startDelaySec + 0.01)
    r.setClock(1)
    r.bgm.tick()
    const times = r.notes.map((n) => n.t)
    expect(times).toEqual([...times].sort((a, b) => a - b))
    r.setClock(1)
    const n = r.notes.length
    r.bgm.tick() // 同一时刻再 tick 不应重复安排
    expect(r.notes.length).toBe(n)
  })
  it('暂停后恢复: 不补播错过的步, 步进继续', () => {
    const r = rig()
    r.bgm.start()
    r.bgm.pause()
    expect(r.bgm.running).toBe(false)
    const n = r.notes.length
    r.setClock(100)
    r.bgm.resume()
    const fresh = r.notes.slice(n)
    expect(fresh.length).toBeGreaterThan(0)
    expect(Math.min(...fresh.map((x) => x.t))).toBeGreaterThanOrEqual(100)
  })
  it('音频时钟不可用时跳过, 恢复后继续', () => {
    const r = rig()
    r.setClock(null)
    r.bgm.start()
    expect(r.notes.length).toBe(0)
    r.setClock(5)
    r.bgm.tick()
    expect(r.notes.length).toBeGreaterThan(0)
  })
  it('狂热加速: 同样时长安排更多步; 结算音量降低', () => {
    const count = (fever: boolean) => {
      const r = rig()
      r.bgm.setFever(fever)
      r.bgm.start()
      for (let t = 0.1; t <= 8; t += 0.1) (r.setClock(t), r.bgm.tick())
      return r.notes.filter((x) => x.vol > 0).length
    }
    expect(count(true)).toBeGreaterThan(count(false))
    const r = rig()
    r.bgm.setMood('result')
    r.bgm.start()
    const r2 = rig()
    r2.bgm.start()
    expect(Math.max(...r.notes.map((x) => x.vol))).toBeLessThan(Math.max(...r2.notes.map((x) => x.vol)))
  })
})
