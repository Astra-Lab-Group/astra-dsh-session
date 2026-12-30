import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import SessionStore, { Session, SessionId, SessionSeq } from '@astra-lab-group/astra-dsh-session'

async function setup(): Promise<{ ctx: Context; sessions: SessionStore }> {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  return { ctx, sessions: ctx.sessions }
}

function appendClosedTurn(session: Session, turn: number): void {
  session.append('turn/start', { turn })
  session.append(
    'user/message',
    createUserMessage({
      content: [{ type: 'text', text: `hello ${turn}` }],
      source: { kind: 'user' },
    }),
    { surfaceOp: 'append' },
  )
  session.append('turn/end', { turn, reason: { kind: 'completed' } })
}

describe('rewind', () => {
  it('returns a new session that inherits the prefix, leaving the source untouched', async () => {
    const { sessions } = await setup()
    const source = sessions.create(SessionId('src'))
    appendClosedTurn(source, 1)
    appendClosedTurn(source, 2)

    const sourceLengthBefore = source.events.length
    const lastTurnEnd = source.events.length - 1

    const childId = sessions.rewind(SessionId('src'), SessionSeq(lastTurnEnd))

    expect(childId).not.toBe(source.id)
    expect(source.events.length).toBe(sourceLengthBefore)

    const child = sessions.get(childId)
    expect(child).toBeDefined()
    if (child === undefined) throw new Error('child missing')
    expect(child.header.parentSession).toBe(SessionId('src'))
    expect(child.events.length).toBeGreaterThan(sourceLengthBefore)
    expect(child.events.slice(0, sourceLengthBefore)).toEqual(source.events.slice(0, sourceLengthBefore))
  })

  it('rejects an unknown source session', async () => {
    const { sessions } = await setup()
    expect(() => sessions.rewind(SessionId('nope'), SessionSeq(0))).toThrow(/no live session/)
  })

  it('rejects an out-of-range sequence', async () => {
    const { sessions } = await setup()
    const source = sessions.create(SessionId('src2'))
    appendClosedTurn(source, 1)
    expect(() => sessions.rewind(SessionId('src2'), -1)).toThrow(/valid range/)
    expect(() => sessions.rewind(SessionId('src2'), SessionSeq(999))).toThrow(/valid range/)
  })
})
