#!/usr/bin/env node
/* global console, process */
// Reads Claude Code transcripts (JSONL) and prints what they directly record: tokens, time, tools, skills, failures.
// Usage: node agent-metrics.mjs [dir=~/.claude/projects] [--json]   |   node agent-metrics.mjs --selftest
// Node built-ins only. Nothing here is an estimate: a field the transcript lacks is left out, not guessed.
// shortcut: no cost column, because prices change and are not in the transcript; multiply the token columns yourself.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** One transcript file (a session, or one subagent of a session) to one metrics record. */
export function summarise(lines) {
  const m = {
    models: {}, requests: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0, thinking: 0,
    peakContext: 0, tools: {}, skills: {}, agentsSpawned: 0, toolErrors: 0, compactions: 0, userTurns: 0,
    start: null, end: null,
  }
  const seen = new Set()
  for (const line of lines) {
    let o
    try { o = JSON.parse(line) } catch { continue }
    if (o.timestamp) {
      if (m.start === null || o.timestamp < m.start) m.start = o.timestamp
      if (m.end === null || o.timestamp > m.end) m.end = o.timestamp
    }
    if (o.type === 'system' && o.subtype === 'compact_boundary') m.compactions++
    const content = Array.isArray(o.message?.content) ? o.message.content : []
    if (o.type === 'user') {
      const results = content.filter((c) => c.type === 'tool_result')
      m.toolErrors += results.filter((c) => c.is_error).length
      if (results.length === 0 && !o.isMeta) m.userTurns++
    }
    if (o.type !== 'assistant') continue
    for (const c of content) {
      if (c.type !== 'tool_use') continue
      m.tools[c.name] = (m.tools[c.name] ?? 0) + 1
      if (c.name === 'Skill' && c.input?.skill) m.skills[c.input.skill] = (m.skills[c.input.skill] ?? 0) + 1
      if (c.name === 'Agent' || c.name === 'Task') m.agentsSpawned++
    }
    // One API response is written as several lines (one per content block) that repeat the same usage.
    const id = o.message?.id ?? o.requestId
    const u = o.message?.usage
    if (!u || seen.has(id)) continue
    seen.add(id)
    m.requests++
    m.models[o.message.model] = (m.models[o.message.model] ?? 0) + 1
    m.input += u.input_tokens ?? 0
    m.output += u.output_tokens ?? 0
    m.cacheWrite += u.cache_creation_input_tokens ?? 0
    m.cacheRead += u.cache_read_input_tokens ?? 0
    m.thinking += u.output_tokens_details?.thinking_tokens ?? 0
    const context = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
    if (context > m.peakContext) m.peakContext = context
    if (m.firstContext === undefined) m.firstContext = context
  }
  m.wallSeconds = m.start && m.end ? Math.round((Date.parse(m.end) - Date.parse(m.start)) / 1000) : 0
  return m
}

function walk(dir) {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(p))
    else if (e.name.endsWith('.jsonl')) out.push(p)
  }
  return out
}

function selftest() {
  const usage = { input_tokens: 2, output_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 50 }
  const a = (id, content) => JSON.stringify({ type: 'assistant', timestamp: '2026-01-01T00:00:10Z', message: { id, model: 'x', usage, content } })
  const m = summarise([
    JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:00Z', message: { content: 'hi' } }),
    a('m1', [{ type: 'text', text: 'a' }]),
    a('m1', [{ type: 'tool_use', name: 'Skill', input: { skill: 'pixijs' } }]),
    JSON.stringify({ type: 'user', timestamp: '2026-01-01T00:00:20Z', message: { content: [{ type: 'tool_result', is_error: true }] } }),
    'not json',
  ])
  assert.equal(m.requests, 1, 'repeated usage lines count once')
  assert.equal(m.cacheWrite, 100)
  assert.equal(m.peakContext, 152)
  assert.deepEqual(m.skills, { pixijs: 1 })
  assert.equal(m.toolErrors, 1)
  assert.equal(m.userTurns, 1)
  assert.equal(m.wallSeconds, 20)
  console.log('selftest ok')
}

const args = process.argv.slice(2)
if (args.includes('--selftest')) {
  selftest()
} else {
  const root = args.find((a) => !a.startsWith('--')) ?? path.join(os.homedir(), '.claude', 'projects')
  const rows = walk(root).map((file) => ({
    file: path.relative(root, file),
    // Subagent transcripts sit in <session>/subagents/agent-<id>.jsonl beside the session file.
    kind: file.includes(`${path.sep}subagents${path.sep}`) ? 'subagent' : 'session',
    ...summarise(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)),
  }))
  if (args.includes('--json')) {
    console.log(JSON.stringify(rows, null, 2))
  } else {
    console.table(rows.map((r) => ({
      file: r.file.slice(-44), kind: r.kind, model: Object.keys(r.models).join(','), req: r.requests,
      in: r.input, out: r.output, cacheW: r.cacheWrite, cacheR: r.cacheRead, peakCtx: r.peakContext,
      tools: Object.values(r.tools).reduce((a, b) => a + b, 0), errs: r.toolErrors, compact: r.compactions, sec: r.wallSeconds,
    })))
  }
}
