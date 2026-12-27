// wx 同步存储适配成 src/storage/best.ts 期望的 getItem/setItem 形状 (规则与网页版同源)
import { BEST_KEY, createBestStore } from '../../src/storage/best'

export const storage = {
  getItem(key: string): string | null {
    try {
      const v = wx.getStorageSync(key)
      return typeof v === 'string' && v !== '' ? v : null
    } catch {
      return null
    }
  },
  setItem(key: string, value: string): void {
    wx.setStorageSync(key, value)
  },
}

const store = createBestStore(() => storage)
export const readBest = (): number => store.readBest()
export const saveBest = (score: number): number => store.saveBest(score)
export { BEST_KEY }
