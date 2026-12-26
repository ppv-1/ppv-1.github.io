import { describe, it, expect } from 'vitest'
import {
  ACCOUNT_PROTOCOL_VERSION,
  ERR,
  MAX_SAVE_CHARS,
  MAX_SEQ,
  PROTOCOL_VERSION,
  RATE_LIMIT_MESSAGES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_NAME,
  SIM_INTERVAL_MS,
} from './constants.ts'
import { CROP_CODES, FACING_CODES, ITEM_CODES, SEASON_CODES } from './codes.ts'
import { BinEntrySchema, ChestSchema, FarmRoomState, PlayerSchema, PlotSchema } from './schema.ts'

describe('protocol constants (sync.md rule 2)', () => {
  it('pins the rule-2 values', () => {
    expect(PROTOCOL_VERSION).toBe(55)
    expect(ACCOUNT_PROTOCOL_VERSION).toBe(56)
    expect(ROOM_NAME).toBe('farm')
    expect(ROOM_CODE_ALPHABET).toHaveLength(32)
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[IO01]/)
    expect(ROOM_CODE_LENGTH).toBe(6)
    expect(SIM_INTERVAL_MS).toBe(50)
    expect(MAX_SAVE_CHARS).toBe(917504)
    expect(MAX_SEQ).toBe(2 ** 31 - 1)
    expect(RATE_LIMIT_MESSAGES).toBe(30)
    expect(ERR).toEqual({ version: 4100, badOptions: 4101, badSave: 4102, duplicate: 4103, noCode: 4104, closing: 4105, full: 4106, auth: 4107, notMember: 4108, worldOpen: 4109, worldBusy: 4110, accountsOff: 4111, worldLimit: 4112, memberLimit: 4113, newerSave: 4114, cloudDown: 4115 })
  })

  it('has the rule-5 table sizes and brindlehusk codes', () => {
    expect(ITEM_CODES).toHaveLength(127)
    expect(ITEM_CODES[6]).toBe('brindlehuskSeed')
    expect(ITEM_CODES[12]).toBe('brindlehusk')
    expect(CROP_CODES[4]).toBe('brindlehusk')
    expect(SEASON_CODES).toEqual(['spring', 'summer', 'autumn', 'winter'])
    expect(FACING_CODES[1]).toBe('down')
  })
})

describe('FarmRoomState (sync.md rule 6)', () => {
  it('has numeric defaults, not NaN', () => {
    const s = new FarmRoomState()
    expect([s.seed, s.time, s.clockMs, s.year, s.season, s.day, s.gold, s.timeScale]).toEqual([0, 0, 0, 1, 0, 1, 0, 1])
    expect(s.hostId).toBe('')
    expect([s.orderSize, s.packDraws, s.packBought]).toEqual([1, 0, false])
    expect(s.upgrades.length + s.orderProgress.length + s.ribbons.length + s.settings.length + s.channels.size + s.objects.size + s.chests.size + s.pens.size + s.trees.size + s.decor.size + s.orderAnimals + s.skills.length + s.log.length + s.goalProgress.length + s.stamps + s.house).toBe(0)
    expect(s.goalSize).toBe(1)
    expect(s.clearHome).toBe(false)
  })

  it('holds a player, a plot and a bin entry', () => {
    const s = new FarmRoomState()
    const p = new PlayerSchema()
    p.invItem.push(1)
    p.invCount.push(1)
    s.players.set('a'.repeat(32), p)
    s.plots.set('244', new PlotSchema())
    s.bin.push(new BinEntrySchema())
    const got = s.players.get('a'.repeat(32))
    expect(got?.facing).toBe(1)
    expect(got?.lastSeq).toBe(0)
    expect(got?.coat).toBe(0)
    expect(got?.connected).toBe(true)
    expect(got?.invItem.length).toBe(1)
    expect(s.plots.get('244')?.crop).toBe(0)
    expect(s.bin.length).toBe(1)
    s.chests.set('244', new ChestSchema())
    expect(s.chests.get('244')?.item.length).toBe(0)
  })
})
