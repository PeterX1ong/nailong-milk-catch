// 仅声明本项目用到的微信小游戏 API (避免引入外部类型包)。
interface WxTouch {
  identifier: number
  clientX: number
  clientY: number
}
interface WxTouchEvent {
  touches: WxTouch[]
  changedTouches: WxTouch[]
}
interface WxWebAudioContext {
  readonly currentTime: number
  readonly destination: AudioNode
  readonly state?: string
  resume?: () => Promise<void> | void
  createOscillator(): OscillatorNode
  createGain(): GainNode
}
declare const wx: {
  createCanvas(): HTMLCanvasElement
  getSystemInfoSync(): { windowWidth: number; windowHeight: number; pixelRatio: number }
  getStorageSync(key: string): unknown
  setStorageSync(key: string, value: string): void
  onTouchStart(cb: (e: WxTouchEvent) => void): void
  onTouchMove(cb: (e: WxTouchEvent) => void): void
  onTouchEnd(cb: (e: WxTouchEvent) => void): void
  onTouchCancel(cb: (e: WxTouchEvent) => void): void
  onHide(cb: () => void): void
  onShow(cb: () => void): void
  createWebAudioContext(): WxWebAudioContext
  showShareMenu(opt: { withShareTicket?: boolean }): void
  onShareAppMessage(cb: () => { title: string }): void
  shareAppMessage(opt: { title: string }): void
}
