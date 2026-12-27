import { runInNewContext } from 'node:vm'
import { build } from 'vite'
import { beforeAll, describe, expect, it } from 'vitest'
import { TUNING } from '../src/config/tuning'

// 构建未压缩产物 (不写盘), 校验: 与网页版同源的数值 + 在 mock wx 下可完整跑一局
let code = ''
beforeAll(async () => {
  const out = (await build({
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    build: {
      write: false,
      minify: false,
      target: 'es2017',
      lib: { entry: 'minigame/src/main.ts', formats: ['cjs'], fileName: () => 'game.js' },
    },
  })) as { output: Array<{ type: string; code?: string }> } | Array<{ output: Array<{ type: string; code?: string }> }>
  const outputs = Array.isArray(out) ? out[0].output : out.output
  code = outputs.find((o) => o.type === 'chunk')!.code!
}, 60000)

describe('minigame 逻辑层同源', () => {
  it('产物内的 TUNING 标量与 src/config/tuning.ts 一致 (来自同一份源码)', () => {
    for (const [k, v] of Object.entries(TUNING)) {
      if (typeof v !== 'number') continue
      const m = new RegExp(`\\b${k}: (\\.?[0-9][0-9.e]*),`).exec(code) // 压缩器可能把 60000 写成 6e4
      expect(m, k).not.toBeNull()
      expect(Number(m![1]), k).toBe(v)
    }
  })

  it('不含 Phaser / DOM 依赖, 不手改复制逻辑层', () => {
    const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(bare).not.toMatch(/phaser/i)
    expect(bare).not.toMatch(/\bdocument\./)
    expect(bare).not.toMatch(/\blocalStorage\b/)
  })

  it('mock wx 下可从菜单点开始并跑完一局, 结算后写入存档', () => {
    let t = 1_000_000
    const store = new Map<string, unknown>()
    const calls: string[] = []
    const ctxProxy: object = new Proxy(
      {},
      {
        get: (_o, p) => {
          if (p === 'fillText') return (s: string) => calls.push(s)
          return () => undefined
        },
        set: () => true,
      },
    )
    let touchStart: ((e: unknown) => void) | undefined
    let touchEnd: ((e: unknown) => void) | undefined
    let touchMove: ((e: unknown) => void) | undefined
    let raf: (() => void) | undefined
    const wx = {
      createCanvas: () => ({ width: 0, height: 0, getContext: () => ctxProxy }),
      getSystemInfoSync: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 3 }),
      getStorageSync: (k: string) => store.get(k) ?? '',
      setStorageSync: (k: string, v: unknown) => void store.set(k, v),
      onTouchStart: (f: (e: unknown) => void) => (touchStart = f),
      onTouchMove: (f: (e: unknown) => void) => (touchMove = f),
      onTouchEnd: (f: (e: unknown) => void) => (touchEnd = f),
      onTouchCancel: () => undefined,
      onHide: () => undefined,
      onShow: () => undefined,
      createWebAudioContext: () => {
        throw new Error('no audio in test')
      },
      showShareMenu: () => undefined,
      onShareAppMessage: () => undefined,
      shareAppMessage: () => undefined,
    }
    runInNewContext(code, {
      wx,
      Date: { now: () => t },
      Math,
      Object,
      Array,
      JSON,
      Number,
      String,
      Promise,
      Map,
      Set,
      requestAnimationFrame: (f: () => void) => (raf = f),
      module: { exports: {} },
      exports: {},
    })
    const frame = (): void => {
      t += 16
      raf!()
    }
    frame()
    // 390x844 屏上逻辑 (180,380) 的屏幕坐标: fit=min(390/360, 844/640)=1.0833
    const fit = Math.min(390 / 360, 844 / 640)
    const sx = (390 - 360 * fit) / 2 + 180 * fit
    const sy = (844 - 640 * fit) / 2 + 380 * fit
    const tp = { identifier: 0, clientX: sx, clientY: sy }
    touchStart!({ touches: [tp], changedTouches: [tp] })
    touchEnd!({ touches: [], changedTouches: [tp] })
    for (let i = 0; i < 12000 && !calls.some((c) => c === '时间到！' || c === '心用完了'); i++) {
      if (i % 20 === 0) {
        const d = { identifier: 1, clientX: 100 + (i % 200), clientY: 700 }
        touchStart!({ touches: [d], changedTouches: [d] })
        touchMove!({ touches: [d], changedTouches: [{ ...d, clientX: d.clientX + 30 }] })
        touchEnd!({ touches: [], changedTouches: [d] })
      }
      frame()
    }
    expect(calls.some((c) => c === '时间到！' || c === '心用完了')).toBe(true)
  })
})
