/**
 * Caller identity and workspace-scoped target authorization for the rewind tool.
 *
 * The rule is the session-query tool family's: a target session is reachable
 * when it shares the caller's workspace directory, and the caller's own session
 * always is. That rule lives in `@deepseek-ai/dsh-tool-session-query` as a
 * TypeScript source module under `src/`, which a published package cannot
 * import — Node refuses to strip types inside `node_modules`. This file is the
 * same three operations written against the published surfaces only, so the
 * rewind tool loads from an npm install.
 *
 * @module @astra-lab-group/astra-dsh-session/workspace-access
 */

import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import type { SessionHeader, SessionId } from './types.ts'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
// Side-effect type import: declaration-merges `ctx.sessionQuery` onto Context.
import type {} from '@deepseek-ai/dsh-session-query'

/** The caller's identity as the workspace rule sees it. */
export interface Caller {
  readonly id: SessionId
  readonly header: SessionHeader
}

/** The target session is outside the caller's workspace. */
function unauthorizedTarget(): HarnessError {
  return new HarnessError(
    'session target is outside the caller workspace',
    'SESSION_QUERY_TOOL_UNAUTHORIZED',
  )
}

/** Resolve the calling session; a tool run without one cannot be authorized. */
function callerOf(exec: ToolRunContext, _ctx: Context): Caller {
  const agent = exec.agent
  if (agent === undefined) {
    throw new HarnessError(
      'session query tools require an agent-bound caller',
      'SESSION_QUERY_TOOL_MISSING_AGENT',
    )
  }
  return { id: agent.session.id, header: agent.session.header }
}

/** The requested target, or the caller's own session when none is named. */
function targetId(args: { readonly session_id?: string }, caller: Caller): SessionId {
  return args.session_id === undefined ? caller.id : brandString<SessionId>(args.session_id)
}

/**
 * Assert the caller may act on the target session.
 *
 * A session in the caller's workspace is reachable: the query asks the
 * session-query service for sessions matching both the id and the caller's
 * `cwd`, and requires exactly one match. The caller's own session needs no
 * lookup.
 */
async function authorizeTarget(
  ctx: Context,
  caller: Caller,
  target: SessionId,
  signal: AbortSignal,
): Promise<void> {
  if (target === caller.id) return
  const cwd = caller.header.cwd
  if (cwd === undefined) throw unauthorizedTarget()
  signal.throwIfAborted()
  let records: readonly { readonly header: SessionHeader }[]
  try {
    records = await ctx.sessionQuery.filterSessions([
      { kind: 'id', values: [target] },
      { kind: 'cwd', values: [cwd] },
    ], signal)
  } catch (error: unknown) {
    signal.throwIfAborted()
    ctx.logger.warn(`tool-session-rewind: target authorization failed: ${String(error)}`)
    throw unauthorizedTarget()
  }
  signal.throwIfAborted()
  if (records.length !== 1) throw unauthorizedTarget()
}

/** Workspace-scoped caller authorization for the rewind tool. */
export const workspaceAccess = {
  callerOf,
  targetId,
  authorizeTarget,
}
