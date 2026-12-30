/**
 * Model-facing rewind: fork an authorized session back to an inclusive event
 * sequence through the session service. The source session keeps every event
 * and the caller's conversation never moves; resuming the branch is a separate
 * act. Authorization reuses the session-query tool family's workspace rule.
 *
 * @module @astra-lab-group/astra-dsh-session/rewind
 */

import type { Context } from '@deepseek-ai/cordis'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { SessionSeq, type SessionId } from './index.ts'
import { defineTool, type GenericCallView, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { workspaceAccess } from '@deepseek-ai/dsh-tool-session-query/src/workspace-access.ts'

/** Cordis plugin name used by Loader diagnostics. */
export const name = 'tool-session-rewind'

/**
 * Capability services: the tool registry, the prompt section host, the session
 * store that owns the fork, and the query/agent services the shared workspace
 * rule reads through.
 */
export const inject = ['tools', 'systemPrompt', 'sessionQuery', 'agents', 'sessions']

/** Order 2350 keeps the rewind guidance beside the other session tool sections. */
export const REWIND_SECTION_ORDER = 2350

const PROMPT_TEXT =
  'session_rewind forks an authorized session back to an event and returns the branch id; it never moves '
  + 'this conversation, so the current run keeps writing to the source session. Resuming the branch is a '
  + 'separate act: open it, or remap a protocol key to it through the host control plane.'

const TEXT_OUTPUT = {
  schema: { type: 'string' as const },
  render: (_args: unknown, value: string) => [{ type: 'text' as const, text: value }],
}

interface SessionRewindArgs {
  session_id?: string
  seq: number
}

function assertSeq(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new HarnessError('seq must be a non-negative safe integer', 'SESSION_REWIND_INVALID_SEQ')
  }
}

async function executeSessionRewind(
  ctx: Context,
  args: SessionRewindArgs,
  exec: ToolRunContext,
): Promise<string> {
  assertSeq(args.seq)
  const seq = SessionSeq(args.seq)
  const caller = workspaceAccess.callerOf(exec, ctx)
  const sessionId = workspaceAccess.targetId(args, caller)
  await workspaceAccess.authorizeTarget(ctx, caller, sessionId, exec.signal)
  exec.signal.throwIfAborted()
  let branch: SessionId
  try {
    branch = ctx.sessions.rewind(sessionId, seq)
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error)
    ctx.logger.warn(`tool-session-rewind: session rewind failed: ${reason}`)
    throw new HarnessError(`session rewind was rejected: ${reason}`, 'SESSION_REWIND_REJECTED')
  }
  const isOwn = sessionId === caller.id
  return [
    `Rewound ${sessionId} to event ${args.seq}: new branch ${branch}.`,
    'The source session is untouched and keeps its history'
      + (isOwn ? ', and this conversation keeps running there' : '')
      + `; resume ${branch} to continue from the rewound point.`,
  ].join('\n')
}

function presentRewindCall(args: SessionRewindArgs): GenericCallView {
  return {
    card: 'generic',
    kind: 'read',
    title: `Rewind to event ${args.seq}`,
    rawInput: {
      ...args.session_id === undefined ? {} : { session_id: args.session_id },
      seq: args.seq,
    },
  }
}

/** Register the `session_rewind` tool and its model guidance. */
export function apply(ctx: Context): void {
  ctx.systemPrompt.section({
    name: 'tool:session-rewind',
    order: REWIND_SECTION_ORDER,
    text: PROMPT_TEXT,
  })

  ctx.tools.register(defineTool({
    name: 'session_rewind',
    description: 'Fork an authorized session back to an inclusive event sequence and return the new branch id; '
      + 'the source session keeps its history and this conversation is not moved.',
    parameters: {
      session_id: { type: 'string', description: 'Target session id. Omit for the current session.' },
      seq: { type: 'integer', required: true, description: 'Inclusive event sequence to rewind to.' },
    },
    output: TEXT_OUTPUT,
    execute: (args, exec) => executeSessionRewind(ctx, args, exec),
    presentCall: args => presentRewindCall(args),
  }))
}
