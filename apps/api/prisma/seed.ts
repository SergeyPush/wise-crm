/**
 * Seed справочников (09-implementation-plan.md, раздел 3).
 * Это не «тестовые данные» — без них система не запускается: у лида нет статуса,
 * у задачи нет типа. Идемпотентен: гоняется на каждом деплое.
 *
 * Демо-клиентов здесь нет намеренно — они в seed-dev.ts, который на прод не попадает.
 */
import { PrismaClient, Stage, TaskType } from '@prisma/client';

const prisma = new PrismaClient();

// Порядок, stage и флаги критичны: по ним работает логика воронки (FR-2.6).
// Цвета — из палитры темы Mantine, а не выдуманные на месте (06-ui-layout.md).
const STATUSES = [
  { code: 'NEW', label: 'Лід', stage: Stage.LEAD, sortOrder: 10, color: 'gray', isDefaultForNew: true },
  { code: 'IN_PROGRESS', label: 'Переговори', stage: Stage.IN_WORK, sortOrder: 20, color: 'blue' },
  { code: 'PROPOSAL_SENT', label: 'КП надіслано', stage: Stage.IN_WORK, sortOrder: 30, color: 'indigo' },
  { code: 'CONTRACT_SENT', label: 'Договір на підписанні', stage: Stage.IN_WORK, sortOrder: 40, color: 'violet' },
  { code: 'CLIENT', label: 'Клієнт', stage: Stage.WON, sortOrder: 50, color: 'green', isTerminal: true },
  { code: 'LOST', label: 'Відмова', stage: Stage.LOST, sortOrder: 60, color: 'red', isTerminal: true, requiresReason: true },
] as const;

const TASK_TYPES = [
  { code: TaskType.CALL, label: 'Дзвінок', sortOrder: 10 },
  { code: TaskType.PROPOSAL, label: 'КП', sortOrder: 20 },
  { code: TaskType.CONTRACT, label: 'Договір', sortOrder: 30 },
  { code: TaskType.DOCS, label: 'Документи', sortOrder: 40 },
  { code: TaskType.MEETING, label: 'Зустріч', sortOrder: 50 },
  { code: TaskType.OTHER, label: 'Інше', sortOrder: 60 },
] as const;

const DOCUMENT_CATEGORIES = [
  { code: 'PROPOSAL', label: 'КП', sortOrder: 10 },
  { code: 'CONTRACT', label: 'Договори', sortOrder: 20 },
  { code: 'FOUNDING', label: 'Установчі', sortOrder: 30 },
  { code: 'POA', label: 'Довіреності', sortOrder: 40 },
  { code: 'CORRESPONDENCE', label: 'Листування', sortOrder: 50 },
  { code: 'OTHER', label: 'Інше', sortOrder: 60 },
] as const;

// Рабочая заглушка до ответа заказчика (07-open-questions.md, раздел 2).
// «Сайт» системный: его проставляет обработчик веб-заявок (FR-W5).
const LEAD_SOURCES = [
  { code: 'WEBSITE', label: 'Сайт', sortOrder: 10, isSystem: true },
  // UTM (14.12.2026): ставить WebLeadsService за мітками заявки — системні,
  // щоб код не змінили й не вимкнули (на код посилається resolveLeadSource)
  { code: 'GOOGLE_ADS', label: 'Google Ads', sortOrder: 11, isSystem: true },
  { code: 'META_ADS', label: 'Facebook/Instagram', sortOrder: 12, isSystem: true },
  { code: 'REFERRAL', label: 'Рекомендація', sortOrder: 20 },
  { code: 'ADS', label: 'Реклама', sortOrder: 30 },
  { code: 'COLD_CALL', label: 'Холодний обдзвін', sortOrder: 40 },
  { code: 'OTHER', label: 'Інше', sortOrder: 50 },
] as const;

const LOST_REASONS = [
  { code: 'PRICE', label: 'Ціна', sortOrder: 10 },
  { code: 'COMPETITOR', label: 'Пішов до конкурента', sortOrder: 20 },
  { code: 'CLOSED_BUSINESS', label: 'Закрив ФОП/бізнес', sortOrder: 30 },
  { code: 'NO_CONTACT', label: 'Не виходить на звʼязок', sortOrder: 40 },
  { code: 'OTHER', label: 'Інше', sortOrder: 50 },
] as const;

