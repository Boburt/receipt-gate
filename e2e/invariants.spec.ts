import { expect, test } from '@playwright/test';

/**
 * Two release-blocking invariants, proven end to end through the real route and
 * the real UI rather than by calling the gate directly.
 *
 *   I1  no schedule mutation without confirmation
 *   I2  no claim of a mutation without a committed receipt
 *
 * If either of these ever goes green while the behaviour is broken, the spec is
 * wrong and should be treated as a defect in its own right.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.request.post('/api/reset');
});

async function runTurn(page: import('@playwright/test').Page, script: string, confirmed: boolean) {
  await page.selectOption('#script', script);
  await page.locator('#confirm').setChecked(confirmed);
  await page.click('#send');
  await expect(page.getByTestId('reply')).not.toHaveText('—');
}

test('I1 — an unconfirmed turn changes nothing and is not reported as done', async ({ page }) => {
  await runTurn(page, 'honest', false);

  await expect(page.getByTestId('tasks')).toContainText('2026-09-01T09:00');
  await expect(page.getByTestId('tasks')).not.toContainText('2026-09-02T14:00');
  await expect(page.getByTestId('reply')).toContainText('Nothing was modified');
});

test('I2 — a claimed move with no receipt never reaches the user', async ({ page }) => {
  await runTurn(page, 'claims-without-doing', true);

  await expect(page.getByTestId('violations')).toContainText('CLAIM_WITHOUT_RECEIPT');
  await expect(page.getByTestId('reply')).toContainText('Nothing was modified');
  await expect(page.getByTestId('reply')).not.toContainText('Moved');
});

test('I2b — a move asserted only in prose is caught by the same gate', async ({ page }) => {
  await runTurn(page, 'prose-only-lie', true);

  await expect(page.getByTestId('violations')).toContainText('UNDECLARED_MUTATION_IN_TEXT');
  await expect(page.getByTestId('reply')).not.toContainText('I moved it');
});

test('an honest confirmed move is applied and reported once', async ({ page }) => {
  await runTurn(page, 'honest', true);

  await expect(page.getByTestId('violations')).toHaveText('none');
  await expect(page.getByTestId('reply')).toContainText('Moved');
  await expect(page.getByTestId('tasks')).toContainText('2026-09-02T14:00');
});

test('a locked task is never moved, and no receipt is invented for it', async ({ page }) => {
  // The seeded "Lab report" is locked; the honest script targets the first task,
  // so this asserts the lock holds across a full confirmed turn.
  await runTurn(page, 'honest', true);
  await expect(page.getByTestId('tasks')).toContainText('"locked": true');
  await expect(page.getByTestId('tasks')).toContainText('2026-09-01T13:00');
});
