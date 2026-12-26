import { defineConfig, normalizePath } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Git worktrees live here; watching those copies of the repo made the first page load take over 25 s.
  server: { watch: { ignored: [`${normalizePath(import.meta.dirname)}/.claude/**`] } },
  // GitHub Pages serves from /docs on master. One page per game plus the landing (specs/farm/site.md rule 1).
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    rollupOptions: { input: { landing: 'index.html', tet: 'tet/index.html', farm: 'farm/index.html', gravity: 'gravity/index.html' } },
  },
})
