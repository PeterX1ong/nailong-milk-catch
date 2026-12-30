// 微信小游戏入口: 原生 Canvas 2D 外壳。逻辑层 (createRound/TUNING/FrameGate/存档规则) 与网页版同源。
import { TUNING, UI } from '../../src/config/tuning'
import { FrameGate } from '../../src/game/frameGate'
import { createRound } from '../../src/game/round'
import { type Rank, rankForScore, rankIndexForScore, rankProgress, RANKS } from '../../src/game/rank'
import { drawRankBadge } from '../../src/game/rankBadge'
import { createInitialState } from '../../src/game/rules'
import type { Events, Input, Kind, Round, State } from '../../src/game/types'
import { bgm, isMuted, pauseAudio, resumeAudio, sfx, toggleMuted, unlock } from './audio'
import { drawBackground, drawDragon, drawDrop, drawFeverGlow, drawHeart, drawSleepDim } from './draw'
import { css, Gfx } from './gfx'
import { readBest, saveBest } from './storage'

const SHARE_TITLE = '小黄龙接奶瓶' // 正式名称
const MAX_FRAME_MS = 100 // 单帧最长推进, 防卡顿后的大步长

type Mode = 'menu' | 'playing' | 'result'
type Target = 'mute' | 'start' | 'share'

const sys = wx.getSystemInfoSync()
const screen = wx.createCanvas()
const dpr = Math.min(sys.pixelRatio || 1, 3)
screen.width = Math.round(sys.windowWidth * dpr)
screen.height = Math.round(sys.windowHeight * dpr)
const ctx = screen.getContext('2d')!
const g = new Gfx(ctx)

// 逻辑坐标 360x640 等比缩放并居中 (letterbox)
const fit = Math.min(sys.windowWidth / TUNING.width, sys.windowHeight / TUNING.height)
const offX = (sys.windowWidth - TUNING.width * fit) / 2
const offY = (sys.windowHeight - TUNING.height * fit) / 2
const toLogicX = (cx: number): number => (cx - offX) / fit
const toLogicY = (cy: number): number => (cy - offY) / fit

let mode: Mode = 'menu'
let round: Round | null = null
let unsubs: Array<() => void> = []
let view: State = createInitialState()
const gate = new FrameGate()

// 表现层平滑量 (不进入逻辑层)
let skyPos = 0
let cloudDrift = 0
let feverAmt = 0
let sleepAmt = 0
let shakeUntil = 0
let lastResult: { score: number; maxCombo: number; end: State['end']; best: number; isNew: boolean; newRank: boolean } | null = null
let rankIdx = 0
let promo: { idx: number; born: number } | null = null

type Popup = { text: string; size: number; color: string; stroke: boolean; x: number; y0: number; y1: number; born: number; dur: number }
let popups: Popup[] = []
let feverBannerAt = -1e9

// ---------- 输入 (只跟首个触点, 拖动 1:1) ----------

let dragId: number | null = null
let dragLastX = 0
let dragDx = 0
let tap: { id: number; target: Target } | null = null

const BTN_W = 200
const BTN_H = 56
const MENU_BTN_Y = 380
const RESULT_BTN_Y = 392
const SHARE_Y = 440
const SHARE_W = 120
const SHARE_H = 34
const MUTE_X = TUNING.width - 24
const MUTE_Y = 66

function hitTest(lx: number, ly: number): Target | null {
  if (lx >= TUNING.width - 48 && ly >= 48 && ly <= 84) return 'mute'
  if (mode === 'playing') return null
  const by = mode === 'menu' ? MENU_BTN_Y : RESULT_BTN_Y
  const cx = TUNING.width / 2
  if (Math.abs(lx - cx) <= BTN_W / 2 && Math.abs(ly - by) <= BTN_H / 2) return 'start'
  if (Math.abs(lx - cx) <= SHARE_W / 2 && Math.abs(ly - SHARE_Y) <= SHARE_H / 2) return 'share'
  return null
}

function releaseInput(): void {
  dragId = null
  dragDx = 0
}

