import { describe, expect, it } from 'vitest'
import { farmAudio } from './index.ts'
import { ASKED_KEPT, createFarmAudio, MAX_VOICES } from './player.ts'
import { createAudioSettings } from './settings.ts'
import type { EffectId } from './sounds.ts'

/** Counts started and stopped sources; every other node and parameter call is accepted and ignored. */
class FakeContext {
  state = 'suspended'
  currentTime = 0
  sampleRate = 100
  destination = {}
  started = 0
  /** Sources with no stop time yet: only the rain loop. */ endless = 0
  readonly master: { gain: { value: number } }[] = []
  resume(): Promise<void> {
    this.state = 'running'
    return Promise.resolve()
  }
  private node = () => {
    const param = () => {
      const p = {
        value: 0,
        setValueAtTime: () => p, linearRampToValueAtTime: () => p, exponentialRampToValueAtTime: () => p, cancelScheduledValues: () => p,
        setTargetAtTime: (v: number) => { p.value = v; return p },
      }
      return p
    }
    return {
      gain: param(), frequency: param(), type: '', buffer: null, loop: false,
      connect: (next: unknown) => next,
      start: () => { this.started += 1; this.endless += 1 },
      stop: () => { this.endless -= 1 },
    }
  }
  createGain = () => {
    const node = this.node()
    this.master.push(node)
    return node
  }
  createOscillator = this.node
  createBufferSource = this.node
  createBiquadFilter = this.node
  createDynamicsCompressor = this.node
  createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) })
}

function setup(make?: () => AudioContext) {
  const made: FakeContext[] = []
  const settings = createAudioSettings(null)
  const audio = createFarmAudio(settings, make ?? (() => {
    const ctx = new FakeContext()
    made.push(ctx)
    return ctx as unknown as AudioContext
  }))
  const win = new EventTarget()
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState })
  audio.listen(win, doc)
  const show = (state: DocumentVisibilityState): void => {
    doc.visibilityState = state
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  return { audio, settings, made, show, press: (type = 'keydown') => win.dispatchEvent(new Event(type)) }
}

describe('without Web Audio (CL-AC-36)', () => {
  it('returns from every call and still lists the ids', () => {
    const settings = createAudioSettings(null)
    const audio = createFarmAudio(settings, null)
    const win = new EventTarget()
    audio.listen(win, Object.assign(new EventTarget(), { visibilityState: 'visible' as const }))
    win.dispatchEvent(new Event('keydown'))
    audio.play(['soil'])
    audio.setRain(true)
    settings.set({ volume: 1, muted: false })
    audio.setRain(false)
    expect(audio.asked()).toEqual(['soil', 'rain'])
  })

  it('tries a constructor that throws once, then stays silent', () => {
    let tries = 0
    const { audio, press } = setup(() => { tries += 1; throw new Error('no device') })
    press()
    press()
    audio.play(['soil'])
    audio.setRain(true)
    expect(tries).toBe(1)
  })

  it('makes the page player in Node without a context', () => {
    farmAudio.play(['coin'])
    expect(farmAudio.asked()).toEqual(['coin'])
  })
})

describe('start', () => {
  it('makes one context on the first key or pointer press, never before', () => {
    for (const type of ['keydown', 'pointerdown']) {
      const { audio, made, press } = setup()
      audio.play(['soil'])
      audio.setRain(true)
      expect(made).toHaveLength(0)
      press(type)
      press(type)
      expect(made).toHaveLength(1)
      audio.play(['soil'])
      expect(made[0]?.started).toBe(1)
    }
  })

  it('makes none while muted or at volume 0, and one when sound comes back', () => {
    for (const quiet of [{ volume: 5, muted: true }, { volume: 0, muted: false }]) {
      const { settings, made, press } = setup()
      settings.set(quiet)
      settings.set({ volume: 5, muted: false })
      settings.set(quiet)
      expect(made).toHaveLength(0)
      press()
      expect(made).toHaveLength(0)
      settings.set({ volume: 5, muted: false })
      expect(made).toHaveLength(1)
    }
  })

  it('plays nothing into a suspended context and resumes it on the next press', () => {
    const { audio, made, press } = setup()
    press()
    const ctx = made[0]
    if (ctx === undefined) throw new Error('no context')
    ctx.state = 'suspended'
    audio.play(['soil'])
    expect(ctx.started).toBe(0)
    press()
    audio.play(['soil'])
    expect(ctx.started).toBe(1)
  })
})

describe('voices, volume and the list', () => {
  const ALL: EffectId[] = ['soil', 'pour', 'seed', 'pick', 'cut', 'knock', 'thud', 'refuse', 'break']

  it('runs at most MAX_VOICES sounds, the rain included, and drops the rest', () => {
    const { audio, made, press } = setup()
    press()
    audio.play(ALL)
    expect(made[0]?.started).toBe(MAX_VOICES)
    audio.setRain(true)
    expect(made[0]?.started).toBe(MAX_VOICES)
    if (made[0]) made[0].currentTime = 1
    audio.setRain(true)
    audio.play(ALL)
    expect(made[0]?.started).toBe(MAX_VOICES * 2)
  })

  it('applies volume and mute at once and plays nothing while muted', () => {
    const { audio, settings, made, press } = setup()
    press()
    const master = made[0]?.master[0]
    expect(master?.gain.value).toBe(0.25)
    settings.set({ volume: 10, muted: false })
    expect(master?.gain.value).toBe(1)
    settings.set({ volume: 10, muted: true })
    expect(master?.gain.value).toBe(0)
    audio.play(['soil'])
    expect(made[0]?.started).toBe(0)
    expect(audio.asked()).toEqual(['soil'])
  })

  it('keeps the last 50 ids', () => {
    const { audio } = setup()
    audio.play(['coin'])
    for (let i = 0; i < ASKED_KEPT; i += 1) audio.play(['soil'])
    expect(audio.asked()).toEqual(Array(ASKED_KEPT).fill('soil'))
  })
})

describe('rain', () => {
  it('runs one loop while asked, and stops for a pause, a hidden tab and mute', () => {
    const { audio, settings, made, press, show } = setup()
    audio.setRain(true)
    press()
    audio.setRain(true)
    audio.setRain(true)
    const loops = (): number | undefined => made[0]?.endless
    expect(loops()).toBe(1)
    audio.setRain(false)
    expect(loops()).toBe(0)
    audio.setRain(true)
    expect(loops()).toBe(1)
    show('hidden')
    expect(loops()).toBe(0)
    show('visible')
    expect(loops()).toBe(1)
    settings.set({ volume: 5, muted: true })
    expect(loops()).toBe(0)
    settings.set({ volume: 5, muted: false })
    expect(loops()).toBe(1)
    expect(audio.asked()).toEqual(['rain', 'rain'])
  })
})
