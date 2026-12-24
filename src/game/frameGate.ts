/**
 * 页面隐藏时暂停: 隐藏期间及恢复后的第一帧都不推进游戏时间, 不补算后台时间。
 * 纯逻辑, 便于测试; 场景在 visibilitychange 时调用 hide/show。
 */
export class FrameGate {
  private hidden = false
  private skipNext = false

  hide(): void {
    this.hidden = true
  }

  show(): void {
    if (!this.hidden) return
    this.hidden = false
    this.skipNext = true
  }

  /** 返回应推进的毫秒数; null 表示本帧不推进 */
  consume(deltaMs: number): number | null {
    if (this.hidden) return null
    if (this.skipNext) {
      this.skipNext = false
      return null
    }
    return deltaMs > 0 ? deltaMs : null
  }
}
