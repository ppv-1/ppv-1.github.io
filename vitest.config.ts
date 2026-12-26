import { configDefaults, defineConfig } from 'vitest/config'
import { AREAS, testGlobs } from './tools/verify-areas.ts'

// Unit tests are pure logic and run in Node. Tests sit beside the code they cover.
// One project per game, so one game's tests can run alone: npx vitest run --project gravity
export default defineConfig({
  test: {
    projects: AREAS.map((name) => {
      const { include, exclude } = testGlobs(name)
      return { test: { name, environment: 'node' as const, include, exclude: [...configDefaults.exclude, ...exclude] } }
    }),
  },
})
