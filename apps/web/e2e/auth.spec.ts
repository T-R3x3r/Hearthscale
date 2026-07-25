import { expect, test as unauthenticatedTest } from '@playwright/test';
import { test } from './support/authenticated-test.ts';
import { E2E_DEVICE, E2E_RENAMED_DEVICE_NAME, E2E_USER } from './support/constants.ts';

unauthenticatedTest('keeps the product behind Google sign-in', async ({ page }) => {
  await page.goto('/app');

  await expect(page.getByRole('heading', { name: 'Sign in to your local AI' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.getByText(E2E_USER.email)).not.toBeVisible();
});

test('accepts a seeded, correctly signed Better Auth session', async ({ page }) => {
  await page.goto('/app/devices');

  await expect(page.getByText(E2E_USER.email)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Devices' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your devices' })).toBeVisible();
  await expect(page.getByText(E2E_DEVICE.name)).toBeVisible();
  await expect(page.getByText('Online now')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).not.toBeVisible();
});

test('renders the chat shell with the live device and model selected', async ({ page }) => {
  await page.goto('/app/chat');

  await expect(page.getByRole('heading', { name: 'What are you working on?' })).toBeVisible();
  await expect(page.getByText('Relay connected')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Device' })).toHaveValue(E2E_DEVICE.id);
  await expect(page.getByRole('combobox', { name: 'Model' })).toHaveValue(E2E_DEVICE.modelId);
  await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();
});

test('renames a device inline and keeps the name after reload', async ({ page }) => {
  await page.goto('/app/devices');

  await page.getByRole('button', { name: `Rename ${E2E_DEVICE.name}`, exact: true }).click();
  await page.getByLabel('Device name').fill(E2E_RENAMED_DEVICE_NAME);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(E2E_RENAMED_DEVICE_NAME, { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText(E2E_RENAMED_DEVICE_NAME, { exact: true })).toBeVisible();
});
