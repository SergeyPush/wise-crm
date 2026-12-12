import { Prisma, Stage } from '@prisma/client';
import { CLIENT_STATUS_CODE, ClientSegment } from 'shared';

/**
 * Фільтр по статусу для списку/експорту: stage + сегмент «Клієнти» (лише CLIENT) + excludeClients (усе, крім CLIENT).
 * Обидва фільтри лежать в одному `status`, тому зводимо їх в один об'єкт —
 * два окремих spread'и перезаписали б один одного.
 */
export function statusWhere(stage?: string, segment?: string, excludeClients?: boolean): Prisma.ClientWhereInput {
  const status: Prisma.ClientStatusWhereInput = {
    ...(stage ? { stage: stage as Stage } : {}),
    ...(segment === ClientSegment.CLIENTS ? { code: CLIENT_STATUS_CODE } : {}),
    // «Ліди» — без фільтра по статусу: маркетологам потрібна повна картина,
    // включно з тими, хто вже став клієнтом (рішення 12.12.2026).
    // excludeClients — вкладка «Ліди» всередині розділу: усе, крім CLIENT.
    ...(excludeClients ? { code: { not: CLIENT_STATUS_CODE } } : {}),
  };
  return Object.keys(status).length ? { status } : {};
}
