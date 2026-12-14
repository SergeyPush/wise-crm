// Числа, на которые ссылаются и фронт, и бэк. Меняются в одном месте.

/** Ключи app_settings, сидируемые миграцией (09-implementation-plan.md, раздел 3). */
export const APP_SETTINGS = {
  PROPOSAL_NO_REPLY_DAYS: 'PROPOSAL_NO_REPLY_DAYS',
  LEAD_INACTIVE_DAYS: 'LEAD_INACTIVE_DAYS',
  FILE_MAX_MB: 'FILE_MAX_MB',
} as const;

export const TIMEZONE = 'Europe/Kyiv'; // NFR-45: явная зона, а не TZ процесса

export const AUTH = {
  ACCESS_TTL_SEC: 15 * 60, // FR-1.2
  REFRESH_TTL_SEC: 30 * 24 * 60 * 60,
  PASSWORD_MIN_LENGTH: 10, // NFR-14
  LOGIN_ATTEMPTS_PER_EMAIL: 10, // FR-1.5
  LOGIN_LOCK_MINUTES: 15,
  LOGIN_ATTEMPTS_PER_IP_PER_MIN: 20,
  BACKUP_CODES_COUNT: 10, // FR-1.4
  RESET_LINK_TTL_HOURS: 72, // FR-1.3
} as const;

export const PAGINATION = { DEFAULT_LIMIT: 25, MAX_LIMIT: 200 } as const;

/** Пресети «Перенести термін» (FR-8.2) — підменю ПКМ і DTO /tasks/:id/snooze, один список на обидві сторони. */
export const SNOOZE_PRESETS = ['today', 'tomorrow', 'in3days', 'nextweek', 'custom'] as const;
export type SnoozePreset = (typeof SNOOZE_PRESETS)[number];

/** Имена cookie. CSRF-токен читаемый (double-submit), сессионные — httpOnly. */
export const COOKIE = {
  ACCESS: 'crm_at',
  REFRESH: 'crm_rt',
  CSRF: 'crm_csrf',
} as const;

export const CSRF_HEADER = 'x-csrf-token';

/**
 * Рекламні мітки заявки з сайту (docs/crm-utm-spec.md). `key` — колонка в
 * `Client`/`WebLead`, `raw` — ім'я поля в JSON від сайту, `label` — підпис у UI.
 * Один список на бек, фронт і експорт: нова мітка додається тут.
 */
export const UTM_FIELDS = [
  { key: 'utmSource', raw: 'utm_source', label: 'Джерело (utm_source)' },
  { key: 'utmMedium', raw: 'utm_medium', label: 'Тип трафіку (utm_medium)' },
  { key: 'utmCampaign', raw: 'utm_campaign', label: 'Кампанія (utm_campaign)' },
  { key: 'utmTerm', raw: 'utm_term', label: 'Ключове слово (utm_term)' },
  { key: 'utmContent', raw: 'utm_content', label: 'Оголошення (utm_content)' },
  { key: 'gclid', raw: 'gclid', label: 'Google Ads клік (gclid)' },
  { key: 'gbraid', raw: 'gbraid', label: 'Google Ads iOS-застосунок (gbraid)' },
  { key: 'wbraid', raw: 'wbraid', label: 'Google Ads iOS-веб (wbraid)' },
  { key: 'fbclid', raw: 'fbclid', label: 'Facebook/Instagram клік (fbclid)' },
] as const;
export type UtmKey = (typeof UTM_FIELDS)[number]['key'];
export type UtmValues = Record<UtmKey, string | null>;
export const UTM_MAX_LENGTH = 500; // ліміт зі специфікації сайту

/** Системні джерела ліда, які CRM ставить сама за мітками (FR-W5 + UTM). */
export const LEAD_SOURCE_CODES = {
  WEBSITE: 'WEBSITE',
  GOOGLE_ADS: 'GOOGLE_ADS',
  META_ADS: 'META_ADS',
} as const;
