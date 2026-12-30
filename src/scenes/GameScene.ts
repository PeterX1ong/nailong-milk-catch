import Phaser from 'phaser'
import { TUNING, UI } from '../config/tuning'
import { FrameGate } from '../game/frameGate'
import { createRound } from '../game/round'
import { type Rank, rankForScore, rankIndexForScore, rankProgress, RANKS } from '../game/rank'
import { drawRankBadge } from '../game/rankBadge'
import { createInitialState } from '../game/rules'
import type { Events, Input, Kind, Round, State } from '../game/types'
import { readBest, saveBest } from '../storage/best'
import { drawBackground, drawDragon, drawDrop, drawFeverGlow, drawHeart, drawSleepDim } from './draw'
import { bgm, isMuted, sfx, toggleMuted, unlock } from './sfx'

type Mode = 'menu' | 'playing' | 'result'
type Txt = Phaser.GameObjects.Text

const DPR = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 3)

export class GameScene extends Phaser.Scene {
  private mode: Mode = 'menu'
  private round: Round | null = null
  private unsubs: Array<() => void> = []
  private view: State = createInitialState()
  private gate = new FrameGate()

  private gfx!: Phaser.GameObjects.Graphics
  private timeText!: Txt
  private scoreText!: Txt
  private comboText!: Txt
  private feverText!: Txt
  private sleepText!: Txt
  private rankText!: Txt
  private rankDiffText!: Txt
  private promoText!: Txt
  private promoGfx!: Phaser.GameObjects.Graphics
  private rankIdx = 0
  private promo: { idx: number; born: number } | null = null
  private overlay: Phaser.GameObjects.Container | null = null
  private muteGfx!: Phaser.GameObjects.Graphics

  // 表现层平滑量 (不进入逻辑层)
  private skyPos = 0
  private cloudDrift = 0
  private stageText!: Txt
  private feverAmt = 0
  private sleepAmt = 0

  // 输入
  private dragId: number | null = null
  private dragLastX = 0
  private dragDx = 0
  private keys!: {
    left: Phaser.Input.Keyboard.Key
    right: Phaser.Input.Keyboard.Key
    a: Phaser.Input.Keyboard.Key
    d: Phaser.Input.Keyboard.Key
    enter: Phaser.Input.Keyboard.Key
    space: Phaser.Input.Keyboard.Key
  }

  constructor() {
    super('GameScene')
  }

  create(): void {
    this.gfx = this.add.graphics()
    this.timeText = this.text(16, 12, '', 22, 'left')
    this.scoreText = this.text(TUNING.width / 2, 10, '', 28, 'center')
    this.comboText = this.text(TUNING.width / 2, 46, '', 18, 'center')
    this.feverText = this.text(TUNING.width / 2, 76, '', 20, 'center').setColor(UI.dangerColor)
    this.sleepText = this.text(TUNING.width / 2, UI.dragonCenterY - 80, '', 20, 'center').setColor(UI.accentColor)
    this.sleepText.setFontSize(30).setStroke('#ffffff', 5)
    this.stageText = this.text(16, 40, '', 16, 'left')
    this.rankText = this.text(44, 62, '', 13, 'left')
    this.rankDiffText = this.text(44, 88, '', 11, 'left')
    this.promoGfx = this.add.graphics().setDepth(9)
    this.promoText = this.text(TUNING.width / 2, 250, '', 44, 'center').setDepth(9).setStroke('#ffffff', 7).setVisible(false)
    this.setHudVisible(false)

    this.muteGfx = this.add.graphics().setDepth(11)
    const mz = this.add.zone(TUNING.width - 24, 66, 44, 36).setDepth(11).setInteractive({ useHandCursor: true })
    mz.on('pointerup', () => {
      unlock()
      toggleMuted()
      sfx.click()
    })

    const kb = this.input.keyboard!
    const K = Phaser.Input.Keyboard.KeyCodes
    this.keys = {
      left: kb.addKey(K.LEFT),
      right: kb.addKey(K.RIGHT),
      a: kb.addKey(K.A),
      d: kb.addKey(K.D),
      enter: kb.addKey(K.ENTER),
      space: kb.addKey(K.SPACE),
    }
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.M).on('down', () => {
      unlock()
      toggleMuted()
      sfx.click()
    })
    this.keys.enter.on('down', () => this.onConfirmKey())
    this.keys.space.on('down', () => this.onConfirmKey())

