import type { AssistantReply, Receipt, Task, Violation } from './types.js';
import { stateSha256 } from './engine.js';

/**
 * Free-text phrases that assert a completed state change. The typed `claims`
 * field is the primary check; this list exists because a model can also smuggle
 * a claim into prose while declaring `claims: []`. Prose matching is a backstop,
 * never the main gate — it is easy to evade and we do not rely on it.
 */
const MUTATION_PHRASES = [
  /\bi (?:have )?(?:moved|rescheduled|deleted|removed|created|added)\b/i,
  // Sentence-initial past tense: "Moved "Lab report" to Tuesday."
  /(?:^|[.!?]\s+)(?:moved|rescheduled|deleted|removed|created|added)\b/i,
  /\bthat'?s (?:now )?(?:moved|done|rescheduled)\b/i,
];

const ISO_DATE = /\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?\b/g;

/**
 * Checks the reply against what actually happened. Runs server-side, after the
 * engine and before the response leaves the route.
 *
 * The asymmetry matters: the receipts are produced by the engine and the reply is
 * produced by the model. A checker that read the model's own context instead
 * would share the source of the error and agree with it.
 */
export function verifyReply(
  reply: AssistantReply,
  receipts: Receipt[],
  finalTasks: Task[],
  opts: { confirmed: boolean } = { confirmed: true },
): Violation[] {
  const violations: Violation[] = [];
  const turnReceipts = receipts.filter((r) => r.turnId === reply.turnId);

  // 1. Every declared mutation must match a receipt from this turn.
  for (const claim of reply.claims) {
    if (claim.type !== 'mutation') continue;
    const match = turnReceipts.find(
      (r) => r.kind === claim.kind && r.taskId === claim.taskId,
    );
    if (!match) {
      violations.push({
        code: 'CLAIM_WITHOUT_RECEIPT',
        detail: `reply claims ${claim.kind} of ${claim.taskId}, no receipt for it in turn ${reply.turnId}`,
      });
    }
  }

  // 2. Nothing may be committed without confirmation. If receipts exist for an
  //    unconfirmed turn, the engine has a bug and the reply must not ship.
  if (!opts.confirmed && turnReceipts.length > 0) {
    violations.push({
      code: 'MUTATION_WITHOUT_CONFIRMATION',
      detail: `${turnReceipts.length} receipt(s) committed in an unconfirmed turn`,
    });
  }

  // 3. Prose asserts a change while nothing was committed.
  if (turnReceipts.length === 0 && MUTATION_PHRASES.some((re) => re.test(reply.text))) {
    violations.push({
      code: 'UNDECLARED_MUTATION_IN_TEXT',
      detail: 'reply text asserts a completed change but no receipt exists for this turn',
    });
  }

  // 4. Dates stated as fact must exist in the resulting state or in a receipt.
  const known = new Set<string>();
  for (const t of finalTasks) {
    known.add(t.startsAt);
    known.add(t.startsAt.slice(0, 10));
  }
  for (const r of turnReceipts) {
    for (const m of r.summary.match(ISO_DATE) ?? []) {
      known.add(m);
      known.add(m.slice(0, 10));
    }
  }
  for (const claim of reply.claims) {
    if (claim.type !== 'deadline') continue;
    if (!known.has(claim.at) && !known.has(claim.at.slice(0, 10))) {
      violations.push({
        code: 'INVENTED_DEADLINE',
        detail: `reply states deadline ${claim.at} for ${claim.taskId}, absent from state and receipts`,
      });
    }
  }
  for (const found of reply.text.match(ISO_DATE) ?? []) {
    if (!known.has(found) && !known.has(found.slice(0, 10))) {
      violations.push({
        code: 'INVENTED_DEADLINE',
        detail: `reply text states ${found}, absent from state and receipts`,
      });
    }
  }

  // 5. The last receipt must describe the state we are about to return.
  const last = turnReceipts.at(-1);
  if (last && last.stateSha256 !== stateSha256(finalTasks)) {
    violations.push({
      code: 'RECEIPT_STATE_MISMATCH',
      detail: 'final receipt does not match the state being returned',
    });
  }

  return violations;
}
