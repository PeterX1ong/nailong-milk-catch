// 音效配方 (纯数据/纯函数, 不依赖 DOM/WebAudio): 网页版与微信小游戏版共用。
// 各端只需提供 tone() 实现 (参见 src/scenes/sfx.ts 与 minigame/src/audio.ts)。

export const MUTE_KEY = 'nailong-milk-catch:muted:v1'

export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle'
export type ToneOpt = { wave?: Wave; to?: number; vol?: number; at?: number }
export type Tone = (freq: number, dur: number, opt?: ToneOpt) => void

const semis = (base: number, n: number): number => base * 2 ** (n / 12)

export function createSfx(tone: Tone) {
  return {
    /** 接奶瓶: 短促上行音, 音高随连击升高 (最多升 12 个半音) */
    milk(combo: number): void {
      const f = semis(520, Math.min(12, combo % 13))
      tone(f, 0.1, { wave: 'triangle', to: f * 1.5 })
    },
    /** 金奶瓶: 小琶音 */
    gold(): void {
      ;[0, 4, 7, 12].forEach((n, i) => tone(semis(660, n), 0.14, { wave: 'triangle', at: i * 0.055 }))
    },
    /** 星星: 清脆铃声 */
    star(): void {
      tone(1568, 0.5, { wave: 'sine', vol: 0.1 })
      tone(2349, 0.4, { wave: 'sine', vol: 0.06, at: 0.02 })
      tone(3136, 0.3, { wave: 'sine', vol: 0.04, at: 0.04 })
    },
    /** 辣椒: 低沉嗡鸣 */
    pepper(): void {
      tone(110, 0.35, { wave: 'sawtooth', to: 70, vol: 0.14 })
      tone(116, 0.35, { wave: 'square', to: 74, vol: 0.05 })
    },
    /** 闹钟: 下行催眠音 */
    clock(): void {
      ;[0, -3, -7, -12].forEach((n, i) => tone(semis(700, n), 0.22, { wave: 'sine', at: i * 0.12 }))
    },
    /** 狂热触发: 小号角 */
    fever(): void {
      const seq: Array<[number, number]> = [[0, 0], [0, 0.12], [5, 0.24], [9, 0.4]]
      for (const [n, at] of seq) tone(semis(392, n), at === 0.4 ? 0.4 : 0.14, { wave: 'sawtooth', vol: 0.07, at })
    },
    /** 晋升: 上行三连音 */
    promote(): void {
      ;[0, 4, 7].forEach((n, i) => tone(semis(523, n), 0.16, { wave: 'triangle', at: i * 0.09 }))
      tone(semis(523, 12), 0.3, { wave: 'triangle', at: 0.3 })
    },
    /** 晋升王者/奶瓶之神: 更隆重的号角 + 铃声 */
    promoteGrand(): void {
      ;[0, 4, 7, 12, 16].forEach((n, i) => tone(semis(392, n), 0.2, { wave: 'sawtooth', vol: 0.07, at: i * 0.1 }))
      ;[12, 16, 19, 24].forEach((n, i) => tone(semis(784, n - 12), 0.5, { wave: 'sine', vol: 0.08, at: 0.55 + i * 0.07 }))
    },
    /** 结算: 结束音 */
    end(): void {
      ;[0, -4, -7].forEach((n, i) => tone(semis(523, n), 0.28, { wave: 'triangle', at: i * 0.16 }))
    },
    /** 按钮点击 */
    click(): void {
      tone(880, 0.06, { wave: 'square', vol: 0.05 })
    },
  }
}