    this.input.addPointer(2)
    this.input.on('pointerdown', this.onPointerDown, this)
    this.input.on('pointermove', this.onPointerMove, this)
    this.input.on('pointerup', this.onPointerEnd, this)
    this.input.on('pointerup', unlock)
    this.input.on('pointerupoutside', this.onPointerEnd, this)
    this.input.on('gameout', this.releaseInput, this)
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('blur', this.releaseInput)

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.detachRound()
      document.removeEventListener('visibilitychange', this.onVisibility)
      window.removeEventListener('blur', this.releaseInput)
      bgm.pause()
    })

    this.showMenu()
  }

  // ---------- 输入 ----------

  private onPointerDown(p: Phaser.Input.Pointer): void {
    unlock() // 首次交互解锁音频 (静音时无操作)
    if (this.inMuteButton(p)) return
    if (this.mode !== 'playing' || this.dragId !== null) return // 只跟随首个触点
    if (!p.wasTouch && !p.leftButtonDown()) return
    this.dragId = p.id
    this.dragLastX = p.x
    this.dragDx = 0
  }

  private inMuteButton(p: Phaser.Input.Pointer): boolean {
    return p.x >= TUNING.width - 48 && p.y >= 48 && p.y <= 84
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (p.id !== this.dragId) return
    this.dragDx += p.x - this.dragLastX
    this.dragLastX = p.x
  }

  private onPointerEnd(p: Phaser.Input.Pointer): void {
    if (p.id === this.dragId) this.releaseInput()
  }

  private releaseInput = (): void => {
    this.dragId = null
    this.dragDx = 0
  }

  private onVisibility = (): void => {
    if (document.hidden) {
      this.gate.hide()
      bgm.pause()
      this.releaseInput()
      this.input.keyboard?.resetKeys()
    } else {
      this.gate.show()
      bgm.resume()
    }
  }

  private onConfirmKey(): void {
    unlock()
    if (this.mode !== 'playing') this.startRound()
  }

  private readInput(): Input {
    const left = this.keys.left.isDown || this.keys.a.isDown
    const right = this.keys.right.isDown || this.keys.d.isDown
    const axis = (right ? 1 : 0) - (left ? 1 : 0)
    const dragDx = this.dragId !== null ? this.dragDx : null
    this.dragDx = 0
    return { dragDx, axis: axis as -1 | 0 | 1 }
  }

  // ---------- 回合 ----------

  private detachRound(): void {
    for (const off of this.unsubs) off()
    this.unsubs = []
    this.round = null
  }

  private startRound(): void {
    this.detachRound() // 重开前解除旧监听
    this.clearOverlay()
    this.releaseInput()
    this.input.keyboard?.resetKeys()

    const round = createRound(Math.random)
    const on = <K extends keyof Events>(n: K, fn: (p: Events[K]) => void) => this.unsubs.push(round.on(n, fn))
    on('round:update', (s) => {
      this.view = s
      this.checkPromotion(s.score)
    })
    on('drop:resolve', (e) => this.onResolve(e))
    on('round:end', (s) => this.onEnd(s))
    on('fever:start', () => this.onFever())
    this.skyPos = 0
    this.cloudDrift = 0
    this.feverAmt = 0
    this.sleepAmt = 0
    this.rankIdx = 0
    this.promo = null
    this.round = round
    this.mode = 'playing'
    bgm.setMood('play')
    this.setHudVisible(true)
    round.start()
  }

  private checkPromotion(score: number): void {
    const idx = rankIndexForScore(score)
    if (idx <= this.rankIdx) return
    this.rankIdx = idx // 一次跨多段只弹最终段位
    this.promo = { idx, born: this.time.now }
    if (RANKS[idx].grand) sfx.promoteGrand()
    else sfx.promote()
  }

  private onFever(): void {
    sfx.fever()
    const wasFever = this.view.elapsedMs < this.view.feverUntilMs // view 仍是触发前的快照
    if (wasFever) return // 刷新不重复弹窗
    const t = this.text(TUNING.width / 2, 200, `狂热 ×${TUNING.feverMultiplier}!`, 56, 'center')
      .setColor('#ff7a00')
      .setStroke('#ffffff', 8)
      .setDepth(9)
      .setScale(0.4)
    this.tweens.add({ targets: t, scale: 1.15, duration: 220, ease: 'Back.Out' })
    this.tweens.add({ targets: t, alpha: 0, y: 160, delay: 650, duration: 400, onComplete: () => t.destroy() })
  }

  private onResolve(e: Events['drop:resolve']): void {
    if (!e.caught) return
    switch (e.kind) {
      case 'milk':
        sfx.milk(this.view.combo)
        break
      case 'gold':
        sfx.gold()
        break
      case 'star':
        sfx.star()
        break
      case 'pepper':
        sfx.pepper()
        break
      case 'clock':
        sfx.clock()
        break
    }
    const label: Record<Kind, string> = {
      milk: `+${e.points}`,
      gold: `+${e.points}`,
      star: '+5s',
      pepper: '-1 ♥',
      clock: 'Zzz',
    }
    const color = e.kind === 'pepper' ? UI.dangerColor : e.kind === 'clock' ? UI.accentColor : UI.textColor
    const t = this.text(this.view.playerX, UI.dragonCenterY - 60, label[e.kind], 22, 'center').setColor(color)
    this.tweens.add({ targets: t, y: t.y - 40, alpha: 0, duration: UI.popupMs, onComplete: () => t.destroy() })
    if (e.kind === 'pepper') this.cameras.main.shake(UI.shakeMs, UI.shakeIntensity)
  }

  private onEnd(s: State): void {
    this.mode = 'result'
    bgm.setMood('result')
    bgm.setFever(false)
    sfx.end()
    this.releaseInput()
    // 每局只结算一次: round:end 只发一次
    const oldBest = readBest()
    const best = saveBest(s.score)
    this.showResult(s, best, s.score > oldBest, oldBest)
  }

  update(_time: number, delta: number): void {
    if (this.mode === 'playing' && this.round) {
      const dt = this.gate.consume(delta)
      if (dt !== null) this.round.step(dt, this.readInput())
    }
    this.render()
  }

  // ---------- 渲染 ----------

  private render(): void {
    const g = this.gfx
    const s = this.view
    g.clear()

    const fever = s.elapsedMs < s.feverUntilMs && this.mode === 'playing'
    const sleeping = s.sleepUntilMs > s.elapsedMs && this.mode === 'playing'
    // 档位位置: 第 n 档起点前 2 秒开始平滑过渡; 表现量按真实帧间隔缓动
    const dt = this.game.loop.delta / 1000
    const approach = (cur: number, to: number, rate: number) =>
      cur < to ? Math.min(to, cur + rate * dt) : Math.max(to, cur - rate * dt)
    const stageNow = this.mode === 'menu' ? 0 : TUNING.stages.filter((st) => s.elapsedMs >= st.fromMs).length - 1
    this.skyPos = approach(this.skyPos, stageNow, UI.skyBlendPerSec)
    bgm.setFever(fever)
    this.feverAmt = approach(this.feverAmt, fever ? 1 : 0, UI.feverBlendPerSec)
    this.sleepAmt = approach(this.sleepAmt, sleeping ? 1 : 0, UI.sleepBlendPerSec)
    // 云漂移: 越过封顶档前按 0→1 平滑加速到 cloudDriftFastFactor 倍
    const fast = Math.max(0, Math.min(1, this.skyPos - (TUNING.stages.length - 2)))
    this.cloudDrift += dt * UI.cloudDriftPxPerSec * (1 + (UI.cloudDriftFastFactor - 1) * fast)
    drawBackground(g, { stage: this.skyPos, fever: this.feverAmt, tMs: this.time.now, cloudDrift: this.cloudDrift })

    const x = this.mode === 'playing' || this.mode === 'result' ? s.playerX : TUNING.width / 2
    if (this.mode !== 'menu') for (const d of s.drops) drawDrop(g, d)
    drawSleepDim(g, this.sleepAmt)
    drawDragon(g, x, fever, sleeping, this.time.now)
    drawFeverGlow(g, this.feverAmt, this.time.now)
    this.drawMuteButton()
    this.renderPromo()

    if (this.mode === 'menu') return
    this.timeText.setText(`时间 ${Math.ceil(Math.min(s.remainingMs, TUNING.maxElapsedMs - s.elapsedMs) / 1000)}`)
    this.stageText.setText(`第${stageNow + 1}档${stageNow === TUNING.stages.length - 1 ? ' MAX' : ''}`)
    this.scoreText.setText(`${s.score}`)
    this.comboText.setText(s.combo > 0 ? `连击 ${s.combo}` : '')
    this.feverText.setText(fever ? `狂热 ×${TUNING.feverMultiplier}  ${((s.feverUntilMs - s.elapsedMs) / 1000).toFixed(1)}s` : '')
    this.sleepText.setText(sleeping ? `Zzz ${((s.sleepUntilMs - s.elapsedMs) / 1000).toFixed(1)}s` : '')
    this.sleepText.setX(x).setAlpha(0.75 + 0.25 * Math.sin(this.time.now / 160))
    for (let i = 0; i < TUNING.hearts; i++) {
      drawHeart(g, TUNING.width - 24 - i * 28, 24, i < s.hearts)
    }
    if (this.mode === 'playing') this.renderRankHud(g, s.score)
  }

  /** HUD: 小徽章 + 段位名 + 段内进度条 + 距下一段分差 */
  private renderRankHud(g: Phaser.GameObjects.Graphics, score: number): void {
    const p = rankProgress(score)
    drawRankBadge(g, p.rank, 24, 84, 11, this.time.now)
    this.rankText.setText(p.rank.name).setColor(p.rank.css)
    g.fillStyle(0xffffff, 0.55)
    g.fillRoundedRect(44, 80, 64, 6, 3)
    g.fillStyle(p.rank.color, 1)
    if (p.ratio > 0) g.fillRoundedRect(44, 80, Math.max(6, 64 * p.ratio), 6, 3)
    this.rankDiffText.setText(p.next ? `差${p.remaining}分` : '已封顶')
  }

  /** 跨段弹窗: 徽章放大 + 文案淡出; 王者/奶瓶之神更大更久 */
  private renderPromo(): void {
    const pg = this.promoGfx
    pg.clear()
    const pr = this.promo
    const rank = pr ? RANKS[pr.idx] : null
    const dur = rank?.grand ? 2600 : 1500
    const a = pr ? this.time.now - pr.born : 0
    if (!pr || !rank || a >= dur || this.mode !== 'playing') {
      this.promoText.setVisible(false)
      if (pr && (a >= dur || this.mode !== 'playing')) this.promo = null
      return
    }
    const pop = Math.min(1, a / 260)
    const k = 0.4 + 0.6 * (1 - (1 - pop) ** 3) * (rank.grand ? 1.35 : 1)
    const fade = a < dur - 400 ? 1 : (dur - a) / 400
    if (rank.grand) {
      pg.fillStyle(rank.id === 'god' ? 0xffd23f : 0xe63946, 0.18 * fade)
      pg.fillRect(0, 0, TUNING.width, TUNING.height)
    }
    drawRankBadge(pg, rank, TUNING.width / 2, 190, 44 * k, this.time.now, fade)
    this.promoText
      .setText(`晋升${rank.name}!`)
      .setColor(rank.css)
      .setFontSize(rank.grand ? 52 : 40)
      .setScale(k)
      .setAlpha(fade)
      .setY(250)
      .setVisible(true)
  }

  private drawMuteButton(): void {
    const m = this.muteGfx
    const cx = TUNING.width - 24
    const cy = 66
    m.clear()
    m.fillStyle(0xffffff, 0.6)
    m.fillCircle(cx, cy, 15)
    m.fillStyle(0x5a4300, 1)
    m.fillRect(cx - 8, cy - 3, 5, 6)
    m.fillTriangle(cx - 3, cy - 3, cx + 3, cy - 8, cx + 3, cy + 8)
    m.fillTriangle(cx - 3, cy + 3, cx - 3, cy - 3, cx + 3, cy + 8)
    m.lineStyle(2.5, isMuted() ? 0xd62b2b : 0x5a4300, 1)
    m.beginPath()
    if (isMuted()) {
      m.moveTo(cx + 6, cy - 5)
      m.lineTo(cx + 13, cy + 5)
      m.moveTo(cx + 13, cy - 5)
      m.lineTo(cx + 6, cy + 5)
    } else {
      m.moveTo(cx + 7, cy - 4)
      m.lineTo(cx + 9, cy)
      m.lineTo(cx + 7, cy + 4)
    }
    m.strokePath()
  }

  private setHudVisible(v: boolean): void {
    for (const t of [this.timeText, this.stageText, this.scoreText, this.comboText, this.feverText, this.sleepText, this.rankText, this.rankDiffText]) t.setVisible(v)
  }

  // ---------- 界面 ----------

  private text(x: number, y: number, str: string, size: number, align: 'left' | 'center'): Txt {
    const t = this.add
      .text(x, y, str, {
        fontFamily: UI.fontFamily,
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color: UI.textColor,
        align,
      })
      .setOrigin(align === 'center' ? 0.5 : 0, 0)
      .setResolution(DPR)
    return t
  }

  private clearOverlay(): void {
    this.overlay?.destroy()
    this.overlay = null
  }

  private panel(): Phaser.GameObjects.Container {
    this.clearOverlay()
    const c = this.add.container(0, 0).setDepth(10)
    const dim = this.add.rectangle(0, 0, TUNING.width, TUNING.height, 0xffffff, 0.35).setOrigin(0)
    const card = this.add.graphics()
    card.fillStyle(0xfffbe0, 1)
    card.fillRoundedRect(30, 130, TUNING.width - 60, 330, 28)
    card.lineStyle(4, 0xffd93d, 1)
    card.strokeRoundedRect(30, 130, TUNING.width - 60, 330, 28)
    c.add([dim, card])
    this.overlay = c
    return c
  }

  private button(c: Phaser.GameObjects.Container, y: number, label: string): void {
    const w = 200
    const h = 56
    const x = TUNING.width / 2
    const bg = this.add.graphics()
    const paint = (down: boolean) => {
      bg.clear()
      bg.fillStyle(down ? 0x2a6fc0 : 0x3d8ee8, 1)
      bg.fillRoundedRect(x - w / 2, y - h / 2 + (down ? 2 : 0), w, h, 28)
    }
    paint(false)
    const t = this.text(x, y - 14, label, 26, 'center').setColor('#ffffff')
    const zone = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true })
    zone.on('pointerdown', () => {
      paint(true)
      sfx.click()
    })
    zone.on('pointerout', () => paint(false))
    zone.on('pointerup', () => this.startRound()) // 抬起时开始, 避免同一次按下被当作拖动
    c.add([bg, t, zone])
  }

  private showMenu(): void {
    this.mode = 'menu'
    bgm.setMood('menu')
    bgm.setFever(false)
    this.setHudVisible(false)
    this.view = createInitialState()
    const best = readBest()
    const c = this.panel()
    c.add([
      this.text(TUNING.width / 2, 156, '小黄龙接奶瓶', 38, 'center'),
      this.text(TUNING.width / 2, 224, '拖动接奶瓶，避开辣椒和闹钟', 18, 'center'),
      this.text(TUNING.width / 2, 262, `历史最佳  ${best}`, 22, 'center').setColor(UI.accentColor),
      this.text(TUNING.width / 2, 340, '电脑可用 ← → 键移动', 14, 'center'),
    ])
    if (best > 0) {
      const rank = rankForScore(best)
      c.add([this.badgeGfx(rank, TUNING.width / 2 - 56, 306, 15), this.text(TUNING.width / 2 - 34, 295, `${rank.name}段位`, 18, 'left').setColor(rank.css).setStroke('#6b5a2a', 2)])
    }
    this.button(c, 380, '开始')
  }

  private badgeGfx(rank: Rank, x: number, y: number, r: number): Phaser.GameObjects.Graphics {
    const bg = this.add.graphics()
    drawRankBadge(bg, rank, x, y, r, 0)
    return bg
  }

  private showResult(s: State, best: number, isNew: boolean, oldBest: number): void {
    const c = this.panel()
    const reason = s.end === 'time' ? '时间到！' : '心用完了'
    const p = rankProgress(s.score)
    const newRank = p.index > rankIndexForScore(oldBest)
    const cx = TUNING.width / 2
    c.add([
      this.text(cx, 142, reason, 26, 'center'),
      this.badgeGfx(p.rank, cx - 78, 206, 26),
      this.text(cx - 42, 174, p.rank.name, 28, 'left').setColor(p.rank.css).setStroke('#6b5a2a', 3),
      this.text(cx - 42, 210, `本局得分  ${s.score}`, 20, 'left'),
      this.text(cx, 252, p.next ? `距${p.next.name}还差 ${p.remaining} 分` : p.rank.hidden ? '登峰造极 · 奶瓶之神!' : '已达最高段位', 16, 'center').setColor(p.rank.id === 'silver' ? '#7a8594' : UI.textColor),
      this.text(cx, 278, `最高连击  ${s.maxCombo}`, 18, 'center'),
      this.text(cx, 304, `历史最佳  ${best}`, 18, 'center').setColor(UI.accentColor),
    ])
    if (newRank) c.add(this.text(cx, 330, `新纪录！首次达成${p.rank.name}`, 20, 'center').setColor(UI.dangerColor))
    else if (isNew) c.add(this.text(cx, 330, '新纪录！', 22, 'center').setColor(UI.dangerColor))
    this.button(c, 392, '再来一局')
  }
}
