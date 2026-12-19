// Public API of the shared farm protocol (specs/farm/sync.md), used by farm-server/ and src/farm/net/.
//
// Module map (file | task):
//   constants.ts | FP1  rule-2 constants (not the net ones), ERR
//   schema.ts    | FP1  the four synced schemas (rule 6)
//   session.ts   | FP1  FarmSession and its types (rule 12)
//   codes.ts     | FP1 tables, FP2 encode/decode (rule 5)
//   identity.ts  | FP2  player key, names, room codes (rules 3, 4)
//   messages.ts  | FP1 types, FP3 validators, toIntent, pruneSave (rules 8, 9, 10, 15.4)
//   world.ts     | accounts and saved worlds (specs/farm/accounts.md)
//   convert.ts   | FP1 types, FP4 converters (rule 7)
export * from './constants.ts'
export * from './codes.ts'
export * from './schema.ts'
export * from './identity.ts'
export * from './messages.ts'
export * from './convert.ts'
export * from './world.ts'
export type * from './session.ts'
