import { defineConfig } from 'vitest/config'

export default defineConfig({
  // 相对路径, 适配 GitHub Pages 子路径部署
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
})
