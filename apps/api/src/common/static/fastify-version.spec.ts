import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Страж для override `fastify` в pnpm-workspace.yaml. Он закреплён точной
 * версией, совпадающей с той, что пиннит @nestjs/platform-fastify: две копии
 * fastify дают расхождение типов FastifyInstance (TS2345 при регистрации плагинов).
 * Если Nest обновили, а override забыли — тест падает с понятной причиной.
 */
describe('fastify override', () => {
  it('совпадает с версией, которую пиннит @nestjs/platform-fastify', () => {
    const req = createRequire(__filename);
    // fastify резолвим из каталога самого platform-fastify — это его реальная зависимость
    const platformPkgPath = req.resolve('@nestjs/platform-fastify/package.json');
    const platformPkg = req(platformPkgPath) as { dependencies: Record<string, string> };
    const fromPlatform = createRequire(dirname(platformPkgPath) + '/');
    const nestFastify = (fromPlatform('fastify/package.json') as { version: string }).version;
    const ourFastify = (req('fastify/package.json') as { version: string }).version;

    expect(platformPkg.dependencies.fastify, 'обнови override fastify в pnpm-workspace.yaml').toBe(ourFastify);
    expect(nestFastify).toBe(ourFastify);
  });
});