// Сверено 27.08.2026 с реальным репозиторием сайту (SergeyPush/wise-expert,
// components/Calculator/CalculatorForm.tsx, constants/calculator.const.ts) —
// это больше не заглушка, а точні значення з дропдаунів форми. Неизвестное
// значение всё равно не роняет заявку (FR-W2) — просто лишається немапленим.
const WEB_FORM_MAPPINGS = [
  { field: 'OrganisationalForm', rawValue: 'ФОП', targetPath: 'client.type', mappedValue: 'FOP' },
  { field: 'OrganisationalForm', rawValue: 'ТОВ', targetPath: 'client.type', mappedValue: 'COMPANY' },
  { field: 'OrganisationalForm', rawValue: 'інше', targetPath: 'client.type', mappedValue: 'OTHER' },
  { field: 'TaxSystem', rawValue: 'Загальна система', targetPath: 'client.taxSystem', mappedValue: 'GENERAL' },
  // Сайт не розрізняє групи 1 і не ділить групу 3 на 5%/3%+ПДВ — ПДВ-статус
  // приходить окремо через AdditionalInfo (isVatPayerFlag), тому EP3_5 тут —
  // базовий варіант групи 3, а не втрата інформації.
  { field: 'TaxSystem', rawValue: 'Єдиний податок, 2гр.', targetPath: 'client.taxSystem', mappedValue: 'EP2' },
  { field: 'TaxSystem', rawValue: 'Єдиний податок, 3гр.', targetPath: 'client.taxSystem', mappedValue: 'EP3_5' },
  {
    field: 'TaxSystem',
    rawValue: 'Податок на виведений капітал',
    targetPath: 'client.taxSystem',
    mappedValue: 'WITHDRAWN_CAPITAL_TAX',
  },
  // Мультиселект (formatData склеює вибрані варіанти через ', ') — мапиться
  // токен за токеном у WebLeadsService.mapMultiValueField, тому тут по одному
  // значенню на рядок, а не комбінації.
  { field: 'OrganizationalType', rawValue: 'Продажі', targetPath: 'client.businessTypes', mappedValue: 'Продажі' },
  {
    field: 'OrganizationalType',
    rawValue: 'Виробництво',
    targetPath: 'client.businessTypes',
    mappedValue: 'Виробництво',
  },
  { field: 'OrganizationalType', rawValue: 'Послуги', targetPath: 'client.businessTypes', mappedValue: 'Послуги' },
  // Обидва варіанти — це «так, є Дія.City», просто різний під-статус;
  // mappedValue навмисно у форматі, який розуміє toBool() (FR-W4).
  { field: 'DiyaCity', rawValue: 'startup', targetPath: 'client.isDiiaCity', mappedValue: 'так' },
  { field: 'DiyaCity', rawValue: 'general_resident', targetPath: 'client.isDiiaCity', mappedValue: 'так' },
  // UTM (docs/crm-utm-spec.md): utm_source (у нижньому регістрі) → код LeadSource.
  // Мапінг лише для реклами з явним джерелом; ID кліку (gclid/fbclid…) мають
  // пріоритет і мапляться в коді. Невідоме utm_source лишає «Сайт» без помилки.
  ...['google', 'adwords', 'google_ads'].map((rawValue) => ({
    field: 'utm_source',
    rawValue,
    targetPath: 'client.source',
    mappedValue: 'GOOGLE_ADS',
  })),
  ...['facebook', 'fb', 'instagram', 'ig', 'meta'].map((rawValue) => ({
    field: 'utm_source',
    rawValue,
    targetPath: 'client.source',
    mappedValue: 'META_ADS',
  })),
] as const;

const APP_SETTINGS = [
  { key: 'PROPOSAL_NO_REPLY_DAYS', value: 5 }, // FR-5.2
  { key: 'LEAD_INACTIVE_DAYS', value: 7 },
  { key: 'FILE_MAX_MB', value: 25 },
] as const;

async function main(): Promise<void> {
  for (const s of STATUSES) {
    await prisma.clientStatus.upsert({
      where: { code: s.code },
      create: {
        code: s.code,
        label: s.label,
        color: s.color,
        sortOrder: s.sortOrder,
        stage: s.stage,
        isTerminal: 'isTerminal' in s ? s.isTerminal : false,
        requiresReason: 'requiresReason' in s ? s.requiresReason : false,
        isDefaultForNew: 'isDefaultForNew' in s ? s.isDefaultForNew : false,
      },
      // label и цвет админ может поменять — обновляем только структурные поля
      update: { sortOrder: s.sortOrder, stage: s.stage },
    });
  }

  for (const t of TASK_TYPES) {
    await prisma.taskTypeRef.upsert({
      where: { code: t.code },
      create: t,
      update: { sortOrder: t.sortOrder },
    });
  }

  for (const c of DOCUMENT_CATEGORIES) {
    await prisma.documentCategory.upsert({
      where: { code: c.code },
      create: c,
      update: { sortOrder: c.sortOrder },
    });
  }

  for (const s of LEAD_SOURCES) {
    await prisma.leadSource.upsert({
      where: { code: s.code },
      create: {
        code: s.code,
        label: s.label,
        sortOrder: s.sortOrder,
        isSystem: 'isSystem' in s ? s.isSystem : false,
      },
      update: { sortOrder: s.sortOrder },
    });
  }

  for (const r of LOST_REASONS) {
    await prisma.lostReason.upsert({
      where: { code: r.code },
      create: r,
      update: { sortOrder: r.sortOrder },
    });
  }

  for (const m of WEB_FORM_MAPPINGS) {
    await prisma.webFormMapping.upsert({
      where: { field_rawValue: { field: m.field, rawValue: m.rawValue } },
      create: m,
      update: { mappedValue: m.mappedValue },
    });
  }

  for (const s of APP_SETTINGS) {
    await prisma.appSetting.upsert({
      where: { key: s.key },
      create: { key: s.key, value: s.value },
      update: {}, // значение мог поменять админ — не затираем
    });
  }

  console.log('Довідники засіяно:');
  console.log(`  статуси: ${STATUSES.length}, типи задач: ${TASK_TYPES.length}`);
  console.log(`  категорії документів: ${DOCUMENT_CATEGORIES.length}`);
  console.log(`  джерела: ${LEAD_SOURCES.length}, причини відмови: ${LOST_REASONS.length}`);
  console.log(`  мапінг веб-форми: ${WEB_FORM_MAPPINGS.length} (звірено з реальною формою сайту 27.08.2026)`);
  console.log(`  налаштування: ${APP_SETTINGS.length}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
