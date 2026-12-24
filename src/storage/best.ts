export const BEST_KEY = 'nailong-milk-catch:best:v1'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export interface BestStore {
  readBest(): number
  saveBest(score: number): number
}

function parse(raw: string | null): number {
  if (raw === null) return 0
  try {
    const rec: unknown = JSON.parse(raw)
    if (typeof rec === 'object' && rec !== null) {
      const r = rec as { version?: unknown; bestScore?: unknown }
      if (r.version === 1 && typeof r.bestScore === 'number' && Number.isSafeInteger(r.bestScore) && r.bestScore >= 0) {
        return r.bestScore
      }
    }
  } catch {
    /* 损坏记录按 0 处理 */
  }
  return 0
}

/** getStorage 可注入 (测试用模拟存储); 取存储本身也可能抛错, 一并降级 */
export function createBestStore(getStorage: () => StorageLike | null | undefined): BestStore {
  let memory = 0 // 读写异常时保留页面内最高值

  function readStored(): number {
    try {
      const st = getStorage()
      return st ? parse(st.getItem(BEST_KEY)) : 0
    } catch {
      return 0
    }
  }

  function readBest(): number {
    return Math.max(readStored(), memory)
  }

  function saveBest(score: number): number {
    const old = readBest()
    if (!Number.isSafeInteger(score) || score <= old) return old
    memory = score
    try {
      getStorage()?.setItem(BEST_KEY, JSON.stringify({ version: 1, bestScore: score }))
    } catch {
      /* 写入被拒: 仍以内存最高值为准 */
    }
    return score
  }

  return { readBest, saveBest }
}

const defaultStore = createBestStore(() => globalThis.localStorage)
export const readBest = (): number => defaultStore.readBest()
export const saveBest = (score: number): number => defaultStore.saveBest(score)
