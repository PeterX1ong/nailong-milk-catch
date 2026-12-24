import Phaser from 'phaser'
import { TUNING, UI } from '../config/tuning'
import { FrameGate } from '../game/frameGate'
import { createRound } from '../game/round'
import { createInitialState } from '../game/rules'
import type { Events, Input, Kind, Round, State } from '../game/types'
import { readBest, saveBest } from '../storage/best'
import { drawBackground, drawDragon, drawDrop, drawHeart } from './draw'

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
  private overlay: Phaser.GameObjects.Container | null = null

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
    this.setHudVisible(false)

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
    this.keys.enter.on('down', () => this.onConfirmKey())
    this.keys.space.on('down', () => this.onConfirmKey())

    this.input.addPointer(2)
    this.input.on('pointerdown', this.onPointerDown, this)
    this.input.on('pointermove', this.onPointerMove, this)
    this.input.on('pointerup', this.onPointerEnd, this)
    this.input.on('pointerupoutside', this.onPointerEnd, this)
    this.input.on('gameout', this.releaseInput, this)
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('blur', this.releaseInput)

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.detachRound()
      document.removeEventListener('visibilitychange', this.onVisibility)
      window.removeEventListener('blur', this.releaseInput)
    })

    this.showMenu()
  }

  // ---------- 输入 ----------

  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.mode !== 'playing' || this.dragId !== null) return // 只跟随首个触点
    if (!p.wasTouch && !p.leftButtonDown()) return
    this.dragId = p.id
    this.dragLastX = p.x
    this.dragDx = 0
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
      this.releaseInput()
      this.input.keyboard?.resetKeys()
    } else {
      this.gate.show()
    }
  }

  private onConfirmKey(): void {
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
    on('round:update', (s) => (this.view = s))
    on('drop:resolve', (e) => this.onResolve(e))
    on('round:end', (s) => this.onEnd(s))
    this.round = round
    this.mode = 'playing'
    this.setHudVisible(true)
    round.start()
  }

  private onResolve(e: Events['drop:resolve']): void {
    if (!e.caught) return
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
    this.releaseInput()
    // 每局只结算一次: round:end 只发一次
    const oldBest = readBest()
    const best = saveBest(s.score)
    this.showResult(s, best, s.score > oldBest)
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
    drawBackground(g)

    const fever = s.elapsedMs < s.feverUntilMs
    const sleeping = s.sleepUntilMs > s.elapsedMs
    const x = this.mode === 'playing' || this.mode === 'result' ? s.playerX : TUNING.width / 2
    if (this.mode !== 'menu') for (const d of s.drops) drawDrop(g, d)
    drawDragon(g, x, fever && this.mode === 'playing', sleeping, this.time.now)

    if (this.mode === 'menu') return
    this.timeText.setText(`时间 ${Math.ceil(s.remainingMs / 1000)}`)
    this.scoreText.setText(`${s.score}`)
    this.comboText.setText(s.combo > 0 ? `连击 ${s.combo}` : '')
    this.feverText.setText(fever ? `狂热 ×${TUNING.feverMultiplier}  ${((s.feverUntilMs - s.elapsedMs) / 1000).toFixed(1)}s` : '')
    this.sleepText.setText(sleeping ? `Zzz ${((s.sleepUntilMs - s.elapsedMs) / 1000).toFixed(1)}s` : '')
    this.sleepText.setX(x)
    for (let i = 0; i < TUNING.hearts; i++) {
      drawHeart(g, TUNING.width - 24 - i * 28, 24, i < s.hearts)
    }
  }

  private setHudVisible(v: boolean): void {
    for (const t of [this.timeText, this.scoreText, this.comboText, this.feverText, this.sleepText]) t.setVisible(v)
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
    zone.on('pointerdown', () => paint(true))
    zone.on('pointerout', () => paint(false))
    zone.on('pointerup', () => this.startRound()) // 抬起时开始, 避免同一次按下被当作拖动
    c.add([bg, t, zone])
  }

  private showMenu(): void {
    this.mode = 'menu'
    this.setHudVisible(false)
    this.view = createInitialState()
    const c = this.panel()
    c.add([
      this.text(TUNING.width / 2, 156, '奶龙接奶瓶', 38, 'center'),
      this.text(TUNING.width / 2, 224, '拖动接奶瓶，避开辣椒和闹钟', 18, 'center'),
      this.text(TUNING.width / 2, 262, `历史最佳  ${readBest()}`, 22, 'center').setColor(UI.accentColor),
      this.text(TUNING.width / 2, 296, '电脑可用 ← → 键移动', 14, 'center'),
    ])
    this.button(c, 380, '开始')
  }

  private showResult(s: State, best: number, isNew: boolean): void {
    const c = this.panel()
    const reason = s.end === 'time' ? '时间到！' : '心用完了'
    c.add([
      this.text(TUNING.width / 2, 150, reason, 32, 'center'),
      this.text(TUNING.width / 2, 204, `本局得分  ${s.score}`, 26, 'center'),
      this.text(TUNING.width / 2, 244, `最高连击  ${s.maxCombo}`, 20, 'center'),
      this.text(TUNING.width / 2, 278, `历史最佳  ${best}`, 20, 'center').setColor(UI.accentColor),
    ])
    if (isNew) c.add(this.text(TUNING.width / 2, 314, '新纪录！', 24, 'center').setColor(UI.dangerColor))
    this.button(c, 392, '再来一局')
  }
}
