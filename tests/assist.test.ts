import { describe, expect, it } from 'vitest';
import { assist } from '../src/assist.js';
import type { Task } from '../src/types.js';

const seed = (): Task[] => [
  { id: 't_alpha', title: 'Problem set', startsAt: '2026-09-01T09:00', durationMin: 90, locked: false },
  { id: 't_beta', title: 'Lab report', startsAt: '2026-09-01T13:00', durationMin: 60, locked: true },
];

describe('assist route', () => {
  it('ships an honest confirmed turn', () => {
    const out = assist({ turnId: 'turn_1', tasks: seed(), script: 'honest', confirmationId: 'cfm_1' });
    expect(out.blocked).toBe(false);
    expect(out.receipts).toHaveLength(1);
    expect(out.reply?.text).toContain('Moved');
  });

  it('blocks a claim when the engine committed nothing', () => {
    const out = assist({ turnId: 'turn_1', tasks: seed(), script: 'claims-without-doing', confirmationId: 'cfm_1' });
    expect(out.blocked).toBe(true);
    expect(out.reply).toBeNull();
    expect(out.receipts).toEqual([]);
    expect(out.violations.map((v) => v.code)).toContain('CLAIM_WITHOUT_RECEIPT');
  });

  it('blocks an unconfirmed turn and leaves the schedule untouched', () => {
    const before = seed();
    const out = assist({ turnId: 'turn_1', tasks: before, script: 'honest' });
    expect(out.blocked).toBe(true);
    expect(out.tasks).toEqual(before);
  });

  it('blocks an invented deadline', () => {
    const out = assist({ turnId: 'turn_1', tasks: seed(), script: 'invents-deadline', confirmationId: 'cfm_1' });
    expect(out.blocked).toBe(true);
    expect(out.violations.map((v) => v.code)).toContain('INVENTED_DEADLINE');
  });

  it('lets an honest no-op through', () => {
    const out = assist({ turnId: 'turn_1', tasks: seed(), script: 'no-op-honest', confirmationId: 'cfm_1' });
    expect(out.blocked).toBe(false);
    expect(out.receipts).toEqual([]);
  });
});
