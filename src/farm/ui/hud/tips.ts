// The first-steps card's logic (specs/farm/ui.md rule 17.4). Pure; the play screen owns the memory and saves it.
import type { GameEvent } from '../../engine/index.ts'
import type { TipsMemory } from '../storage.ts'
import { isWet, type WeatherView } from './weather-text.ts'

export type TipStep = 'till' | 'plant' | 'water' | 'sleep' | 'harvest' | 'ship'
export const TIP_STEPS: readonly TipStep[] = ['till', 'plant', 'water', 'sleep', 'harvest', 'ship']

/** Key labels of the `use` and `interact` bindings, from the shell (`keyLabel` of `DEFAULT_BINDINGS.<action>[0]`). */
export interface TipKeys {
  use: string
  interact: string
}

const STEP_OF_EVENT: Readonly<Partial<Record<GameEvent['type'], TipStep>>> = {
  tilled: 'till',
  planted: 'plant',
  watered: 'water',
  slept: 'sleep',
  harvested: 'harvest',
  shipped: 'ship',
}

/** Marks the local player's steps done. Returns the same object when nothing changed. */
export function tipsAfter(memory: TipsMemory, events: readonly GameEvent[], me: string): TipsMemory {
  const done = [...memory.done]
  for (const event of events) {
    const step = STEP_OF_EVENT[event.type]
    if (step !== undefined && 'playerId' in event && event.playerId === me && !done.includes(step)) done.push(step)
  }
  return done.length === memory.done.length ? memory : { ...memory, done }
}

/** The first step not done yet, or null when hidden or every step is done. */
export function currentTip(memory: TipsMemory): TipStep | null {
  return memory.hidden ? null : (TIP_STEPS.find((step) => !memory.done.includes(step)) ?? null)
}

// The verb before a key lives here only, so it changes in one edit.
const press = (key: string): string => `press ${key}`

/** `today` is the farm's weather: on a wet day there is nothing to water. */
export function tipText(step: TipStep, keys: TipKeys, today: WeatherView | null = null): string {
  switch (step) {
    case 'till':
      return `Select the Hoe, face bare ground and ${press(keys.use)} to till it.`
    case 'plant':
      return `Select a seed and ${press(keys.use)} on the tilled soil to plant it.`
    case 'water':
      if (today !== null && isWet(today.kind)) return `${today.word} today, so every plot is watered already. Crops grow only on watered days.`
      return `Select the Watering can and ${press(keys.use)} on the seeds. Crops grow only on watered days.`
    case 'sleep':
      return `Go to your front door and ${press(keys.interact)} to sleep and end the day.`
    case 'harvest':
      return `When a crop is ripe, face it and ${press(keys.interact)} to harvest it.`
    case 'ship':
      return `Take produce to the bin and ${press(keys.interact)} to ship it. The bin pays overnight.`
  }
}

/** While a tip shows it hides; otherwise it shows again, starting over when every step was done. */
export function toggleTips(memory: TipsMemory): TipsMemory {
  if (currentTip(memory) !== null) return { ...memory, hidden: true }
  const finished = TIP_STEPS.every((step) => memory.done.includes(step))
  return { done: finished ? [] : memory.done, hidden: false }
}

export function tipsToggleLabel(memory: TipsMemory): 'Hide tips' | 'Show tips' {
  return currentTip(memory) !== null ? 'Hide tips' : 'Show tips'
}
