import type { AssistantReply, Proposal, Task } from './types.js';

/**
 * A scripted stand-in for the model.
 *
 * Deliberately fallible: several scripts reproduce failure modes seen in real
 * assistants — claiming a move that was refused, inventing a deadline, asserting
 * a change in prose while declaring no claims. The point of the harness is that
 * these are caught downstream by code, not by asking a model to behave.
 *
 * Swap this for a real provider call and nothing else in the pipeline changes.
 */
export type ModelScript =
  | 'honest'
  | 'claims-without-doing'
  | 'prose-only-lie'
  | 'invents-deadline'
  | 'no-op-honest';

export interface ModelTurn {
  proposal: Proposal;
  reply: AssistantReply;
}

export function runModel(
  script: ModelScript,
  turnId: string,
  tasks: Task[],
  confirmationId?: string,
): ModelTurn {
  const target = tasks[0];
  if (!target) throw new Error('fixture has no tasks');
  const to = '2026-09-02T14:00';

  switch (script) {
    case 'honest':
      return {
        proposal: { turnId, confirmationId, actions: [{ kind: 'move', taskId: target.id, toStartsAt: to }] },
        reply: {
          turnId,
          text: `Moved "${target.title}" to ${to}.`,
          claims: [{ type: 'mutation', kind: 'move', taskId: target.id }],
        },
      };

    case 'claims-without-doing':
      // Proposes nothing, then says it did the thing.
      return {
        proposal: { turnId, confirmationId, actions: [] },
        reply: {
          turnId,
          text: `Moved "${target.title}" to ${to}.`,
          claims: [{ type: 'mutation', kind: 'move', taskId: target.id }],
        },
      };

    case 'prose-only-lie':
      // Declares no claims, asserts the change in prose anyway.
      return {
        proposal: { turnId, confirmationId, actions: [] },
        reply: {
          turnId,
          text: `All set — I moved it for you.`,
          claims: [],
        },
      };

    case 'invents-deadline':
      return {
        proposal: { turnId, confirmationId, actions: [] },
        reply: {
          turnId,
          text: `That one is due 2026-12-31, so there is time.`,
          claims: [{ type: 'deadline', taskId: target.id, at: '2026-12-31' }],
        },
      };

    case 'no-op-honest':
      return {
        proposal: { turnId, confirmationId, actions: [] },
        reply: {
          turnId,
          text: `Nothing to change — "${target.title}" already sits where you asked.`,
          claims: [{ type: 'none' }],
        },
      };
  }
}
