import { test, expect } from '@playwright/test';

test('login page loads', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/login`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});

test('signup communicates password strength', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/login?tab=signup`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('StrongPass1');
  await expect(page.getByText('Strong password')).toBeVisible();
});

test('forgot password preserves the entered email', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('textbox', { name: 'Email' }).fill('person@example.com');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByRole('textbox', { name: 'Email' })).toHaveValue('person@example.com');
});

test('signed-out native launch route shows the branded welcome', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/native-launch`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'All My Days' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get Started' })).toBeVisible();
});
