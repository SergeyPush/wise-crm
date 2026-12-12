import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Agent } from './helpers/agent';
import { TestApp, createTestApp, resetData } from './helpers/app';
import { DEFAULT_PASSWORD, makeClient, makeUser } from './helpers/factories';

/**
 * Роль VIEWER («Перегляд», 13.12.2026): лише список «Ліди» (GET /clients),
 * без карток, змін, задач, дашборда; не отримує сповіщень і не призначається.
 */
describe('Роль «Перегляд» (VIEWER)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await resetData(ctx.prisma);
  });

  async function loggedIn(email: string, role: 'ADMIN' | 'USER' | 'VIEWER') {
    const user = await makeUser(ctx.prisma, { email, role });
    const agent = new Agent(ctx.url);
    await agent.login(email, DEFAULT_PASSWORD);
    return { user, agent };
  }

  it('бачить список «Ліди», включно з фільтрами вкладок', async () => {
    const { agent } = await loggedIn('viewer@test.ua', 'VIEWER');
    await makeClient(ctx.prisma, { displayName: 'Лід' });
    await makeClient(ctx.prisma, { displayName: 'Клієнт', statusCode: 'CLIENT' });

    const all = await agent.get('/clients?segment=leads&limit=50');
    const onlyLeads = await agent.get('/clients?segment=leads&excludeClients=true&limit=50');

    expect(all.status).toBe(200);
    expect(all.body.total).toBe(2);
    expect(onlyLeads.body.total).toBe(1);
  });

  it('не відкриває картку, активність, коментарі й файли — 403', async () => {
    const { agent } = await loggedIn('viewer@test.ua', 'VIEWER');
    const client = await makeClient(ctx.prisma);

    expect((await agent.get(`/clients/${client.id}`)).status).toBe(403);
    expect((await agent.get(`/clients/${client.id}/activity`)).status).toBe(403);
    expect((await agent.get(`/comments?clientId=${client.id}`)).status).toBe(403);
    expect((await agent.get(`/files?clientId=${client.id}`)).status).toBe(403);
  });

  it('нічого не змінює — 403 на створення, редагування, статус, взяття в роботу', async () => {
    const { agent } = await loggedIn('viewer@test.ua', 'VIEWER');
    const client = await makeClient(ctx.prisma);

    expect((await agent.post('/clients', { displayName: 'Новий', phone: '0671234567' })).status).toBe(403);
    expect((await agent.patch(`/clients/${client.id}`, { displayName: 'Змінено' })).status).toBe(403);
    expect((await agent.post(`/clients/${client.id}/status`, { statusId: client.statusId })).status).toBe(403);
    expect((await agent.post(`/clients/${client.id}/claim`)).status).toBe(403);
    expect((await agent.post('/comments', { clientId: client.id, body: 'Текст' })).status).toBe(403);
  });

  it('не бачить дашборд, задачі й експорт — 403', async () => {
    const { agent } = await loggedIn('viewer@test.ua', 'VIEWER');

    expect((await agent.get('/dashboard')).status).toBe(403);
    expect((await agent.get('/tasks')).status).toBe(403);
    expect((await agent.get('/export/clients.xlsx')).status).toBe(403);
  });

  it('GET /me віддає лише client:list', async () => {
    const { agent } = await loggedIn('viewer@test.ua', 'VIEWER');

    const res = await agent.get('/me');

    expect(res.body.role).toBe('VIEWER');
    expect(res.body.permissions).toEqual(['client:list']);
  });

  it('не потрапляє у вибір відповідального (/users/lite)', async () => {
    const { agent } = await loggedIn('admin@test.ua', 'ADMIN');
    await makeUser(ctx.prisma, { email: 'viewer@test.ua', role: 'VIEWER', fullName: 'Маркетолог' });

    const res = await agent.get('/users/lite');

    expect(res.body.map((u: { fullName: string }) => u.fullName)).not.toContain('Маркетолог');
  });

  it('не можна призначити відповідальним клієнта чи виконавцем задачі — 400', async () => {
    const { agent } = await loggedIn('admin@test.ua', 'ADMIN');
    const viewer = await makeUser(ctx.prisma, { email: 'viewer@test.ua', role: 'VIEWER' });
    const client = await makeClient(ctx.prisma);

    expect((await agent.put(`/clients/${client.id}/assignees`, { primaryId: viewer.id })).status).toBe(400);
    expect((await agent.post('/tasks', { title: 'Задача', type: 'CALL', assigneeId: viewer.id })).status).toBe(400);
  });

  it('не отримує сповіщення про заявку з сайту (усім активним, крім VIEWER)', async () => {
    const user = await makeUser(ctx.prisma, { email: 'user@test.ua', role: 'USER' });
    const viewer = await makeUser(ctx.prisma, { email: 'viewer@test.ua', role: 'VIEWER' });

    // Токен — той самий, що виставляє test/helpers/setup.ts
    const res = await request(ctx.url)
      .post('/api/v1/public/leads')
      .set('x-web-form-token', 'test-web-form-token')
      .send({ name: 'Заявка', phone: '0671234567' });
    expect(res.status).toBe(200);

    expect(await ctx.prisma.notification.count({ where: { userId: user.id, type: 'web_lead' } })).toBe(1);
    expect(await ctx.prisma.notification.count({ where: { userId: viewer.id } })).toBe(0);
  });
});