function onTouchStart(e: WxTouchEvent): void {
  for (const t of e.changedTouches) {
    const lx = toLogicX(t.clientX)
    const ly = toLogicY(t.clientY)
    const target = hitTest(lx, ly)
    if (target) {
      if (!tap) tap = { id: t.identifier, target }
      continue
    }
    if (mode === 'playing' && dragId === null) {
      dragId = t.identifier // 只跟随首个触点
      dragLastX = lx
      dragDx = 0
    }
  }
}

function onTouchMove(e: WxTouchEvent): void {
  if (dragId === null) return
  for (const t of e.changedTouches) {
    if (t.identifier !== dragId) continue
    const lx = toLogicX(t.clientX)
    dragDx += lx - dragLastX
    dragLastX = lx
  }
}

function onTouchEnd(e: WxTouchEvent): void {
  for (const t of e.changedTouches) {
    if (t.identifier === dragId) releaseInput()
    if (tap && tap.id === t.identifier) {
      const hit = hitTest(toLogicX(t.clientX), toLogicY(t.clientY))
      const target = tap.target
      tap = null
      unlock()
      if (hit === target) fire(target)
    }
  }
  unlock()
}

function onTouchCancel(e: WxTouchEvent): void {
  for (const t of e.changedTouches) {
    if (t.identifier === dragId) releaseInput()
    if (tap && tap.id === t.identifier) tap = null
  }
}

function fire(target: Target): void {
  if (target === 'mute') {
    toggleMuted()
    sfx.click()
  } else if (target === 'start') {
    sfx.click()
    startRound() // 抬起时开始, 避免同一次按下被当作拖动
  } else {
    sfx.click()
    wx.shareAppMessage({ title: SHARE_TITLE })
  }
}

function readInput(): Input {
  const input: Input = { dragDx: dragId !== null ? dragDx : null, axis: 0 }
  dragDx = 0
  return input
}

// ---------- 回合 ----------

function detachRound(): void {
  for (const off of unsubs) off()
  unsubs = []
  round = null
}

function startRound(): void {
  detachRound()
  releaseInput()
  popups = []
  const r = createRound(Math.random)
  const on = <K extends keyof Events>(n: K, fn: (p: Events[K]) => void) => unsubs.push(r.on(n, fn))
  on('round:update', (s) => {
    view = s
    checkPromotion(s.score)
  })
  on('drop:resolve', onResolve)
  on('round:end', onEnd)
  on('fever:start', onFever)
  skyPos = 0
  cloudDrift = 0
  feverAmt = 0
  sleepAmt = 0
  rankIdx = 0
  promo = null
  round = r
  mode = 'playing'
  bgm.setMood('play')
  r.start()
}

function checkPromotion(score: number): void {
  const idx = rankIndexForScore(score)
  if (idx <= rankIdx) return
  rankIdx = idx // 一次跨多段只弹最终段位
  promo = { idx, born: now() }
  if (RANKS[idx].grand) sfx.promoteGrand()
  else sfx.promote()
}

function onFever(): void {
  sfx.fever()
  const wasFever = view.elapsedMs < view.feverUntilMs // view 仍是触发前的快照
  if (!wasFever) feverBannerAt = now()
}

function onResolve(e: Events['drop:resolve']): void {
  if (!e.caught) return
  if (e.kind === 'milk') sfx.milk(view.combo)
  else sfx[e.kind]()
  const label: Record<Kind, string> = { milk: `+${e.points}`, gold: `+${e.points}`, star: '+5s', pepper: '-1 ♥', clock: 'Zzz' }
  const color = e.kind === 'pepper' ? UI.dangerColor : e.kind === 'clock' ? UI.accentColor : UI.textColor
  const y = UI.dragonCenterY - 60
  popups.push({ text: label[e.kind], size: 22, color, stroke: false, x: view.playerX, y0: y, y1: y - 40, born: now(), dur: UI.popupMs })
  if (e.kind === 'pepper') shakeUntil = now() + UI.shakeMs
}

function onEnd(s: State): void {
  mode = 'result'
  bgm.setMood('result')
  bgm.setFever(false)
  sfx.end()
  releaseInput()
  const oldBest = readBest()
  const best = saveBest(s.score)
  lastResult = { score: s.score, maxCombo: s.maxCombo, end: s.end, best, isNew: s.score > oldBest, newRank: rankIndexForScore(s.score) > rankIndexForScore(oldBest) }
}

