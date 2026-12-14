import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Agent } from './helpers/agent';
import { TestApp, createTestApp, resetData } from './helpers/app';
import { DEFAULT_PASSWORD, makeUser } from './helpers/factories';

const TOKEN = 'test-web-form-token'; // виставляється в test/helpers/setup.ts

// docs/crm-utm-spec.md: мітки на верхньому рівні тіла заявки, кожна необов'язкова
describe('UTM-мітки заявок з сайту', () => {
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

  // Публічний ендпоінт обмежено 10 заявками/хв з IP — кожна заявка тесту
  // зі «свого» IP (trustProxy увімкнено в createTestApp), щоб не впертися в ліміт
  let ipSeq = 0;
  function post(body: Record<string, unknown>) {
    ipSeq += 1;
    return request(ctx.url)
      .post('/api/v1/public/leads')
      .set('x-web-form-token', TOKEN)
      .set('x-forwarded-for', `10.77.${Math.floor(ipSeq / 250)}.${ipSeq % 250}`)
      .send(body);
  }

  async function onlyClient() {
    return ctx.prisma.client.findFirstOrThrow({ include: { source: true } });
  }

  it('зберігає мітки в заявці й у картці ліда', async () => {
    await post({
      phone: '0671234567',
      utm_source: 'google',
      utm_medium: 'cpc',
      utm_campaign: 'fop_kyiv',
      utm_term: 'бухгалтер фоп',
      utm_content: 'banner_a',
      gclid: 'Cj0KCQiA',
    });

    const webLead = await ctx.prisma.webLead.findFirstOrThrow();
    expect(webLead).toMatchObject({ utmSource: 'google', utmCampaign: 'fop_kyiv', gclid: 'Cj0KCQiA' });

    const client = await onlyClient();
    expect(client).toMatchObject({
      utmSource: 'google',
      utmMedium: 'cpc',
      utmCampaign: 'fop_kyiv',
      utmTerm: 'бухгалтер фоп',
      utmContent: 'banner_a',
      gclid: 'Cj0KCQiA',
      fbclid: null,
    });
  });

  it('без міток — джерело «Сайт», колонки порожні', async () => {
    await post({ phone: '0671234567' });

    const client = await onlyClient();
    expect(client.source?.code).toBe('WEBSITE');
    expect(client.utmSource).toBeNull();
  });

  it.each([
    [{ gclid: 'a' }, 'GOOGLE_ADS'],
    [{ gbraid: 'b' }, 'GOOGLE_ADS'],
    [{ wbraid: 'c' }, 'GOOGLE_ADS'],
    [{ fbclid: 'd' }, 'META_ADS'],
    [{ utm_source: 'Facebook' }, 'META_ADS'], // мапінг без урахування регістру
    [{ utm_source: 'google' }, 'GOOGLE_ADS'],
    [{ utm_source: 'newsletter' }, 'WEBSITE'], // невідоме джерело — не помилка
  ])('джерело ліда за мітками %o → %s', async (utm, code) => {
    await post({ phone: '0671234567', ...utm });

    const client = await onlyClient();
    expect(client.source?.code).toBe(code);
    const webLead = await ctx.prisma.webLead.findFirstOrThrow();
    expect(webLead.error).toBeNull(); // невідома мітка не пишеться як помилка розбору
  });

  it('ID кліку важливіший за utm_source', async () => {
    await post({ phone: '0671234567', utm_source: 'facebook', gclid: 'x' });

    expect((await onlyClient()).source?.code).toBe('GOOGLE_ADS');
  });

  it('вимкнене джерело в довіднику — лід іде як «Сайт»', async () => {
    await ctx.prisma.leadSource.update({ where: { code: 'GOOGLE_ADS' }, data: { isActive: false } });
    try {
      await post({ phone: '0671234567', gclid: 'x' });
      expect((await onlyClient()).source?.code).toBe('WEBSITE');
    } finally {
      // довідники спільні для всіх тестів — повертаємо як було
      await ctx.prisma.leadSource.update({ where: { code: 'GOOGLE_ADS' }, data: { isActive: true } });
    }
  });

  it('обрізає довгі значення й відкидає не-рядки', async () => {
    await post({ phone: '0671234567', utm_campaign: 'x'.repeat(600), utm_term: 42, utm_content: '   ' });

    const client = await onlyClient();
    expect(client.utmCampaign).toHaveLength(500);
    expect(client.utmTerm).toBeNull();
    expect(client.utmContent).toBeNull();
  });

  it('повторна заявка з іншими мітками: картка лишає перші, заявка зберігає нові', async () => {
    await post({ phone: '0671234567', utm_source: 'google', utm_campaign: 'first' });
    await post({ phone: '0671234567', utm_source: 'facebook', utm_campaign: 'second' });

    const client = await onlyClient();
    expect(client).toMatchObject({ utmSource: 'google', utmCampaign: 'first' });
    expect(client.source?.code).toBe('GOOGLE_ADS');

    const repeat = await ctx.prisma.webLead.findFirstOrThrow({ where: { isDuplicate: true } });
    expect(repeat).toMatchObject({ utmSource: 'facebook', utmCampaign: 'second' });
  });

  describe('GET /clients: мітки у списку й фільтри', () => {
    // VIEWER — найвужча роль, якій «Ліди» доступні: мітки мають бути видні й їй
    async function viewer() {
      await makeUser(ctx.prisma, { email: 'viewer@test.ua', role: 'VIEWER', fullName: 'Перегляд' });
      const a = new Agent(ctx.url);
      await a.login('viewer@test.ua', DEFAULT_PASSWORD);
      return a;
    }

    beforeEach(async () => {
      await post({ phone: '0671111111', utm_source: 'google', utm_campaign: 'fop_kyiv' });
      await post({ phone: '0672222222', utm_source: 'facebook', utm_campaign: 'tov' });
      await post({ phone: '0673333333', gclid: 'only-click' });
      await post({ phone: '0674444444' });
    });

    it('VIEWER бачить мітки в списку', async () => {
      const res = await (await viewer()).get('/clients?segment=leads&utmCampaign=FOP_KYIV');
      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({ utmSource: 'google', utmCampaign: 'fop_kyiv', gclid: null });
    });

    it('utmSource фільтрує без урахування регістру, "none" — лише без жодної мітки', async () => {
      const a = await viewer();
      const google = await a.get('/clients?segment=leads&utmSource=Google');
      expect(google.body.items).toHaveLength(1);

      const none = await a.get('/clients?segment=leads&utmSource=none');
      expect(none.body.items).toHaveLength(1); // заявка лише з gclid — не органіка
      expect(none.body.items[0].utmSource).toBeNull();
      expect(none.body.items[0].gclid).toBeNull();
    });
  });
});
