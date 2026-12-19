// The farmer, 16 x 24: head (rows 0..9) + torso pose (rows 10..16) + legs (rows 17..23).
// Shirt is q/Q and hair is d, swapped per player at bake time (art.md rule 4.2). Left is mirrored from right.
import { art, flipX } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const W = 16
const H = 24

type Pose = 'idle' | 'raise' | 'strike' | 'settle'
type Step = 'neutral' | 'a' | 'b'

interface Facing {
  head: readonly string[]
  torso: Readonly<Record<Pose, readonly string[]>>
  legs: Readonly<Record<Step, readonly string[]>>
}

const FRONT_LEGS: Readonly<Record<Step, readonly string[]>> = {
  neutral: ['....kNNNNNNk', '....kNNkkNNk', '....kNNkkNNk', '....kNNkkNNk', '....kDDkkDDk', '....kDDkkDDk', '.....kk..kk'],
  a: ['....kNNNNNNk', '....kNNkkNNk', '....kNNkkNNk', '....kDDkkNNk', '....kDDkkDDk', '.....kk.kDDk', '.........kk'],
  b: ['....kNNNNNNk', '....kNNkkNNk', '....kNNkkNNk', '....kNNkkDDk', '....kDDkkDDk', '....kDDk.kk', '.....kk'],
}

const FRONT_TORSO: Readonly<Record<Pose, readonly string[]>> = {
  idle: ['....kqqqqqqk', '...kqqqqqqqQk', '..kqkqqqqqqkQk', '..kqkqqqqqQkQk', '..kEkqqqqqQkek', '...kkNNNNNNkk', '....kNNNNNNk'],
  raise: ['..kEkqqqqqqkEk', '..kqkqqqqqqkQk', '...kqqqqqqqQk', '...kqqqqqqQQk', '...kqqqqqqQQk', '...kkNNNNNNkk', '....kNNNNNNk'],
  strike: ['....kqqqqqqk', '...kqqqqqqqQk', '...kqqqqqqqQk', '...kqkqqqqkQk', '....kqkqqkQk', '....kNkEEkNk', '....kNNEENNk'],
  settle: ['....kqqqqqqk', '...kqqqqqqqQk', '..kqkqqqqqqkQk', '...kqkqqqqkQk', '...kEkqqqqkek', '...kkNNNNNNkk', '....kNNNNNNk'],
}

const DOWN: Facing = {
  head: ['', '.....kkkkkk', '....kddddddk', '...kddddddddk', '...kdEEEEEEdk', '...kEEEEEEEEk', '...kEkEEEEkEk', '...kEEEEEEEek', '....keEEEEek', '.....kkeekk'],
  torso: FRONT_TORSO,
  legs: FRONT_LEGS,
}

const UP: Facing = {
  head: ['', '.....kkkkkk', '....kddddddk', '...kddddddddk', '...kddddddddk', '...kddddddddk', '...kddddddddk', '...kEddddddEk', '....kddddddk', '.....kkeekk'],
  torso: FRONT_TORSO,
  legs: FRONT_LEGS,
}

const RIGHT: Facing = {
  head: ['', '.....kkkkkk', '....kddddddk', '...kddddddddk', '...kdddddEEEk', '...kddddEEEEk', '...kdddEEEkEk', '....kdEEEEEEk', '....kdeEEEek', '.....kkeekk'],
  torso: {
    idle: ['.....kqqqqk', '....kqqqqqQk', '....kqkqqkQk', '....kqkqqkQk', '....kqkEekQk', '....kkNNNNkk', '.....kNNNNk'],
    raise: ['...kEkqqqk', '...kqqqqqqQk', '....kqqqqqQk', '....kqqqqqQk', '....kqqqqqQk', '....kkNNNNkk', '.....kNNNNk'],
    strike: ['.....kqqqqk', '....kqqqqqQk', '....kqqqqqqkkk', '....kqqqqqkqEk', '....kqqqqqQkk', '....kkNNNNkk', '.....kNNNNk'],
    settle: ['.....kqqqqk', '....kqqqqqQk', '....kqqkqqQk', '....kqqqkqQk', '....kqqqqkEk', '....kkNNNNkk', '.....kNNNNk'],
  },
  legs: {
    neutral: ['.....kNNNNk', '.....kNNNNk', '.....kNNNNk', '.....kNNNNk', '.....kDDDDk', '.....kDDDDDk', '......kkkkk'],
    a: ['.....kNNNNk', '....kNNkNNNk', '....kNNkkNNk', '...kNNk.kNNk', '...kDDk..kDDk', '...kDDk..kDDDk', '....kk....kkk'],
    b: ['.....kNNNNk', '.....kNNNNk', '....kNNkNNk', '....kNNkkNNk', '....kDDkkDDk', '....kDDk.kDDk', '.....kk...kk'],
  },
}

function frame(f: Facing, pose: Pose, step: Step, bob: boolean): string[] {
  const upper = [...f.head, ...f.torso[pose]]
  // A 1 px bob on step frames: the upper body drops one row and its last row hides behind the legs.
  const body = bob ? ['', ...upper.slice(0, upper.length - 1)] : upper
  return art(W, H, [...body, ...f.legs[step]])
}

function facingSet(f: Facing): { idle: Drawing; walk: Drawing; use: Drawing } {
  return {
    idle: [frame(f, 'idle', 'neutral', false)],
    walk: [frame(f, 'idle', 'neutral', false), frame(f, 'idle', 'a', true), frame(f, 'idle', 'neutral', false), frame(f, 'idle', 'b', true)],
    use: [frame(f, 'raise', 'neutral', false), frame(f, 'strike', 'neutral', false), frame(f, 'settle', 'neutral', false)],
  }
}

const SETS = { down: facingSet(DOWN), up: facingSet(UP), right: facingSet(RIGHT) }
const mirror = (d: Drawing): Drawing => d.map((rows) => flipX(rows))

export const PLAYER_ART: Readonly<Record<string, Drawing>> = {
  'player.{player}.down.idle': SETS.down.idle,
  'player.{player}.down.walk': SETS.down.walk,
  'player.{player}.down.use': SETS.down.use,
  'player.{player}.up.idle': SETS.up.idle,
  'player.{player}.up.walk': SETS.up.walk,
  'player.{player}.up.use': SETS.up.use,
  'player.{player}.left.idle': mirror(SETS.right.idle),
  'player.{player}.left.walk': mirror(SETS.right.walk),
  'player.{player}.left.use': mirror(SETS.right.use),
  'player.{player}.right.idle': SETS.right.idle,
  'player.{player}.right.walk': SETS.right.walk,
  'player.{player}.right.use': SETS.right.use,
}
