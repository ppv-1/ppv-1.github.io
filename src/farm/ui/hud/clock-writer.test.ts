import { describe, expect, it } from 'vitest'
import { createClockWriter } from './clock-writer.ts'

function node(): HTMLElement {
  let text = ''
  let writes = 0
  const fake = {
    get textContent() {
      return text
    },
    set textContent(value: string) {
      writes += 1
      text = value
    },
    get writes() {
      return writes
    },
  }
  return fake as unknown as HTMLElement
}

describe('createClockWriter', () => {
  it('applies the last texts on attach and writes only changes', () => {
    const writer = createClockWriter()
    writer.write('06:00', 'Spring 1, year 1', 'Spr 1, Y1')
    const clock = node()
    const date = node()
    writer.attach({ clock, date, shortDate: null })
    expect(clock.textContent).toBe('06:00')
    expect(date.textContent).toBe('Spring 1, year 1')
    writer.write('06:00', 'Spring 1, year 1', 'Spr 1, Y1')
    writer.write('06:10', 'Spring 1, year 1', 'Spr 1, Y1')
    expect(clock.textContent).toBe('06:10')
    expect((date as unknown as { writes: number }).writes).toBe(1)
    writer.attach(null)
    writer.write('06:20', 'Spring 1, year 1', 'Spr 1, Y1')
    expect(clock.textContent).toBe('06:10')
  })
})
