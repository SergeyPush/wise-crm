import { Prisma } from '@prisma/client';
import { LEAD_SOURCE_CODES, UTM_FIELDS, UTM_MAX_LENGTH, UtmValues } from 'shared';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * FR-W4: значения полей веб-формы мапятся через таблицу `WebFormMapping`,
 * а не хардкодом — варианты в выпадающих списках сайта меняются без нашего
 * участия. Вызывающий код сам решает, что делать с `null` (поле не заповнено
 * заявкою — не помилка) и відсутністю мапінгу (значення є, але невідоме).
 */
export async function mapWebFormValue(
  prisma: PrismaService | Prisma.TransactionClient,
  field: string,
  rawValue: string,
): Promise<string | null> {
  const row = await prisma.webFormMapping.findUnique({
    where: { field_rawValue: { field, rawValue } },
  });
  return row?.mappedValue ?? null;
}

export function stringField(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

export function toInt(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Math.trunc(Number(v));
  return undefined;
}

export function toBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return ['так', 'yes', 'true', '1'].includes(v.trim().toLowerCase());
  return false;
}

/** FR-W4: `AdditionalInfo` → `Client.isVatPayer`, значення «ПДВ» → true. */
export function isVatPayerFlag(v: unknown): boolean {
  return typeof v === 'string' && v.toLowerCase().includes('пдв');
}

/**
 * Мітки з тіла заявки (docs/crm-utm-spec.md). Сайт шле лише заповнені поля;
 * усе, що не рядок або порожнє, — `null` без помилки: мітки не повинні ламати
 * прийом заявки. Задовгі значення обрізаються до ліміту колонки.
 */
export function extractUtm(body: Record<string, unknown>): UtmValues {
  const out = {} as UtmValues;
  for (const f of UTM_FIELDS) {
    out[f.key] = stringField(body[f.raw])?.slice(0, UTM_MAX_LENGTH) ?? null;
  }
  return out;
}

/** Жодної мітки — прямий захід або органіка. */
export function hasUtm(utm: UtmValues): boolean {
  return Object.values(utm).some((v) => v !== null);
}

/**
 * Код джерела ліда за ID кліку — вони надійніші за utm_source (рекламна
 * система додає їх сама, людина не помилиться в назві). Google шле одне з
 * трьох: gclid, а з iOS — gbraid/wbraid. `null` — вирішує мапінг utm_source.
 */
export function sourceCodeByClickId(utm: UtmValues): string | null {
  if (utm.gclid || utm.gbraid || utm.wbraid) return LEAD_SOURCE_CODES.GOOGLE_ADS;
  if (utm.fbclid) return LEAD_SOURCE_CODES.META_ADS;
  return null;
}
