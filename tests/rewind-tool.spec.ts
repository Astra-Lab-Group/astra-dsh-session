import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-executor-native'
import { afterEach, describe, expect, it } from 'vitest'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import AgentRegistry, { type Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import SessionStore, {
  SESSION_FORMAT_VERSION,
  SessionId,
  type Session,
  type SessionHeader,
  type SessionId as SessionIdValue,
} from '@astra-lab-group/astra-dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SessionQueryEngine, {
  type SessionEventSearchPage,
  type SessionEventSearchRequest,
  type SessionSearchExecContext,
  type SessionSearchHit,
  type SessionSearchPage,
  type SessionSearchRequest,
} from '@deepseek-ai/dsh-session-query'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { type ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import * as ToolSessionRewind from '@astra-lab-group/astra-dsh-session/rewind'

const activeContexts: Context[] = []

afterEach(async () => {
  for (const ctx of activeContexts.splice(0)) await ctx.fiber.dispose()
})

function header(id: string, cwd: string | undefined, createdAt = 1): SessionHeader {
  return {
    version: SESSION_FORMAT_VERSION,
    id: SessionId(id),
    createdAt,
    isSeeded: false,
    ...cwd === undefined ? {} : { cwd },
  }
}

function createSession(ctx: Context, id: string, cwd: string | undefined, createdAt = 1): Session {
  return ctx.sessions.create(SessionId(id), {
    meta: {
      createdAt,
      ...cwd === undefined ? {} : { cwd },
    },
  })
}

function openStep(session: Session, text = 'prior needle'): void {
  session.append('turn/start', { turn: 1 })
  session.append(
    'user/message',
    createUserMessage({
      content: [{ type: 'text', text }],
      source: { kind: 'user' },
    }),
    { surfaceOp: 'append' },
  )
  session.append('step/start', { turn: 1, step: 1 })
}

function fakeAgent(session: Session): Agent {
  return { id: session.id, session } as unknown as Agent
}

/** Search returns nothing here; the corpus the workspace rule filters reads the store directly. */
class FakeQuery extends SessionQueryEngine {
  override searchSessions(
    request: SessionSearchRequest,
    exec?: SessionSearchExecContext,
  ): Promise<SessionSearchPage<SessionSearchHit>> {
    void request
    void exec
    return Promise.resolve({ items: [] })
  }

  override searchEvents(
    request: SessionEventSearchRequest,
    exec?: SessionSearchExecContext,
  ): Promise<SessionEventSearchPage> {
    void request
    void exec
    return Promise.resolve({ session: header('unused', '/work'), items: [] })
  }
}

interface Mounted {
  readonly ctx: Context
  readonly fiber: Fiber
  readonly caller: Session
  call(name: string, args: unknown): Promise<ToolExecutionResult>
}

async function mount(callerCwd: string | null = '/work'): Promise<Mounted> {
  const ctx = new Context()
  activeContexts.push(ctx)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolExecutor)
  await ctx.plugin(FakeQuery)
  const fiber = await ctx.plugin(ToolSessionRewind)
  const caller = createSession(ctx, 'caller', callerCwd ?? undefined, 10)
  openStep(caller)
  let calls = 0
  return {
    ctx,
    fiber,
    caller,
    call: (toolName, args) => executeToolFixture(ctx, {
      name: toolName,
      arguments: args,
      callId: ToolCallId(`call-${++calls}`),
      signal: new AbortController().signal,
      agent: fakeAgent(caller),
    }),
  }
}

function text(result: ToolExecutionResult): string {
  return result.content.map(block => block.type === 'text' ? block.text : '').join('\n')
}

function errorCode(result: ToolExecutionResult): string | undefined {
  return result.isError ? result.error.info?.code : undefined
}

function branchIdOf(output: string): SessionIdValue {
  const marker = 'new branch '
  const start = output.indexOf(marker)
  if (start < 0) throw new Error(`no branch id in output: ${output}`)
  const rest = output.slice(start + marker.length)
  const end = rest.indexOf('.')
  if (end < 0) throw new Error(`no branch terminator in output: ${output}`)
  return SessionId(rest.slice(0, end))
}

describe('session_rewind', () => {
  it('registers exactly the rewind tool with its presenter', async () => {
    const mounted = await mount()
    expect(mounted.ctx.tools.schemas().map(schema => schema.name)).toEqual(['session_rewind'])
    expect(mounted.ctx.tools.get('session_rewind')?.isConcurrencySafe?.({ seq: 0 })).toBeUndefined()
    expect(mounted.ctx.tools.get('session_rewind')?.presentCall?.({ session_id: 'other', seq: 3 })).toEqual({
      card: 'generic',
      kind: 'read',
      title: 'Rewind to event 3',
      rawInput: { session_id: 'other', seq: 3 },
    })
  })

  it('forks the caller session to an inclusive seq and leaves the source intact', async () => {
    const mounted = await mount()
    const sourceLengthBefore = mounted.caller.events.length
    const result = await mounted.call('session_rewind', { seq: 0 })
    expect(result.isError).toBeFalsy()
    const output = text(result)
    expect(output).toContain('this conversation keeps running there')
    expect(mounted.caller.events.length).toBe(sourceLengthBefore)
    const branch = mounted.ctx.sessions.get(branchIdOf(output))
    expect(branch).toBeDefined()
    if (branch === undefined) throw new Error('branch missing')
    expect(branch.header.parentSession).toBe(mounted.caller.id)
    expect(branch.events.length).toBeGreaterThan(0)
  })

  it('forks another session in the same workspace without claiming this conversation', async () => {
    const mounted = await mount()
    const other = createSession(mounted.ctx, 'other', '/work', 11)
    openStep(other)
    openStep(other, 'second needle')
    const result = await mounted.call('session_rewind', { session_id: 'other', seq: 0 })
    expect(result.isError).toBeFalsy()
    const output = text(result)
    expect(output).not.toContain('this conversation keeps running there')
    const branch = mounted.ctx.sessions.get(branchIdOf(output))
    expect(branch).toBeDefined()
    if (branch === undefined) throw new Error('branch missing')
    expect(branch.header.parentSession).toBe(SessionId('other'))
  })

  it('rejects a target outside the caller workspace', async () => {
    const mounted = await mount()
    const outside = createSession(mounted.ctx, 'outside', '/elsewhere', 12)
    openStep(outside)
    const result = await mounted.call('session_rewind', { session_id: 'outside', seq: 0 })
    expect(result.isError).toBe(true)
    expect(errorCode(result)).toBe('SESSION_QUERY_TOOL_UNAUTHORIZED')
  })

  it('rejects an out-of-range sequence with a named error', async () => {
    const mounted = await mount()
    const result = await mounted.call('session_rewind', { seq: 999 })
    expect(result.isError).toBe(true)
    expect(errorCode(result)).toBe('SESSION_REWIND_REJECTED')
  })

  it('rejects a negative sequence before touching the store', async () => {
    const mounted = await mount()
    const result = await mounted.call('session_rewind', { seq: -1 })
    expect(result.isError).toBe(true)
    expect(errorCode(result)).toBe('SESSION_REWIND_INVALID_SEQ')
  })
})
