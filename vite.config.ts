import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves from /docs on master. One page per game plus the landing (specs/farm/site.md rule 1).
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    rollupOptions: { input: { landing: 'index.html', tet: 'tet/index.html', farm: 'farm/index.html' } },
  },
})
