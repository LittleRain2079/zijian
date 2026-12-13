import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'

// 版本号只在 package.json 里写一处，构建时写进产物，显示在「使用说明」里
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// 产物是单个 HTML：离线双击即可打开，也可直接上传到社区。
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'es2022',
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 4000,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
