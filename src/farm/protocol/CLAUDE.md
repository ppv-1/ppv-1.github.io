# Tillwick protocol

Shared by the browser and `farm-server/`. Spec: `specs/farm/sync.md`. Start at `index.ts`, which maps the modules.

- `PROTOCOL_VERSION` and `ACCOUNT_PROTOCOL_VERSION` in `constants.ts` go up together on any wire change. The page and the Render server must then be released together, or co-op players are locked out.
- `messages.ts` validates everything a client sends. A new message needs a validator and a refusal test.
- `convert.ts` turns state into the synced schema and back. A new state field needs both directions.
- `schema.ts` uses the schema builder API. No decorators: Node runs these files by stripping types.

Test: `npx vitest run src/farm/protocol farm-server`.
