import { defineConfig } from 'vite'

// 微信小游戏产物: 把 minigame/src 与共享逻辑层 (src/config、src/game、src/storage、src/audio)
// 打成单文件 minigame/game.js。不含 Phaser。
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'minigame',
    emptyOutDir: false,
    target: 'es2017',
    minify: true,
    lib: {
      entry: 'minigame/src/main.ts',
      formats: ['cjs'],
      fileName: () => 'game.js',
    },
  },
})
