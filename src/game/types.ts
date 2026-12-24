export type Kind = 'milk' | 'gold' | 'star' | 'pepper' | 'clock'
export type Stage = { fromMs: number; intervalMs: number; speed: number }
export type Drop = { id: number; kind: Kind; x: number; y: number; speed: number }
export type State = {
  elapsedMs: number
  remainingMs: number
  hearts: number
  score: number
  combo: number
  maxCombo: number
  feverUntilMs: number
  sleepUntilMs: number
  playerX: number
  drops: readonly Drop[]
  nextSpawnMs: number
  end: null | 'time' | 'hearts'
}
export type Input = { dragDx: number | null; axis: -1 | 0 | 1 }
export type Events = {
  'drop:spawn': Drop
  'drop:resolve': { id: number; kind: Kind; caught: boolean; points: number }
  'fever:start': { untilMs: number }
  'round:update': State
  'round:end': State
}
export interface Round {
  on<K extends keyof Events>(name: K, fn: (payload: Events[K]) => void): () => void
  start(): void
  step(dtMs: number, input: Input): void
}

/** 掉落表的一行 (config/tuning.ts 中存储) */
export type DropSpec = { kind: Kind; weight: number; points: number; comboGain: number }
