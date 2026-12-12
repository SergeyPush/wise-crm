import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Agent } from './helpers/agent';
import { TestApp, createTestApp, resetData } from './helpers/app';
import { DEFAULT_PASSWORD, makeClient, makeTask, makeUser } from './helpers/factories';
import { DigestService } from '../src/modules/digest/digest.service';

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
    expect((await agent.get(`/comments?entityType=client&entityId=${client.id}`)).status).toBe(403);
    expect((await agent.get(`/files?clientId=${client.id}`)).status).toBe(403);
  });

  it('нічого не змінює — 403 на створення, редагування, статус, взяття в роботу', async () => {
    const { agent } = await loggedIn('viewer@test.ua', 'VIEWER');
    const client = await makeClient(ctx.prisma);

    expect((await agent.post('/clients', { displayName: 'Новий', phone: '0671234567' })).status).toBe(403);
    expect((await agent.patch(`/clients/${client.id}`, { displayName: 'Змінено' })).status).toBe(403);
    expect((await agent.post(`/clients/${client.id}/status`, { statusId: client.statusId })).status).toBe(403);
    expect((await agent.post(`/clients/${client.id}/claim`)).status).toBe(403);
    expect((await agent.post('/comments', { entityType: 'client', entityId: client.id, body: 'Текст' })).status).toBe(403);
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

  it('не отримує ранковий дайджест і не може надіслати тестовий — 403', async () => {
    const { user: viewer, agent } = await loggedIn('viewer@test.ua', 'VIEWER');
    await makeClient(ctx.prisma); // нерозподілений — для звичайного користувача дайджест був би непорожнім

    await ctx.app.get(DigestService).buildAndSendDigest(8); // digestHour дефолтний — 8

    expect(await ctx.prisma.notification.count({ where: { userId: viewer.id, type: 'digest' } })).toBe(0);
    expect((await agent.post('/me/digest/test')).status).toBe(403);
  });

  it('не потрапляє в розріз по менеджерах на дашборді ADMIN', async () => {
    const { agent } = await loggedIn('admin@test.ua', 'ADMIN');
    const viewer = await makeUser(ctx.prisma, { email: 'viewer@test.ua', role: 'VIEWER' });

    const res = await agent.get('/dashboard');

    expect(res.status).toBe(200);
    const ids = res.body.perManager.map((m: { userId: string }) => m.userId);
    expect(ids.length).toBeGreaterThan(0); // сам ADMIN у розрізі є — перевірка не порожня
    expect(ids).not.toContain(viewer.id);
  });

  it('згадка в коментарі не створює йому сповіщення', async () => {
    const { agent } = await loggedIn('user@test.ua', 'USER');
    const viewer = await makeUser(ctx.prisma, { email: 'viewer@test.ua', role: 'VIEWER' });
    const client = await makeClient(ctx.prisma);

    const res = await agent.post('/comments', {
      entityType: 'client',
      entityId: client.id,
      body: 'Гляньте',
      mentionedUserIds: [viewer.id],
    });

    expect(res.status).toBe(201);
    expect(res.body.mentions).toEqual([]);
    expect(await ctx.prisma.notification.count({ where: { userId: viewer.id } })).toBe(0);
  });

  it('не можна переназначити на нього задачу через PATCH /tasks/:id — 400', async () => {
    const { user, agent } = await loggedIn('user@test.ua', 'USER');
    const viewer = await makeUser(ctx.prisma, { email: 'viewer@test.ua', role: 'VIEWER' });
    const task = await makeTask(ctx.prisma, user.id, { assigneeId: user.id });

    expect((await agent.patch(`/tasks/${task.id}`, { assigneeId: viewer.id })).status).toBe(400);
  });

  describe('зміна ролі на «Перегляд» (PATCH /users/:id)', () => {
    it('400, якщо в користувача є клієнти чи відкриті задачі', async () => {
      const { agent } = await loggedIn('admin@test.ua', 'ADMIN');
      const manager = await makeUser(ctx.prisma, { email: 'manager@test.ua' });
      await makeClient(ctx.prisma, { assigneeId: manager.id });

      const res = await agent.patch(`/users/${manager.id}`, { role: 'VIEWER' });

      expect(res.status).toBe(400);
      expect((await ctx.prisma.user.findUnique({ where: { id: manager.id } }))!.role).toBe('USER');
    });

    it('400 і за відкриту задачу без клієнтів', async () => {
      const { user: admin, agent } = await loggedIn('admin@test.ua', 'ADMIN');
      const manager = await makeUser(ctx.prisma, { email: 'manager@test.ua' });
      await makeTask(ctx.prisma, admin.id, { assigneeId: manager.id });

      expect((await agent.patch(`/users/${manager.id}`, { role: 'VIEWER' })).status).toBe(400);
    });

    it('200, якщо назначень немає (завершені задачі не рахуються)', async () => {
      const { user: admin, agent } = await loggedIn('admin@test.ua', 'ADMIN');
      const manager = await makeUser(ctx.prisma, { email: 'manager@test.ua' });
      await makeTask(ctx.prisma, admin.id, { assigneeId: manager.id, status: 'DONE' });

      const res = await agent.patch(`/users/${manager.id}`, { role: 'VIEWER' });

      expect(res.status).toBe(200);
      expect(res.body.role).toBe('VIEWER');
    });
  });
});
