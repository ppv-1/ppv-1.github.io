import { defineConfig } from 'vitest/config'

// Unit tests are pure logic and run in Node. Tests sit beside the code they cover.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'farm-server/**/*.test.ts', 'tools/**/*.test.ts'],
  },
})
