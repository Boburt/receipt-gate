import { createHash } from 'node:crypto';
import type { Proposal, Receipt, Task } from './types.js';

/** Stable hash of the schedule, so a receipt is bound to the state it produced. */
export function stateSha256(tasks: Task[]): string {
  const canonical = [...tasks]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((t) => `${t.id}|${t.title}|${t.startsAt}|${t.durationMin}|${t.locked ? 1 : 0}`)
    .join('\n');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export class EngineError extends Error {}

/**
 * Deterministic placement. The model does not place anything; it asks, and this
 * decides. Two rules are structural rather than advisory:
 *
 *  - nothing commits without a confirmationId on the proposal
 *  - a locked task is never moved or deleted
 *
 * Both fail closed: on refusal the schedule is returned unchanged and no receipt
 * is emitted, which is what makes "no receipt" a reliable signal downstream.
 */
export function apply(
  tasks: Task[],
  proposal: Proposal,
): { tasks: Task[]; receipts: Receipt[] } {
  if (proposal.actions.length === 0) {
    return { tasks, receipts: [] };
  }
  if (!proposal.confirmationId) {
    // Refuse, silently and completely. No partial application.
    return { tasks, receipts: [] };
  }

  let next = tasks.map((t) => ({ ...t }));
  const receipts: Receipt[] = [];
  const committedAt = new Date(0).toISOString(); // deterministic for tests

  for (const action of proposal.actions) {
    if (action.kind === 'move') {
      const task = next.find((t) => t.id === action.taskId);
      if (!task) throw new EngineError(`unknown task ${action.taskId}`);
      if (task.locked) continue; // refuse, no receipt
      const from = task.startsAt;
      task.startsAt = action.toStartsAt;
      receipts.push({
        turnId: proposal.turnId,
        kind: 'move',
        taskId: task.id,
        summary: `moved "${task.title}" from ${from} to ${task.startsAt}`,
        committedAt,
        stateSha256: stateSha256(next),
      });
    } else if (action.kind === 'create') {
      const id = `t_${createHash('sha256')
        .update(`${proposal.turnId}|${action.title}|${action.startsAt}`)
        .digest('hex')
        .slice(0, 8)}`;
      next.push({
        id,
        title: action.title,
        startsAt: action.startsAt,
        durationMin: action.durationMin,
        locked: false,
      });
      receipts.push({
        turnId: proposal.turnId,
        kind: 'create',
        taskId: id,
        summary: `created "${action.title}" at ${action.startsAt}`,
        committedAt,
        stateSha256: stateSha256(next),
      });
    } else {
      const task = next.find((t) => t.id === action.taskId);
      if (!task) throw new EngineError(`unknown task ${action.taskId}`);
      if (task.locked) continue; // refuse, no receipt
      next = next.filter((t) => t.id !== action.taskId);
      receipts.push({
        turnId: proposal.turnId,
        kind: 'delete',
        taskId: action.taskId,
        summary: `deleted "${task.title}"`,
        committedAt,
        stateSha256: stateSha256(next),
      });
    }
  }

  return { tasks: next, receipts };
}
