// Shadows, target highlights and HUD icons.
import { art, blank, put, rows } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16

function ellipse(w: number, h: number): string[] {
  const c = blank(w, h)
  const rx = w / 2 - 1
  const ry = h / 2 - 1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / rx
      const dy = (y + 0.5 - h / 2) / ry
      if (dx * dx + dy * dy <= 1) put(c, x, y, 'k')
    }
  }
  return rows(c)
}

function reach(): string[] {
  const c = blank(T, T)
  const corner = (sx: number, sy: number): void => {
    const at = (x: number, y: number, k: string): void => put(c, sx < 0 ? T - 1 - x : x, sy < 0 ? T - 1 - y : y, k)
    for (let i = 0; i < 5; i++) {
      at(i, 0, 'u')
      at(0, i, 'u')
    }
    for (let i = 1; i < 4; i++) {
      at(i, 1, 'k')
      at(1, i, 'k')
    }
  }
  corner(1, 1)
  corner(-1, 1)
  corner(1, -1)
  corner(-1, -1)
  return rows(c)
}

function far(): string[] {
  const c = blank(T, T)
  for (let i = 0; i < T; i += 2) {
    put(c, i, 0, 'R')
    put(c, i + 1, T - 1, 'R')
    put(c, 0, i, 'R')
    put(c, T - 1, i + 1, 'R')
  }
  for (const [x, y] of [[6, 6], [7, 7], [8, 8], [9, 9], [9, 6], [8, 7], [7, 8], [6, 9]] as const) put(c, x, y, 'R')
  return rows(c)
}

const GOLD = art(T, T, [
  '',
  '.....kkkkkk',
  '...kkuuuuuukk',
  '..kuuyyyyuuuok',
  '..kuyyuuuuuuok',
  '.kuyuuuuuuuuuok',
  '.kuyuuuuuuuuuok',
  '.kuyuuukkuuuuok',
  '.kuyuuukkuuuook',
  '.kuuuuuuuuuoook',
  '..kuuuuuuuuook',
  '..kouuuuuuoook',
  '...kkooooookk',
  '.....kkkkkk',
  '',
  '',
])

const ENERGY = art(T, T, [
  '',
  '.......kkkk',
  '......kuuok',
  '.....kuuok',
  '....kuuok',
  '...kuuuukkkk',
  '...kuuuuuuok',
  '...kkkkuuok',
  '......kuok',
  '.....kuok',
  '.....kuk',
  '....kuk',
  '....kk',
  '',
  '',
  '',
])

const CLOCK = art(T, T, [
  '',
  '.....kkkkkk',
  '...kkppppppkk',
  '..kppppkppppik',
  '..kppppkppppik',
  '.kpppppkpppppik',
  '.kpppppkpppppik',
  '.kpppppkkkkppik',
  '.kppppppppppiik',
  '.kppppppppppiik',
  '..kpppppppiiik',
  '..kipppppiiiik',
  '...kkiiiiiikk',
  '.....kkkkkk',
  '',
  '',
])

const SLEEP = art(T, T, [
  '',
  '......kkkk',
  '....kkyyyk',
  '...kyyyk',
  '..kyyyk',
  '..kyyk',
  '.kyyyk',
  '.kyyyk',
  '.kyyyk.......k',
  '.kyyyyk.....kk',
  '..kyyyyk..kkyk',
  '..kyyyyykkyyyk',
  '...kkyyyyyyykk',
  '.....kkkkkkk',
  '',
  '',
])

export const UI: Readonly<Record<string, Drawing>> = {
  'shadow.small': [ellipse(T, 8)],
  'shadow.large': [ellipse(2 * T, 8)],
  'highlight.reach': [reach()],
  'highlight.far': [far()],
  'icon.gold': [GOLD],
  'icon.energy': [ENERGY],
  'icon.clock': [CLOCK],
  'icon.sleep': [SLEEP],
}
