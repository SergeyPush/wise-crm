import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setStaticCacheHeaders } from './static-cache';

/**
 * Интеграция с настоящим @fastify/static, а не с моком reply: при мажорном
 * обновлении плагина (8 → 10) поменялся объект, который приходит в setHeaders,
 * и мок такую поломку бы не поймал. Опции — те же, что в main.ts.
 */
describe('setStaticCacheHeaders + @fastify/static', () => {
  let app: FastifyInstance;
  let root: string;

  beforeAll(async () => {
    // Мини-копия собранного фронта: index.html + хешированный ассет
    root = mkdtempSync(join(tmpdir(), 'static-cache-'));
    mkdirSync(join(root, 'assets'));
    writeFileSync(join(root, 'index.html'), '<!doctype html>');
    writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log(1)');

    app = Fastify();
    await app.register(fastifyStatic, {
      root,
      prefix: '/',
      cacheControl: false,
      setHeaders: setStaticCacheHeaders,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('хешированные ассеты кэшируются навсегда', async () => {
    const res = await app.inject({ url: '/assets/app-abc123.js' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('index.html не кэшируется', async () => {
    const res = await app.inject({ url: '/index.html' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
  });
});
