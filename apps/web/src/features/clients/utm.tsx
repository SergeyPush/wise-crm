import { ActionIcon, Badge, Card, Checkbox, Collapse, Group, Menu, SimpleGrid, Text, Title, Tooltip } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconChevronDown, IconChevronRight, IconColumns } from '@tabler/icons-react';
import type { DataTableColumn, DataTableColumnToggle } from 'mantine-datatable';
import { UTM_FIELDS, UtmValues } from 'shared';

/**
 * Рекламні мітки ліда (docs/crm-utm-spec.md). Полів 9, тож за замовчуванням
 * вони згорнуті: у таблиці — один бейдж, повний список — у розгорнутому
 * рядку, у картці — у згорнутому блоці, окремі колонки — через «Колонки».
 */

const NO_UTM_LABEL = 'Органіка / прямий';

export function hasUtm(r: UtmValues): boolean {
  return UTM_FIELDS.some((f) => r[f.key]);
}

/** Коротко для бейджа: `google · cpc`, або який клік, якщо utm_source немає. */
export function utmSummary(r: UtmValues): string | null {
  if (r.utmSource) return [r.utmSource, r.utmMedium].filter(Boolean).join(' · ');
  if (r.gclid || r.gbraid || r.wbraid) return 'Google Ads';
  if (r.fbclid) return 'Facebook/Instagram';
  // Буває лише utm_campaign без джерела — краще показати її, ніж «органіку»
  return r.utmCampaign ?? r.utmTerm ?? r.utmContent ?? null;
}

/** Комірка колонки «Реклама»: бейдж + шеврон розгортання рядка. */
export function UtmCell({
  record,
  expanded,
  onToggle,
}: {
  record: UtmValues;
  expanded: boolean;
  onToggle: () => void;
}) {
  const summary = utmSummary(record);
  if (!summary) {
    return (
      <Text size="sm" c="dimmed">
        {NO_UTM_LABEL}
      </Text>
    );
  }
  return (
    <Group gap={4} wrap="nowrap">
      <Tooltip label={expanded ? 'Згорнути мітки' : 'Усі мітки'} openDelay={400}>
        <ActionIcon
          size="sm"
          variant="subtle"
          color="gray"
          aria-label={expanded ? 'Згорнути мітки' : 'Показати всі мітки'}
          aria-expanded={expanded}
          onClick={(e) => {
            // Клік по рядку відкриває картку — шеврон лише розгортає
            e.stopPropagation();
            onToggle();
          }}
        >
          {expanded ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
        </ActionIcon>
      </Tooltip>
      <Badge variant="light" color="grape" tt="none" maw={180}>
        {summary}
      </Badge>
    </Group>
  );
}

/** Сітка заповнених міток — у розгорнутому рядку й у картці. Порожні не показуються. */
export function UtmDetails({ record, cols = 3 }: { record: UtmValues; cols?: number }) {
  const filled = UTM_FIELDS.filter((f) => record[f.key]);
  if (!filled.length) {
    return (
      <Text size="sm" c="dimmed">
        Міток немає — {NO_UTM_LABEL.toLowerCase()}
      </Text>
    );
  }
  return (
    <SimpleGrid cols={{ base: 1, sm: cols }} spacing="xs" verticalSpacing={6}>
      {filled.map((f) => (
        <div key={f.key}>
          <Text size="xs" c="dimmed">
            {f.label}
          </Text>
          {/* ID кліків довгі й без пробілів — переносимо будь-де, щоб не ламали сітку */}
          <Text size="sm" style={{ wordBreak: 'break-all' }}>
            {record[f.key]}
          </Text>
        </div>
      ))}
    </SimpleGrid>
  );
}

/**
 * Окрема колонка на кожну мітку — приховані за замовчуванням, вмикаються в
 * меню «Колонки» (вибір живе в localStorage через storeColumnsKey).
 */
export function utmColumns<T extends UtmValues>(): DataTableColumn<T>[] {
  return UTM_FIELDS.map((f) => ({
    accessor: f.key,
    title: f.raw,
    toggleable: true,
    defaultToggle: false,
    ellipsis: true,
    width: 160,
    render: (r: T) => (
      <Text size="sm" c={r[f.key] ? undefined : 'dimmed'} truncate title={r[f.key] ?? undefined}>
        {r[f.key] ?? '—'}
      </Text>
    ),
  }));
}

/** Меню «Колонки»: показати/сховати окремі колонки міток. */
export function UtmColumnsMenu({
  columnsToggle,
  setColumnsToggle,
  onReset,
}: {
  columnsToggle: DataTableColumnToggle[];
  setColumnsToggle: (next: DataTableColumnToggle[]) => void;
  onReset: () => void;
}) {
  const utmKeys = new Set<string>(UTM_FIELDS.map((f) => f.key));
  const items = columnsToggle.filter((c) => utmKeys.has(c.accessor));
  const shown = items.filter((c) => c.toggled).length;
  return (
    <Menu position="bottom-end" closeOnItemClick={false} withinPortal>
      <Menu.Target>
        <ActionIcon variant="default" size="lg" aria-label="Колонки з мітками реклами">
          <IconColumns size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Мітки реклами окремими колонками</Menu.Label>
        {items.map((c) => (
          <Menu.Item key={c.accessor}>
            <Checkbox
              size="xs"
              label={UTM_FIELDS.find((f) => f.key === c.accessor)?.label ?? c.accessor}
              checked={c.toggled}
              onChange={(e) => {
                const toggled = e.currentTarget.checked;
                setColumnsToggle(columnsToggle.map((x) => (x.accessor === c.accessor ? { ...x, toggled } : x)));
              }}
            />
          </Menu.Item>
        ))}
        {shown > 0 && (
          <>
            <Menu.Divider />
            <Menu.Item onClick={onReset}>Сховати всі</Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

/** Блок у картці ліда: заголовок з бейджем, деталі — згорнуті за замовчуванням. */
export function UtmCard({ record }: { record: UtmValues }) {
  const [opened, { toggle }] = useDisclosure(false);
  const summary = utmSummary(record);
  return (
    <Card withBorder radius="md">
      <Group justify="space-between" wrap="nowrap">
        <Title order={5}>Мітки реклами</Title>
        {summary ? (
          <Group gap={4} wrap="nowrap">
            <Badge variant="light" color="grape" tt="none" maw={160}>
              {summary}
            </Badge>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              onClick={toggle}
              aria-label={opened ? 'Згорнути мітки' : 'Показати всі мітки'}
              aria-expanded={opened}
            >
              {opened ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
            </ActionIcon>
          </Group>
        ) : (
          <Text size="sm" c="dimmed">
            {NO_UTM_LABEL}
          </Text>
        )}
      </Group>
      {hasUtm(record) && (
        <Collapse in={opened}>
          <div style={{ paddingTop: 'var(--mantine-spacing-sm)' }}>
            {/* Права колонка картки вузька — по одній мітці в рядок */}
            <UtmDetails record={record} cols={1} />
          </div>
        </Collapse>
      )}
    </Card>
  );
}
