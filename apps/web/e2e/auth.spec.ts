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
  await expect(page.getByRole('link', { name: 'Download' })).not.toBeVisible();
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

    // Platform detection decides which link is primary, but both are always
    // on the page, so targeting by label works wherever the suite runs.
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download Hearth for Mac' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('Hearth.dmg');
  },
);

unauthenticatedTest('serves the Windows installer from the pair page', async ({ context, page }) => {
  await addAuthenticatedSession(context, E2E_NO_DEVICE_SESSION.token);
  await page.goto('/pair');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download Hearth for Windows' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('Hearth-setup.exe');
});

unauthenticatedTest(
  'routes a signed-in account with only offline devices to the dashboard',
  async ({ context, page }) => {
    await addAuthenticatedSession(context, E2E_OFFLINE_SESSION.token);
    await page.goto('/');

    await expect(page).toHaveURL(/\/devices$/);
    await expect(page.getByText(E2E_OFFLINE_DEVICE.name, { exact: true })).toBeVisible();
    await expect(page.getByText('Never connected', { exact: true })).toBeVisible();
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

  await expect(page.getByText(E2E_USER.email)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Devices' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your devices' })).toBeVisible();
  await expect(page.getByText(E2E_DEVICE.name)).toBeVisible();
  await expect(page.getByText('Online now')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).not.toBeVisible();
});

test('renders the chat shell with the live device and model selected', async ({ page }) => {
  await page.goto('/chat');

  await expect(page.getByRole('heading', { name: 'What are you working on?' })).toBeVisible();
  await expect(page.getByText('Relay connected')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Device' })).toHaveValue(E2E_DEVICE.id);
  await expect(page.getByRole('combobox', { name: 'Model' })).toHaveValue(E2E_DEVICE.modelId);
  await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();
});

test('renames a device inline and keeps the name after reload', async ({ page }) => {
  await page.goto('/devices');

  await page.getByRole('button', { name: `Rename ${E2E_DEVICE.name}`, exact: true }).click();
  await page.getByLabel('Device name').fill(E2E_RENAMED_DEVICE_NAME);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(E2E_RENAMED_DEVICE_NAME, { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText(E2E_RENAMED_DEVICE_NAME, { exact: true })).toBeVisible();
});
