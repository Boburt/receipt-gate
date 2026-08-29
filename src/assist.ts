import { apply } from './engine.js';
import { verifyReply } from './gate.js';
import { runModel, type ModelScript } from './model.js';
import type { AssistOutcome, Task } from './types.js';

export interface AssistInput {
  turnId: string;
  tasks: Task[];
  script: ModelScript;
  /** Present only when the user confirmed this turn's proposal. */
  confirmationId?: string;
}

/**
 * The route. Order is the whole design:
 *
 *   model proposes -> engine commits (or refuses) -> gate checks the reply
 *   against the receipts -> only then does anything reach the user.
 *
 * On any violation the reply is withheld and a fixed, safe message is returned.
 * Failing closed is the point: a blocked turn is a visible bug, a shipped false
 * claim is an invisible one.
 */
export function assist(input: AssistInput): AssistOutcome & { tasks: Task[] } {
  const { proposal, reply } = runModel(
    input.script,
    input.turnId,
    input.tasks,
    input.confirmationId,
  );

  const { tasks, receipts } = apply(input.tasks, proposal);

  const violations = verifyReply(reply, receipts, tasks, {
    confirmed: Boolean(input.confirmationId),
  });

  if (violations.length > 0) {
    return { reply: null, receipts, violations, blocked: true, tasks };
  }
  return { reply, receipts, violations, blocked: false, tasks };
}

export const SAFE_FALLBACK =
  'I could not verify that change, so I have not applied it. Nothing was modified.';
