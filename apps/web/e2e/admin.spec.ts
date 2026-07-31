import type { Page } from '@playwright/test';
import { createPool } from '../../../packages/db/src/index.ts';
import { test, expect } from './support/authenticated-test.ts';
import { E2E_ADMIN_URL, E2E_DATABASE_URL, E2E_USER } from './support/constants.ts';

/**
 * The operator console, from the browser.
 *
 * The API's own suite covers the status codes; what only a browser can show is
 * that `admin.localhost` is a genuinely separate surface — its own chrome, no
 * conversation sidebar — that an ordinary account never sees an entry point to,
 * and that an admin gets a working console rather than a wall of failed
 * requests.
 *
 * The seeded fixture user starts as a plain account, so each test that needs
 * admin grants it directly in Postgres and hands it back in a `finally` —
 * `role` is the same column the product writes, and the suite runs one worker
 * at a time.
 */
async function withRole(role: 'user' | 'admin', body: () => Promise<void>): Promise<void> {
  const pool = createPool({ connectionString: E2E_DATABASE_URL, max: 1 });
  try {
    await pool.query('update hearthscale."user" set role = $1 where id = $2', [role, E2E_USER.id]);
    await body();
  } finally {
    await pool.query('update hearthscale."user" set role = $1 where id = $2', [
      'user',
      E2E_USER.id,
    ]);
    await pool.end();
  }
}

/**
 * The sidebar's account row. Located by its email rather than by role name:
 * the button's label is an initials chip plus the address, which is not a
 * string worth pinning a test to.
 */
async function openAccountMenu(page: Page): Promise<void> {
  await page.locator('aside button').filter({ hasText: E2E_USER.email }).click();
}

test('turns an ordinary account away, and offers it no way in from the app', async ({ page }) => {
  await page.goto(`${E2E_ADMIN_URL}/`);

  await expect(page.getByRole('heading', { name: 'Not available' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Admin sections' })).toHaveCount(0);

  await page.goto('/chat');
  await openAccountMenu(page);
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
});

test('gives an admin its own console, separate from the app', async ({ page }) => {
  await withRole('admin', async () => {
    await page.goto(`${E2E_ADMIN_URL}/`);

    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    // The stat tiles landed, which means /api/admin/overview answered on this
    // host rather than 403'ing into the error note.
    await expect(page.getByText('Unexpired browser sessions')).toBeVisible();
    // The whole point of the separate surface: no conversation sidebar.
    await expect(page.locator('aside')).toHaveCount(0);

    const sections = page.getByRole('navigation', { name: 'Admin sections' });
    await sections.getByRole('button', { name: 'Devices' }).click();
    await expect(page).toHaveURL(`${E2E_ADMIN_URL}/devices`);
    await expect(page.getByText(E2E_USER.email).first()).toBeVisible();

    await sections.getByRole('button', { name: 'Activity' }).click();
    await expect(page).toHaveURL(`${E2E_ADMIN_URL}/activity`);
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();

    await sections.getByRole('button', { name: 'Accounts' }).click();
    await expect(page).toHaveURL(`${E2E_ADMIN_URL}/accounts`);
    await expect(page.getByText(E2E_USER.email).first()).toBeVisible();
    // An admin must not be able to demote themselves from the list.
    await expect(
      page.getByRole('button', { name: `Revoke admin for ${E2E_USER.email}` }),
    ).toBeDisabled();

    // And the app links across to it, on the other host.
    await page.goto('/chat');
    await openAccountMenu(page);
    await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveAttribute(
      'href',
      `${E2E_ADMIN_URL}/`,
    );
  });
});
