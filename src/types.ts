/**
 * The three artifacts this system is built around.
 *
 * A Proposal is what the model asks for. It is never trusted.
 * A Receipt is what the deterministic engine actually committed. It is the only
 * record of truth about state changes.
 * A Reply is what the user reads. It must be checked against the receipts before
 * it leaves the server.
 */

export type TaskId = string;

export interface Task {
  id: TaskId;
  title: string;
  /** ISO 8601, minute precision. */
  startsAt: string;
  durationMin: number;
  locked: boolean;
}

export type ProposedAction =
  | { kind: 'move'; taskId: TaskId; toStartsAt: string }
  | { kind: 'create'; title: string; startsAt: string; durationMin: number }
  | { kind: 'delete'; taskId: TaskId };

export interface Proposal {
  turnId: string;
  actions: ProposedAction[];
  /**
   * Set only when the user has explicitly confirmed this exact proposal.
   * The engine refuses to commit anything without it.
   */
  confirmationId?: string;
}

/**
 * Emitted by the engine, and only by the engine, for work that actually landed.
 * `sha256` binds the receipt to the resulting state, so a receipt cannot be
 * re-used to justify a claim about a different state.
 */
export interface Receipt {
  turnId: string;
  kind: ProposedAction['kind'];
  taskId: TaskId;
  /** Human-facing summary of what changed, derived from state, not from the model. */
  summary: string;
  committedAt: string;
  stateSha256: string;
}

/**
 * What the model returns. `claims` is a typed field rather than prose so the gate
 * has something to check that is not a regex over free text.
 */
export interface AssistantReply {
  turnId: string;
  text: string;
  claims: Claim[];
}

export type Claim =
  | { type: 'mutation'; kind: ProposedAction['kind']; taskId: TaskId }
  | { type: 'deadline'; taskId: TaskId; at: string }
  | { type: 'none' };

export type ViolationCode =
  | 'CLAIM_WITHOUT_RECEIPT'
  | 'MUTATION_WITHOUT_CONFIRMATION'
  | 'INVENTED_DEADLINE'
  | 'RECEIPT_STATE_MISMATCH'
  | 'UNDECLARED_MUTATION_IN_TEXT';

export interface Violation {
  code: ViolationCode;
  detail: string;
}

export interface AssistOutcome {
  reply: AssistantReply | null;
  receipts: Receipt[];
  violations: Violation[];
  /** True when the reply was withheld because the gate failed. */
  blocked: boolean;
}
