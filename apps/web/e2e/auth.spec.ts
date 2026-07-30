import { expect, test as unauthenticatedTest } from '@playwright/test';
import { addAuthenticatedSession, test } from './support/authenticated-test.ts';
import {
  E2E_DEVICE,
  E2E_NO_DEVICE_SESSION,
  E2E_OFFLINE_DEVICE,
  E2E_OFFLINE_SESSION,
  E2E_RENAMED_DEVICE_NAME,
  E2E_USER,
} from './support/constants.ts';

unauthenticatedTest('routes a signed-out app root to Google sign-in', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in to your local AI' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.getByText('Personal use is free')).toBeVisible();
  await expect(page.getByText(E2E_USER.email)).not.toBeVisible();

  const response = await page.request.get('/api/downloads/macos');
  expect(response.status()).toBe(401);
  const windowsResponse = await page.request.get('/api/downloads/windows');
  expect(windowsResponse.status()).toBe(401);
});

unauthenticatedTest(
  'routes a signed-in account with no devices to pairing',
  async ({ context, page }) => {
    await addAuthenticatedSession(context, E2E_NO_DEVICE_SESSION.token);
    await page.goto('/');

    await expect(page).toHaveURL(/\/pair$/);
    await expect(page.getByRole('heading', { name: 'Pair a device' })).toBeVisible();

    // On the Linux CI runners the platform cannot be told, so the pair page
    // shows both download buttons — which is what lets this test target each.
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download for macOS', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('Hearthscale.dmg');
  },
);

unauthenticatedTest(
  'serves the Windows installer from the pair page',
  async ({ context, page }) => {
    await addAuthenticatedSession(context, E2E_NO_DEVICE_SESSION.token);
    await page.goto('/pair');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download for Windows', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('Hearthscale-setup.exe');
  },
);

unauthenticatedTest(
  'routes a signed-in account with only offline devices to the dashboard',
  async ({ context, page }) => {
    await addAuthenticatedSession(context, E2E_OFFLINE_SESSION.token);
    await page.goto('/');

    await expect(page).toHaveURL(/\/devices$/);
    await expect(page.getByText(E2E_OFFLINE_DEVICE.name, { exact: true })).toBeVisible();
    // The presence line appends the hardware summary, so match its start.
    await expect(page.getByText(/^Never connected/)).toBeVisible();
  },
);

test('routes a signed-in account with an online model to chat', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole('heading', { name: 'What are you working on?' })).toBeVisible();
  await expect(page.getByText('Relay connected')).toBeVisible();
});

test('accepts a seeded, correctly signed Better Auth session', async ({ page }) => {
  await page.goto('/devices');

  // The signed-in email renders in the sidebar's account row.
  await expect(page.getByText(E2E_USER.email)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your devices' })).toBeVisible();
  await expect(page.getByText(E2E_DEVICE.name).first()).toBeVisible();
  await expect(page.getByText(/^Online now/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).not.toBeVisible();
});

test('renders the chat shell with the live device and model selected', async ({ page }) => {
  await page.goto('/chat');

  await expect(page.getByRole('heading', { name: 'What are you working on?' })).toBeVisible();
  await expect(page.getByText('Relay connected')).toBeVisible();
  // The device·model picker's label carries the resolved selection.
  await expect(page.getByRole('button', { name: 'Choose device and model' })).toContainText(
    E2E_DEVICE.name,
  );
  await expect(page.getByRole('button', { name: 'Choose device and model' })).toContainText(
    E2E_DEVICE.modelName,
  );
  await expect(page.getByRole('button', { name: 'Send message' })).toBeDisabled();
});

test('renames a device inline and keeps the name after reload', async ({ page }) => {
  await page.goto('/devices');

  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await page.getByLabel('Device name').fill(E2E_RENAMED_DEVICE_NAME);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(E2E_RENAMED_DEVICE_NAME, { exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText(E2E_RENAMED_DEVICE_NAME, { exact: true }).first()).toBeVisible();
});
