import { Prisma, Stage } from '@prisma/client';
import { CLIENT_STATUS_CODE, ClientSegment, ErrorCode } from 'shared';
import { AppException } from '../../common/app.exception';

/**
 * Фільтр по статусу для списку/експорту: stage + сегмент «Клієнти» (лише CLIENT)
 * + excludeClients (усе, крім CLIENT).
 * Усі умови лежать в одному об'єкті `status` (окремі `{ status }` на верхньому
 * рівні where перезаписали б одна одну). Умови на `code` (segment=clients і
 * excludeClients) взаємовиключні — їх поєднання відхиляємо 400-ю, а не мовчки
 * беремо останню.
 */
export function statusWhere(stage?: string, segment?: string, excludeClients?: boolean): Prisma.ClientWhereInput {
  if (segment === ClientSegment.CLIENTS && excludeClients) {
    throw new AppException(
      400,
      ErrorCode.VALIDATION_FAILED,
      'segment=clients і excludeClients=true взаємовиключні',
    );
  }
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
