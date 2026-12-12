import { expect, test } from '@playwright/test';
import { MANAGER_EMAIL, VIEWER_EMAIL, loginAs } from './helpers';

// Сценарій 8 із 8 (09-implementation-plan.md, розділ 5.3): у USER немає
// пунктів «Користувачі»/«Довідники» в сайдбарі, прямий перехід за URL
// дає екран «Недостатньо прав» (RequireAuth), а не пусту сторінку чи редірект
// у нікуди. manager@dev.local — рівно роль USER (seed-dev.ts), окремий
// акаунт не потрібен.
test('права очима USER', async ({ page }) => {
  await loginAs(page, MANAGER_EMAIL);

  await expect(page.getByRole('link', { name: 'Користувачі' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Довідники' })).toHaveCount(0);

  await page.goto('/settings/users');
  await expect(page.getByRole('heading', { name: 'Недостатньо прав' })).toBeVisible();
  await expect(page.getByText('Цей розділ доступний лише адміністратору.')).toBeVisible();

  await page.goto('/settings/dictionaries');
  await expect(page.getByRole('heading', { name: 'Недостатньо прав' })).toBeVisible();
});

// Роль «Перегляд» (VIEWER, 13.12.2026): лише список «Ліди», без карток і змін.
// viewer@dev.local заводить seed-dev.ts; демо-клієнти — там само.
test('права очима VIEWER («Перегляд»)', async ({ page }) => {
  // Після входу / редиректить на /leads — дашборд VIEWER не бачить
  await loginAs(page, VIEWER_EMAIL, '/leads');

  // У меню — лише «Ліди»; без глобального пошуку й «Новий лід»
  const nav = page.locator('nav');
  await expect(nav.getByRole('link', { name: 'Ліди' })).toBeVisible();
  for (const name of ['Дашборд', 'Клієнти', 'Задачі', 'Довідники', 'Користувачі']) {
    await expect(nav.getByRole('link', { name })).toHaveCount(0);
  }
  await expect(page.getByRole('button', { name: 'Новий лід' })).toHaveCount(0);

  // Вкладки: «Усі», «Ліди», «Ліди в роботі» — без «Мої» і «Нерозподілені»
  await expect(page.getByRole('button', { name: 'Усі' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ліди в роботі' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Мої' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Нерозподілені' })).toHaveCount(0);

  // Клік по рядку картку не відкриває
  const firstRow = page.locator('tbody tr').first();
  await expect(firstRow).toBeVisible();
  await firstRow.click();
  await expect(page).toHaveURL('/leads');

  // Прямі переходи на чужі екрани — назад на «Ліди»
  for (const url of ['/', '/tasks', '/clients']) {
    await page.goto(url);
    await expect(page).toHaveURL('/leads');
  }
});
