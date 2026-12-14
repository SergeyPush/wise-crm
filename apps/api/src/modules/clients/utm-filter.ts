import { Prisma } from '@prisma/client';
import { UTM_FIELDS } from 'shared';

/** Значення фільтра utmSource «без жодної мітки» — прямий захід / органіка. */
export const UTM_NONE = 'none';

/**
 * Фільтр списку й експорту за рекламними мітками (docs/crm-utm-spec.md).
 * Точний збіг без урахування регістру: `Google` і `google` — одна кампанія.
 */
export function utmWhere(utmSource?: string, utmCampaign?: string): Prisma.ClientWhereInput {
  const where: Prisma.ClientWhereInput = {};
  if (utmSource === UTM_NONE) {
    // Жодної мітки взагалі, не лише utm_source: заявка лише з gclid — теж реклама
    Object.assign(where, Object.fromEntries(UTM_FIELDS.map((f) => [f.key, null])));
  } else if (utmSource) {
    where.utmSource = { equals: utmSource, mode: 'insensitive' };
  }
  if (utmCampaign) where.utmCampaign = { equals: utmCampaign, mode: 'insensitive' };
  return where;
}
