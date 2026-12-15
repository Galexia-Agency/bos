import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { testTimeout: 60000, hookTimeout: 90000, exclude: ['legacy/**', 'node_modules/**', '.output/**'] }
})