// ---------- 生命周期 ----------

wx.onHide(() => {
  gate.hide()
  pauseAudio()
  releaseInput()
  tap = null
})
wx.onShow(() => {
  gate.show()
  resumeAudio()
})

// ---------- 渲染 ----------

const now = (): number => Date.now()
const approach = (cur: number, to: number, rate: number, dt: number): number =>
  cur < to ? Math.min(to, cur + rate * dt) : Math.max(to, cur - rate * dt)

function text(str: string, x: number, y: number, size: number, o: { align?: 'left' | 'center'; color?: string; stroke?: string; alpha?: number } = {}): void {
  ctx.font = `bold ${size}px ${UI.fontFamily}`
  ctx.textAlign = o.align ?? 'center'
  ctx.textBaseline = 'top'
  ctx.globalAlpha = o.alpha ?? 1
  if (o.stroke) {
    ctx.lineJoin = 'round'
    ctx.lineWidth = size >= 40 ? 8 : 5
    ctx.strokeStyle = o.stroke
    ctx.strokeText(str, x, y)
  }
  ctx.fillStyle = o.color ?? UI.textColor
  ctx.fillText(str, x, y)
  ctx.globalAlpha = 1
}

function button(y: number, w: number, h: number, label: string, size: number, fill: number): void {
  const x = TUNING.width / 2
  g.fillStyle(fill, 1)
  g.fillRoundedRect(x - w / 2, y - h / 2, w, h, h / 2)
  text(label, x, y - size / 2 - 1, size, { color: '#ffffff' })
}

function drawMuteButton(): void {
  const cx = MUTE_X
  const cy = MUTE_Y
  g.fillStyle(0xffffff, 0.6)
  g.fillCircle(cx, cy, 15)
  g.fillStyle(0x5a4300, 1)
  g.fillRect(cx - 8, cy - 3, 5, 6)
  g.fillTriangle(cx - 3, cy - 3, cx + 3, cy - 8, cx + 3, cy + 8)
  g.fillTriangle(cx - 3, cy + 3, cx - 3, cy - 3, cx + 3, cy + 8)
  g.lineStyle(2.5, isMuted() ? 0xd62b2b : 0x5a4300, 1)
  ctx.lineCap = 'butt'
  if (isMuted()) g.strokeLines([[cx + 6, cy - 5, cx + 13, cy + 5], [cx + 13, cy - 5, cx + 6, cy + 5]])
  else g.strokeLines([[cx + 7, cy - 4, cx + 9, cy], [cx + 9, cy, cx + 7, cy + 4]])
}

function drawPanel(): void {
  g.fillStyle(0xffffff, 0.35)
  g.fillRect(0, 0, TUNING.width, TUNING.height)
  g.fillStyle(0xfffbe0, 1)
  g.fillRoundedRect(30, 130, TUNING.width - 60, 330, 28)
  g.lineStyle(4, 0xffd93d, 1)
  g.strokeRoundedRect(30, 130, TUNING.width - 60, 330, 28)
}

function drawMenu(): void {
  drawPanel()
  const cx = TUNING.width / 2
  text('小黄龙接奶瓶', cx, 156, 38)
  text('拖动接奶瓶，避开辣椒和闹钟', cx, 224, 18)
  const best = readBest()
  text(`历史最佳  ${best}`, cx, 262, 22, { color: UI.accentColor })
  if (best > 0) {
    const rank = rankForScore(best)
    drawRankBadge(g, rank, cx - 56, 306, 15, now())
    text(`${rank.name}段位`, cx - 34, 295, 18, { align: 'left', color: rank.css, stroke: '#6b5a2a' })
  }
  button(MENU_BTN_Y, BTN_W, BTN_H, '开始', 26, 0x3d8ee8)
  button(SHARE_Y, SHARE_W, SHARE_H, '分享', 16, 0x6bb3f0)
}

