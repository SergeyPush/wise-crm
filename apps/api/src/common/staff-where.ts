import { Prisma } from '@prisma/client';
import { Role } from 'shared';

/**
 * Користувачі, яких можна призначати відповідальними/виконавцями, згадувати
 * і сповіщати: усі, крім VIEWER («Перегляд», 13.12.2026). Одне місце замість
 * рядка 'VIEWER' по сервісах.
 */
export const STAFF_WHERE = { role: { not: Role.VIEWER } } satisfies Prisma.UserWhereInput;
