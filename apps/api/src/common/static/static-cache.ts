import type { FastifyReply } from 'fastify';

/**
 * Cache-Control для собранного фронта (колбэк setHeaders у @fastify/static).
 * Файлы с хешем в имени (/assets/) кэшируются навсегда, index.html и прочее — никогда.
 *
 * Параметр типизирован как unknown: @fastify/static ≥10 передаёт FastifyReply
 * (у него нет setHeader), а типы useStaticAssets в Nest 11 всё ещё описывают
 * raw-ответ. TODO: убрать каст, когда типы @nestjs/platform-fastify начнут
 * описывать FastifyReply — тогда unknown здесь станет лишним.
 */
export function setStaticCacheHeaders(res: unknown, path: string): void {
  const reply = res as FastifyReply;
  if (path.includes('/assets/')) {
    reply.header('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    reply.header('Cache-Control', 'no-cache');
  }
}
