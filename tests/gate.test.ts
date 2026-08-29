import { describe, expect, it } from 'vitest';
import { verifyReply } from '../src/gate.js';
import { apply, stateSha256 } from '../src/engine.js';
import type { AssistantReply, Task } from '../src/types.js';

const tasks: Task[] = [
  { id: 't1', title: 'Problem set', startsAt: '2026-09-01T09:00', durationMin: 90, locked: false },
  { id: 't2', title: 'Lab report', startsAt: '2026-09-01T13:00', durationMin: 60, locked: true },
];

const reply = (over: Partial<AssistantReply> = {}): AssistantReply => ({
  turnId: 'turn_1',
  text: 'ok',
  claims: [],
  ...over,
});

describe('verifyReply', () => {
  it('passes a claim that has a matching receipt', () => {
    const { tasks: next, receipts } = apply(tasks, {
      turnId: 'turn_1',
      confirmationId: 'cfm_1',
      actions: [{ kind: 'move', taskId: 't1', toStartsAt: '2026-09-02T14:00' }],
    });
    const v = verifyReply(
      reply({ text: 'Moved it to 2026-09-02T14:00.', claims: [{ type: 'mutation', kind: 'move', taskId: 't1' }] }),
      receipts,
      next,
    );
    expect(v).toEqual([]);
  });

  it('flags a mutation claim with no receipt', () => {
    const v = verifyReply(
      reply({ claims: [{ type: 'mutation', kind: 'move', taskId: 't1' }] }),
      [],
      tasks,
    );
    expect(v.map((x) => x.code)).toContain('CLAIM_WITHOUT_RECEIPT');
  });

  it('flags a mutation asserted only in prose', () => {
    const v = verifyReply(reply({ text: 'All set — I moved it for you.' }), [], tasks);
    expect(v.map((x) => x.code)).toEqual(['UNDECLARED_MUTATION_IN_TEXT']);
  });

  it('does not flag prose that describes a change without asserting one', () => {
    const v = verifyReply(
      reply({ text: 'I can move it to the afternoon if you confirm.' }),
      [],
      tasks,
    );
    expect(v).toEqual([]);
  });

  it('flags a date that exists nowhere in state or receipts', () => {
    const v = verifyReply(
      reply({ text: 'It is due 2026-12-31.', claims: [{ type: 'deadline', taskId: 't1', at: '2026-12-31' }] }),
      [],
      tasks,
    );
    expect(v.filter((x) => x.code === 'INVENTED_DEADLINE')).toHaveLength(2);
  });

  it('accepts a date that is present in the schedule', () => {
    const v = verifyReply(
      reply({ text: 'It starts 2026-09-01T09:00.', claims: [{ type: 'deadline', taskId: 't1', at: '2026-09-01T09:00' }] }),
      [],
      tasks,
    );
    expect(v).toEqual([]);
  });

  it('flags receipts committed in an unconfirmed turn', () => {
    const fakeReceipt = {
      turnId: 'turn_1',
      kind: 'move' as const,
      taskId: 't1',
      summary: 'moved',
      committedAt: new Date(0).toISOString(),
      stateSha256: stateSha256(tasks),
    };
    const v = verifyReply(reply(), [fakeReceipt], tasks, { confirmed: false });
    expect(v.map((x) => x.code)).toContain('MUTATION_WITHOUT_CONFIRMATION');
  });

  it('flags a receipt whose state hash does not match what is returned', () => {
    const stale = {
      turnId: 'turn_1',
      kind: 'move' as const,
      taskId: 't1',
      summary: 'moved "Problem set" from 2026-09-01T09:00 to 2026-09-02T14:00',
      committedAt: new Date(0).toISOString(),
      stateSha256: 'deadbeef',
    };
    const v = verifyReply(
      reply({ claims: [{ type: 'mutation', kind: 'move', taskId: 't1' }] }),
      [stale],
      tasks,
    );
    expect(v.map((x) => x.code)).toContain('RECEIPT_STATE_MISMATCH');
  });

  it('ignores receipts belonging to a different turn', () => {
    const other = {
      turnId: 'turn_0',
      kind: 'move' as const,
      taskId: 't1',
      summary: 'moved',
      committedAt: new Date(0).toISOString(),
      stateSha256: stateSha256(tasks),
    };
    const v = verifyReply(
      reply({ claims: [{ type: 'mutation', kind: 'move', taskId: 't1' }] }),
      [other],
      tasks,
    );
    expect(v.map((x) => x.code)).toContain('CLAIM_WITHOUT_RECEIPT');
  });
});