function drawResult(): void {
  const r = lastResult
  if (!r) return
  drawPanel()
  const cx = TUNING.width / 2
  const p = rankProgress(r.score)
  text(r.end === 'time' ? '时间到！' : '心用完了', cx, 142, 26)
  drawRankBadge(g, p.rank, cx - 78, 206, 26, now())
  text(p.rank.name, cx - 42, 174, 28, { align: 'left', color: p.rank.css, stroke: '#6b5a2a' })
  text(`本局得分  ${r.score}`, cx - 42, 210, 20, { align: 'left' })
  const tip = p.next ? `距${p.next.name}还差 ${p.remaining} 分` : p.rank.hidden ? '登峰造极 · 奶瓶之神!' : '已达最高段位'
  text(tip, cx, 252, 16, { color: p.rank.id === 'silver' ? '#7a8594' : UI.textColor })
  text(`最高连击  ${r.maxCombo}`, cx, 278, 18)
  text(`历史最佳  ${r.best}`, cx, 304, 18, { color: UI.accentColor })
  if (r.newRank) text(`新纪录！首次达成${p.rank.name}`, cx, 330, 20, { color: UI.dangerColor })
  else if (r.isNew) text('新纪录！', cx, 330, 22, { color: UI.dangerColor })
  button(RESULT_BTN_Y, BTN_W, BTN_H, '再来一局', 26, 0x3d8ee8)
  button(SHARE_Y, SHARE_W, SHARE_H, '分享', 16, 0x6bb3f0)
}

function drawHud(s: State, fever: boolean, sleeping: boolean, stageNow: number, x: number, t: number): void {
  const cx = TUNING.width / 2
  text(`时间 ${Math.ceil(Math.min(s.remainingMs, TUNING.maxElapsedMs - s.elapsedMs) / 1000)}`, 16, 12, 22, { align: 'left' })
  text(`第${stageNow + 1}档${stageNow === TUNING.stages.length - 1 ? ' MAX' : ''}`, 16, 40, 16, { align: 'left' })
  text(`${s.score}`, cx, 10, 28)
  if (s.combo > 0) text(`连击 ${s.combo}`, cx, 46, 18)
  if (fever) text(`狂热 ×${TUNING.feverMultiplier}  ${((s.feverUntilMs - s.elapsedMs) / 1000).toFixed(1)}s`, cx, 76, 20, { color: UI.dangerColor })
  if (sleeping) {
    text(`Zzz ${((s.sleepUntilMs - s.elapsedMs) / 1000).toFixed(1)}s`, x, UI.dragonCenterY - 80, 30, {
      color: UI.accentColor,
      stroke: '#ffffff',
      alpha: 0.75 + 0.25 * Math.sin(t / 160),
    })
  }
  for (let i = 0; i < TUNING.hearts; i++) drawHeart(g, TUNING.width - 24 - i * 28, 24, i < s.hearts)
  if (mode === 'playing') drawRankHud(s.score, t)
}

// HUD: 小徽章 + 段位名 + 段内进度条 + 距下一段分差
function drawRankHud(score: number, t: number): void {
  const p = rankProgress(score)
  drawRankBadge(g, p.rank, 24, 84, 11, t)
  text(p.rank.name, 44, 62, 13, { align: 'left', color: p.rank.css })
  g.fillStyle(0xffffff, 0.55)
  g.fillRoundedRect(44, 80, 64, 6, 3)
  g.fillStyle(p.rank.color, 1)
  if (p.ratio > 0) g.fillRoundedRect(44, 80, Math.max(6, 64 * p.ratio), 6, 3)
  text(p.next ? `差${p.remaining}分` : '已封顶', 44, 88, 11, { align: 'left' })
}

// 跨段弹窗: 徽章放大 + 文案淡出; 王者/奶瓶之神更大更久
function drawPromo(t: number): void {
  if (!promo) return
  const rank: Rank = RANKS[promo.idx]
  const dur = rank.grand ? 2600 : 1500
  const a = t - promo.born
  if (a >= dur || mode !== 'playing') {
    promo = null
    return
  }
  const pop = Math.min(1, a / 260)
  const k = 0.4 + 0.6 * (1 - (1 - pop) ** 3) * (rank.grand ? 1.35 : 1)
  const fade = a < dur - 400 ? 1 : (dur - a) / 400
  if (rank.grand) {
    g.fillStyle(rank.id === 'god' ? 0xffd23f : 0xe63946, 0.18 * fade)
    g.fillRect(0, 0, TUNING.width, TUNING.height)
  }
  drawRankBadge(g, rank, TUNING.width / 2, 190, 44 * k, t, fade)
  const size = (rank.grand ? 52 : 40) * k
  text(`晋升${rank.name}!`, TUNING.width / 2, 250 - size / 2, size, { color: rank.css, stroke: '#ffffff', alpha: fade })
}

