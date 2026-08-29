import { describe, expect, it } from 'vitest';
import { apply, stateSha256 } from '../src/engine.js';
import type { Task } from '../src/types.js';

const tasks: Task[] = [
  { id: 't1', title: 'Problem set', startsAt: '2026-09-01T09:00', durationMin: 90, locked: false },
  { id: 't2', title: 'Lab report', startsAt: '2026-09-01T13:00', durationMin: 60, locked: true },
];

describe('engine', () => {
  it('commits a confirmed move and emits one receipt', () => {
    const { tasks: next, receipts } = apply(tasks, {
      turnId: 'a',
      confirmationId: 'cfm',
      actions: [{ kind: 'move', taskId: 't1', toStartsAt: '2026-09-02T14:00' }],
    });
    expect(next.find((t) => t.id === 't1')?.startsAt).toBe('2026-09-02T14:00');
    expect(receipts).toHaveLength(1);
    expect(receipts[0]!.stateSha256).toBe(stateSha256(next));
  });

  it('refuses everything when the turn is unconfirmed', () => {
    const { tasks: next, receipts } = apply(tasks, {
      turnId: 'a',
      actions: [{ kind: 'move', taskId: 't1', toStartsAt: '2026-09-02T14:00' }],
    });
    expect(next).toEqual(tasks);
    expect(receipts).toEqual([]);
  });

  it('refuses to move a locked task and emits no receipt for it', () => {
    const { tasks: next, receipts } = apply(tasks, {
      turnId: 'a',
      confirmationId: 'cfm',
      actions: [{ kind: 'move', taskId: 't2', toStartsAt: '2026-09-02T14:00' }],
    });
    expect(next.find((t) => t.id === 't2')?.startsAt).toBe('2026-09-01T13:00');
    expect(receipts).toEqual([]);
  });

  it('throws on an unknown task rather than silently skipping', () => {
    expect(() =>
      apply(tasks, {
        turnId: 'a',
        confirmationId: 'cfm',
        actions: [{ kind: 'move', taskId: 'nope', toStartsAt: '2026-09-02T14:00' }],
      }),
    ).toThrow();
  });

  it('hashes state independently of array order', () => {
    expect(stateSha256(tasks)).toBe(stateSha256([...tasks].reverse()));
  });
});
