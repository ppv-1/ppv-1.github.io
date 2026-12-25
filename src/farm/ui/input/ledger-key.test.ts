// The key of the farm ledger once it is released (specs/farm/ledger.md rule 8.1a).
import { expect, it, vi } from 'vitest'
import { makeState } from '../../engine/test-helpers.ts'
import { controlRows } from '../panels/control-rows.ts'
import { actionOf, DEFAULT_BINDINGS, FARM_ACTIONS } from './bindings.ts'
import { resolveCommand } from './dispatch.ts'
import { createInputRouter } from './router.ts'

vi.mock('../../engine/constants.ts', async (original) => ({ ...(await original<object>()), LOG_ON: true }))

it('L opens the book, is listed in Controls and clashes with nothing', () => {
  const codes = FARM_ACTIONS.flatMap((action) => DEFAULT_BINDINGS[action])
  expect(new Set(codes).size).toBe(codes.length)
  expect(actionOf('KeyL')).toBe('ledger')
  const pressed = createInputRouter({ enabled: true }).key({ type: 'down', code: 'KeyL', repeat: false, ctrlKey: false, metaKey: false, altKey: false, inTextField: false })
  expect(pressed).toEqual({ commands: [{ kind: 'ledger' }], preventDefault: true, movementDown: false })
  expect(resolveCommand(makeState(), 'me', { kind: 'ledger' }, null)).toEqual({ kind: 'ui', command: 'ledger' })
  expect(controlRows()).toContainEqual({ label: 'Open the farm ledger', keys: [['L']], mouse: '' })
})
