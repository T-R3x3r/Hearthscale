import type { Page } from '@playwright/test';
import { createPool } from '../../../packages/db/src/index.ts';
import { test, expect } from './support/authenticated-test.ts';
import { E2E_DATABASE_URL, E2E_DEVICE_REPLY, E2E_SESSION, E2E_USER } from './support/constants.ts';

test('streams a broker response, persists it, and resumes after reload', async ({ page }) => {
  const prompt = 'Explain where this answer is running.';
  await page.goto('/chat');
  await expect(page.getByText('Relay connected')).toBeVisible();

  await page.getByLabel('Message your local model').fill(prompt);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();

  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]+$/);
  await expect(
    page.getByRole('article', { name: 'User message' }).getByText(prompt, { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('article', { name: 'Assistant message' })
      .getByText(E2E_DEVICE_REPLY, { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeVisible();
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

test('keeps a long conversation inside the transcript viewport', async ({ page }) => {
  const prompt = 'Write a response long enough to exercise the chat layout.';
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/chat');
  await expect(page.getByText('Relay connected')).toBeVisible();

  const composer = page.getByLabel('Message your local model');
  await composer.fill(prompt);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();

  // Wait for the answer itself, not for the send button to reappear: the
  // composer keeps a send button in the empty state, so its presence says
  // nothing about whether the stream has finished. Overwriting the row
  // mid-stream would race the browser's own checkpoint writes.
  await expect(
    page
      .getByRole('article', { name: 'Assistant message' })
      .getByText(E2E_DEVICE_REPLY, { exact: true }),
  ).toBeVisible();

  // Measured once the thread exists: the empty state centres the composer,
  // and comparing the two layouts would prove nothing about scrolling.
  const initialComposerBox = await composer.boundingBox();
  expect(initialComposerBox).not.toBeNull();

  const conversationId = new URL(page.url()).pathname.split('/').at(-1);
  expect(conversationId).toBeTruthy();
  const longAnswer = Array.from(
    { length: 120 },
    (_, index) =>
      `Long response paragraph ${index + 1}. The transcript should scroll while the composer remains fixed in place.`,
  ).join('\n\n');
  const pool = createPool({ connectionString: E2E_DATABASE_URL, max: 1 });
  try {
    // The reply text above renders from live local state before the browser's
    // final PATCH settles the row. Overwrite only once the persisted status is
    // terminal, or that late write would clobber the seeded content.
    await expect
      .poll(async () => {
        const result = await pool.query(
          `select status from hearthscale.message
           where conversation_id = $1 and role = 'assistant'`,
          [conversationId],
        );
        return (result.rows[0] as { status: string } | undefined)?.status;
      })
      .toBe('complete');
    await pool.query(
      `update hearthscale.message
       set content = $1, updated_at = now()
       where conversation_id = $2 and role = 'assistant'`,
      [longAnswer, conversationId],
    );
  } finally {
    await pool.end();
  }

  await page.reload();
  await expect(page.getByText('Long response paragraph 120.', { exact: false })).toBeAttached();

  const transcript = page.getByRole('log', { name: 'Conversation transcript' });
  const layout = await transcript.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    scrollTop: element.scrollTop,
    documentHeight: document.scrollingElement?.scrollHeight ?? 0,
    viewportHeight: window.innerHeight,
  }));
  const finalComposerBox = await composer.boundingBox();

  expect(layout.clientHeight).toBeGreaterThan(0);
  expect(layout.scrollHeight).toBeGreaterThan(layout.clientHeight);
  expect(layout.scrollTop).toBeGreaterThan(0);
  expect(layout.documentHeight).toBeLessThanOrEqual(layout.viewportHeight);
  expect(finalComposerBox).not.toBeNull();
  expect(finalComposerBox!.y).toBeCloseTo(initialComposerBox!.y, 0);
  await expect(composer).toBeInViewport();

  await composer.fill('Continue from this long answer until I stop you.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  // What this proves is a layout claim: 120 paragraphs of transcript must not
  // push the composer's action out of the viewport. Which action is showing is
  // a race — the seeded reply is short and streams at 20 tps, so on a fast
  // runner it finishes between the click above and the assertion below — so
  // accept either. Actually clicking Stop is covered by the next test.
  const stopButton = page.getByRole('button', { name: 'Stop generation', exact: true });
  const sendButton = page.getByRole('button', { name: 'Send message', exact: true });
  await expect(stopButton.or(sendButton)).toBeInViewport();
  await expect(sendButton).toBeVisible();
});

/** Turn agent mode on through the composer's mode menu. */
async function enableAgentMode(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Agent mode' });
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await page.getByRole('button', { name: 'Auto' }).click();
}

test('an approved agent turn runs its tools, answers, and survives a reload', async ({ page }) => {
  await page.goto('/chat');
  await expect(page.getByText('Relay connected')).toBeVisible();
  await enableAgentMode(page);

  await page.getByLabel('Message your local model').fill('What is in my notes?');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();

  // The scripted turn: parts stream, then a permission card blocks on us.
  const activity = page.getByRole('log', { name: 'Agent activity' });
  await expect(activity.getByText('Updating the plan', { exact: true })).toBeVisible();
  await expect(activity.getByText('Reading notes.md', { exact: true })).toBeVisible();

  const card = page.getByRole('group', { name: 'The agent is asking' });
  await expect(card.getByText('Write groceries.txt', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Allow', exact: true }).click();

  await expect(card).not.toBeVisible();
  await expect(activity.getByText('Writing groceries.txt', { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('article', { name: 'Assistant message' })
      .getByText(E2E_DEVICE_REPLY, { exact: true }),
  ).toBeVisible();
  // Upserts leave one row per part, not one per state change.
  await expect(activity.getByText('Reading notes.md', { exact: true })).toHaveCount(1);

  // The parts persisted with the row: a reload shows the same activity.
  await page.reload();
  await expect(
    page
      .getByRole('article', { name: 'Assistant message' })
      .getByText(E2E_DEVICE_REPLY, { exact: true }),
  ).toBeVisible();
  await expect(activity.getByText('Reading notes.md', { exact: true })).toBeVisible();
  await expect(activity.getByText('Writing groceries.txt', { exact: true })).toBeVisible();
});

test('a denied ask fails the tool and the agent says so', async ({ page }) => {
  await page.goto('/chat');
  await expect(page.getByText('Relay connected')).toBeVisible();
  await enableAgentMode(page);

  await page.getByLabel('Message your local model').fill('Try to write something.');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();

  const card = page.getByRole('group', { name: 'The agent is asking' });
  await card.getByRole('button', { name: 'Deny', exact: true }).click();

  await expect(
    page.getByText('The write was declined, so nothing was changed.', { exact: false }),
  ).toBeVisible();
});

test('stops one generation and persists the cancelled state', async ({ page }) => {
  const prompt = 'Start a response that I will stop.';
  await page.goto('/chat');
  await expect(page.getByText('Relay connected')).toBeVisible();

  await page.getByLabel('Message your local model').fill(prompt);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await page.getByRole('button', { name: 'Stop generation', exact: true }).click();

  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('article', { name: 'User message' }).getByText(prompt, { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
});

test('reauthenticates a relay socket after the backing session returns', async ({ page }) => {
  const pool = createPool({ connectionString: E2E_DATABASE_URL, max: 1 });
  await page.goto('/chat');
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
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(
    page
      .getByRole('article', { name: 'Assistant message' })
      .getByText(E2E_DEVICE_REPLY, { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeVisible();
});