function drawOverlays(t: number): void {
  drawPromo(t)
  popups = popups.filter((p) => t - p.born < p.dur)
  for (const p of popups) {
    const k = (t - p.born) / p.dur
    text(p.text, p.x, p.y0 + (p.y1 - p.y0) * k, p.size, { color: p.color, alpha: 1 - k })
  }
  const a = t - feverBannerAt
  if (a >= 0 && a < 1050) {
    const scale = a < 220 ? 0.4 + (1.15 - 0.4) * (a / 220) : 1.15
    const fade = a < 650 ? 0 : (a - 650) / 400
    const y = 200 - 40 * fade
    ctx.save()
    ctx.translate(TUNING.width / 2, y + 28)
    ctx.scale(scale, scale)
    text(`狂热 ×${TUNING.feverMultiplier}!`, 0, -28, 56, { color: '#ff7a00', stroke: '#ffffff', alpha: 1 - fade })
    ctx.restore()
  }
}

function render(dt: number, t: number): void {
  const s = view
  const playing = mode === 'playing'
  const fever = s.elapsedMs < s.feverUntilMs && playing
  const sleeping = s.sleepUntilMs > s.elapsedMs && playing
  const stageNow = mode === 'menu' ? 0 : TUNING.stages.filter((st) => s.elapsedMs >= st.fromMs).length - 1
  skyPos = approach(skyPos, stageNow, UI.skyBlendPerSec, dt)
  bgm.setFever(fever)
  feverAmt = approach(feverAmt, fever ? 1 : 0, UI.feverBlendPerSec, dt)
  sleepAmt = approach(sleepAmt, sleeping ? 1 : 0, UI.sleepBlendPerSec, dt)
  const fast = Math.max(0, Math.min(1, skyPos - (TUNING.stages.length - 2)))
  cloudDrift += dt * UI.cloudDriftPxPerSec * (1 + (UI.cloudDriftFastFactor - 1) * fast)

  // 屏幕: 黑边区域用天空顶色铺满, 再按 DPR 与等比缩放变换到逻辑坐标
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = css(UI.skyStages[0][0], 1)
  ctx.fillRect(0, 0, screen.width, screen.height)
  const k = dpr * fit
  let sx = 0
  let sy = 0
  if (t < shakeUntil) {
    const amp = UI.shakeIntensity * TUNING.width
    sx = (Math.random() * 2 - 1) * amp
    sy = (Math.random() * 2 - 1) * amp
  }
  ctx.setTransform(k, 0, 0, k, (offX + sx * fit) * dpr, (offY + sy * fit) * dpr)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, TUNING.width, TUNING.height)
  ctx.clip()

  drawBackground(g, { stage: skyPos, fever: feverAmt, tMs: t, cloudDrift })
  const x = mode === 'menu' ? TUNING.width / 2 : s.playerX
  if (mode !== 'menu') for (const d of s.drops) drawDrop(g, d)
  drawSleepDim(g, sleepAmt)
  drawDragon(g, x, fever, sleeping, t)
  drawFeverGlow(g, feverAmt, t)
  drawMuteButton()
  if (mode !== 'menu') drawHud(s, fever, sleeping, stageNow, x, t)
  drawOverlays(t)
  if (mode === 'menu') drawMenu()
  else if (mode === 'result') drawResult()
  ctx.restore()
}

// ---------- 主循环 ----------

wx.onTouchStart(onTouchStart)
wx.onTouchMove(onTouchMove)
wx.onTouchEnd(onTouchEnd)
wx.onTouchCancel(onTouchCancel)
wx.showShareMenu({ withShareTicket: false })
wx.onShareAppMessage(() => ({ title: SHARE_TITLE }))

let last = now()
function frame(): void {
  const t = now()
  const delta = Math.min(MAX_FRAME_MS, t - last)
  last = t
  if (mode === 'playing' && round) {
    const dt = gate.consume(delta)
    if (dt !== null) round.step(dt, readInput())
  }
  render(delta / 1000, t)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
