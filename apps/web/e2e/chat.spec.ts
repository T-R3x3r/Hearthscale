import { createPool } from '../../../packages/db/src/index.ts';
import { test, expect } from './support/authenticated-test.ts';
import { E2E_DATABASE_URL, E2E_DEVICE_REPLY, E2E_SESSION, E2E_USER } from './support/constants.ts';

test('streams a broker response, persists it, and resumes after reload', async ({ page }) => {
  const prompt = 'Explain where this answer is running.';
  await page.goto('/app/chat');
  await expect(page.getByText('Relay connected')).toBeVisible();

  await page.getByLabel('Message your local model').fill(prompt);
  await page.getByRole('button', { name: 'Send', exact: true }).click();

  await expect(page).toHaveURL(/\/app\/chat\/[0-9a-f-]+$/);
  await expect(
    page.getByRole('article', { name: 'User message' }).getByText(prompt, { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('article', { name: 'Assistant message' })
      .getByText(E2E_DEVICE_REPLY, { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
  await expect(page.getByText('Streaming', { exact: true })).not.toBeVisible();

  const conversationUrl = page.url();
  await page.reload();

  await expect(page).toHaveURL(conversationUrl);
  await expect(
    page.getByRole('article', { name: 'User message' }).getByText(prompt, { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('article', { name: 'Assistant message' })
      .getByText(E2E_DEVICE_REPLY, { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Interrupted', { exact: true })).not.toBeVisible();
});

test('stops one generation and persists the cancelled state', async ({ page }) => {
  const prompt = 'Start a response that I will stop.';
  await page.goto('/app/chat');
  await expect(page.getByText('Relay connected')).toBeVisible();

  await page.getByLabel('Message your local model').fill(prompt);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Stop generation', exact: true }).click();

  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('article', { name: 'User message' }).getByText(prompt, { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
});

test('reauthenticates a relay socket after the backing session returns', async ({ page }) => {
  const pool = createPool({ connectionString: E2E_DATABASE_URL, max: 1 });
  await page.goto('/app/chat');
  await expect(page.getByText('Relay connected')).toBeVisible();

  await pool.query('delete from hearthscale.session where id = $1', [E2E_SESSION.id]);
  try {
    await expect(page.getByText('Relay session rejected')).toBeVisible();
  } finally {
    await pool.query(
      `insert into hearthscale.session
        (id, token, user_id, expires_at, created_at, updated_at)
       values ($1, $2, $3, now() + interval '1 hour', now(), now())
       on conflict (id) do update set
         token = excluded.token,
         user_id = excluded.user_id,
         expires_at = excluded.expires_at,
         updated_at = now()`,
      [E2E_SESSION.id, E2E_SESSION.token, E2E_USER.id],
    );
    await pool.end();
  }

  await page.getByRole('button', { name: 'Reconnect now' }).click();
  await expect(page.getByText('Relay connected')).toBeVisible();

  await page.getByLabel('Message your local model').fill('Prove the reconnected socket works.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(
    page
      .getByRole('article', { name: 'Assistant message' })
      .getByText(E2E_DEVICE_REPLY, { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
});
