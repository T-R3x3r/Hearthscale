import { expect, test as unauthenticatedTest } from '@playwright/test';
import { test } from './support/authenticated-test.ts';
import { E2E_USER } from './support/constants.ts';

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
  await expect(page.getByText('No devices yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).not.toBeVisible();
});
