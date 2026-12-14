import {
  Alert,
  Badge,
  Button,
  Drawer,
  Group,
  Menu,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { useForm } from '@mantine/form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IconAlertTriangle, IconChevronDown, IconDownload, IconPlus, IconSearch } from '@tabler/icons-react';
import { useNavigate } from '@tanstack/react-router';
import { DataTable, useDataTableColumns, type DataTableColumn } from 'mantine-datatable';
import { useContextMenu } from 'mantine-contextmenu';
import { useEffect, useState } from 'react';
import { ClientSegment, Paginated, isViewer } from 'shared';
import { ApiRequestError, api } from '../../lib/api';
import { TAX_SYSTEM_LABELS, formatDate, formatRelative } from '../../lib/format';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState, ErrorState } from '../../components/EmptyState';
import { useCan, useMe } from '../auth/useAuth';
import { exportClientsUrl } from '../export/exportUrl';
import { ActionMenu, renderMenuItems } from '../registry/ActionMenu';
import { toMenuItems } from '../registry/toMenuItems';
import { Action, Ctx } from '../registry/types';
import { useClientActions } from './actions';
import { ClientListItem, DuplicateMatch } from './types';
import { UtmCell, UtmColumnsMenu, UtmDetails, utmColumns } from './utm';

type Tab = 'mine' | 'leadsOnly' | 'inWork' | 'pool' | 'all' | 'archived';

// Фиксированные чипы вместо конструктора фильтров (FR-2.11, FR-2.11.1).
// «Прострочені» приєднається в фазі 2 разом з рештою фільтрів FR-2.11.
function tabToQuery(tab: Tab, meId?: string): string {
  switch (tab) {
    case 'mine':
      return meId ? `&assigneeId=${meId}` : '';
    case 'leadsOnly':
      // «Ліди» — усе, крім статусу «Клієнт» (рішення 12.12.2026)
      return '&excludeClients=true';
    case 'inWork':
      return '&stage=IN_WORK';
    case 'pool':
      return '&assigneeId=none';
    case 'all':
      return '';
    case 'archived':
      // FR-8.1 «Відновити»: сервер сам відмовить не-ADMIN 403-ю (client:delete)
      return '&deleted=true';
  }
}

const PAGE_SIZE = 25;

export function ClientsPage({ segment }: { segment: ClientSegment }) {
  const isLeads = segment === 'leads';
  const navigate = useNavigate();
  const { data: me } = useMe();
  const can = useCan(me);
  // VIEWER («Перегляд», 13.12.2026): лише список — без картки, меню дій і виділення
  const readOnly = me ? isViewer(me.role) : false;
  const { showContextMenu } = useContextMenu();
  const actions = useClientActions();
  const [createOpened, createHandlers] = useDisclosure(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch] = useDebouncedValue(search, 300);
  const [tab, setTabState] = useState<Tab>('all'); // «Усі» — вкладка за замовчуванням (беклог 28.08.2026)
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<ClientListItem[]>([]);
  // Рядки з розгорнутими мітками реклами (шеврон у колонці «Реклама»)
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const toggleExpanded = (id: string) =>
    setExpandedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const setTab = (v: Tab) => {
    setTabState(v);
    setPage(1);
  };

  // Виділення прив'язане до конкретного зрізу списку — зміна вкладки, сторінки
  // чи пошуку його знецінює (FR-8.3 працює лише в межах видимого результату).
  useEffect(() => {
    setSelection([]);
  }, [tab, page, debouncedSearch]);

  const poolCount = useQuery({
    // Лічильник у чипі «Нерозподілені» — в межах свого сегмента (бейдж у меню — загальний)
    queryKey: ['clients', 'pool-count', segment],
    queryFn: () => api.get<Paginated<ClientListItem>>(`/clients?assigneeId=none&segment=${segment}&limit=1`),
    select: (r) => r.total,
    enabled: !readOnly, // у VIEWER вкладки «Нерозподілені» немає
  });

  const query = useQuery({
    queryKey: ['clients', segment, tab, debouncedSearch, page, me?.id],
    queryFn: () =>
      api.get<Paginated<ClientListItem>>(
        `/clients?limit=${PAGE_SIZE}&page=${page}&segment=${segment}${tabToQuery(tab, me?.id)}${debouncedSearch ? `&q=${encodeURIComponent(debouncedSearch)}` : ''}`,
      ),
    enabled: tab !== 'mine' || Boolean(me?.id),
    placeholderData: (prev) => prev,
  });

  const allColumns: DataTableColumn<ClientListItem>[] = [
    {
      accessor: 'displayName',
      title: 'Клієнт',
      render: (c) => (
        <Stack gap={0}>
          <Group gap={6} wrap="nowrap">
            <Text size="sm" fw={500}>
              {c.displayName}
            </Text>
            {c.needsQualification && <IconAlertTriangle size={14} color="var(--mantine-color-orange-6)" />}
          </Group>
          <Text size="xs" c="dimmed">
            {c.contacts[0]?.phone ?? c.contacts[0]?.email ?? '—'}
          </Text>
        </Stack>
      ),
    },
    {
      accessor: 'status',
      title: 'Статус',
      render: (c) => (
        <Badge color={c.status.color} variant="light">
          {c.status.label}
        </Badge>
      ),
    },
    {
      accessor: 'taxSystem',
      title: 'Система',
      render: (c) => (
        <Text size="sm">
          {c.taxSystem ? TAX_SYSTEM_LABELS[c.taxSystem as keyof typeof TAX_SYSTEM_LABELS] : '—'}
          {c.isVatPayer ? ', платник ПДВ' : ''}
        </Text>
      ),
    },
    {
      // «Джерело» замість «Відповідальний» (рішення 12.12.2026, для маркетологів);
      // нерозподілених і далі видно у вкладці «Нерозподілені»
      accessor: 'source',
      title: 'Джерело',
      render: (c) => (
        <Text size="sm" c={c.source ? undefined : 'dimmed'}>
          {c.source?.label ?? '—'}
        </Text>
      ),
    },
    // Мітки реклами — лише в «Лідах» (рішення 14.12.2026): одна компактна
    // колонка, усі 9 полів — у розгорнутому рядку або окремими колонками
    ...(isLeads
      ? ([
          {
            accessor: 'utm',
            title: 'Реклама',
            render: (c) => (
              <UtmCell record={c} expanded={expandedIds.includes(c.id)} onToggle={() => toggleExpanded(c.id)} />
            ),
          },
          ...utmColumns<ClientListItem>(),
        ] satisfies DataTableColumn<ClientListItem>[])
      : []),
    {
      // Дата потрапляння в CRM замість «Активність» (беклог 26.10.2026);
      // lastActivityAt лишається для алертів FR-5.2.1, просто не в таблиці
      accessor: 'createdAt',
      title: 'Дата створення',
      render: (c) => (
        <Text size="sm" c="dimmed">
          {formatDate(c.createdAt)}
        </Text>
      ),
    },
    {
      accessor: 'actions',
      title: '',
      width: 44,
      render: (c) => (me ? <ActionMenu actions={actions} ctx={{ user: me, record: c }} /> : null),
    },
  ];
  // VIEWER: без колонки «⋮» — дій над записом у нього немає
  const columns = readOnly ? allColumns.filter((col) => col.accessor !== 'actions') : allColumns;
  // Видимість окремих колонок міток — в localStorage, своя для кожного браузера
  const columnsKey = isLeads ? 'leads-table-columns' : undefined;
  const { effectiveColumns, columnsToggle, setColumnsToggle, resetColumnsToggle } = useDataTableColumns<ClientListItem>({
    key: columnsKey,
    columns,
  });

  return (
    <>
      <PageHeader
        title={isLeads ? 'Ліди' : 'Клієнти'}
        actions={
          <>
            {/* Право export:run — лише ADMIN (рішення 01.09.2026). «Архів» без кнопки:
                deleted-фільтр не підтримує ExportClientsQueryDto на бекенді. */}
            {/* На «Клієнтах» експорт поки не потрібен (беклог 26.10.2026) */}
            {isLeads && can('export:run') && tab !== 'archived' && (
              <Button
                component="a"
                href={exportClientsUrl({
                  q: debouncedSearch || undefined,
                  assigneeId: tab === 'mine' ? me?.id : tab === 'pool' ? 'none' : undefined,
                  stage: tab === 'inWork' ? 'IN_WORK' : undefined,
                  segment,
                  excludeClients: tab === 'leadsOnly' ? 'true' : undefined,
                })}
                target="_blank"
                rel="noopener"
                variant="default"
                leftSection={<IconDownload size={16} />}
              >
                Експорт
              </Button>
            )}
            {/* Новий запис завжди лід — створюється лише з «Лідів» */}
            {isLeads && can('client:create') && (
              <Button leftSection={<IconPlus size={16} />} onClick={createHandlers.open}>
                Новий лід
              </Button>
            )}
          </>
        }
      />

      <Stack gap="sm">
        <Group>
          <TextInput
            leftSection={<IconSearch size={16} />}
            placeholder="Пошук за назвою, телефоном, ЄДРПОУ/РНОКПП"
            value={search}
            onChange={(e) => {
              setSearch(e.currentTarget.value);
              setPage(1);
            }}
            w={360}
          />
          {isLeads && (
            <UtmColumnsMenu
              columnsToggle={columnsToggle}
              setColumnsToggle={setColumnsToggle}
              onReset={resetColumnsToggle}
            />
          )}
        </Group>

        <Group gap="xs">
          {(
            [
              ['all', 'Усі'],
              // «Ліди» (без клієнтів) — лише в розділі «Ліди», де «Усі» включає й клієнтів
              ...(isLeads ? ([['leadsOnly', 'Ліди']] as const) : []),
              // «Мої» у VIEWER завжди порожні — він не буває відповідальним
              ...(readOnly ? [] : ([['mine', 'Мої']] as const)),
              // «Ліди в роботі» (stage IN_WORK) серед клієнтів завжди порожні
              ...(isLeads ? ([['inWork', 'Ліди в роботі']] as const) : []),
              // Пул — робочий інструмент менеджерів («Взяти в роботу»), VIEWER не потрібен
              ...(readOnly ? [] : ([['pool', 'Нерозподілені']] as const)),
              // FR-8.1 «Відновити» — архів бачить лише той, хто може відновлювати
              ...(me?.role === 'ADMIN' ? ([['archived', 'Архів']] as const) : []),
            ] as const
          ).map(([value, label]) => (
            <Button key={value} size="xs" variant={tab === value ? 'filled' : 'default'} onClick={() => setTab(value)}>
              {label}
              {value === 'pool' && poolCount.data ? (
                <Badge ml={6} size="xs" circle color="orange">
                  {poolCount.data}
                </Badge>
              ) : null}
            </Button>
          ))}
        </Group>

        {query.isError ? (
          <ErrorState
            message={query.error instanceof ApiRequestError ? query.error.message : 'Не вдалося завантажити список'}
            requestId={query.error instanceof ApiRequestError ? query.error.requestId : undefined}
            onRetry={() => query.refetch()}
          />
        ) : !query.isLoading && query.data && query.data.items.length === 0 ? (
          <EmptyState
            title={
              debouncedSearch ? 'Нічого не знайдено' : tab === 'pool' ? 'Пул порожній' : tab === 'archived' ? 'Архів порожній' : isLeads ? 'Лідів поки немає' : 'Клієнтів поки немає'
            }
            description={
              debouncedSearch
                ? 'Спробуйте інший запит — пошук працює за назвою, телефоном, ЄДРПОУ/РНОКПП'
                : tab === 'pool'
                  ? 'Усі заявки розібрані — це нормальний стан'
                  : tab === 'archived'
                    ? 'Архівованих клієнтів немає — це нормальний стан'
                    : isLeads
                      ? 'Заведіть першого ліда кнопкою вище'
                      : 'Тут з\'являться ліди, переведені в статус «Клієнт»'
            }
            action={
              isLeads && can('client:create') && !debouncedSearch && tab !== 'pool' && tab !== 'archived' ? <Button onClick={createHandlers.open}>Новий лід</Button> : undefined
            }
          />
        ) : (
          <>
            {selection.length > 0 && me && tab !== 'archived' && (
              <BulkToolbar actions={actions} selection={selection} user={me} onClear={() => setSelection([])} />
            )}
            <DataTable<ClientListItem>
              withTableBorder
              borderRadius="md"
              minHeight={200}
              fetching={query.isLoading}
              records={query.data?.items ?? []}
              columns={effectiveColumns}
              storeColumnsKey={columnsKey}
              rowExpansion={
                isLeads
                  ? {
                      trigger: 'never', // лише шевроном: клік по рядку відкриває картку
                      allowMultiple: true,
                      expanded: { recordIds: expandedIds, onRecordIdsChange: setExpandedIds },
                      content: ({ record }) => (
                        <div style={{ padding: 'var(--mantine-spacing-sm) var(--mantine-spacing-md)' }}>
                          <UtmDetails record={record} />
                        </div>
                      ),
                    }
                  : undefined
              }
              highlightOnHover
              page={page}
              onPageChange={setPage}
              totalRecords={query.data?.total ?? 0}
              recordsPerPage={PAGE_SIZE}
              noRecordsText="Немає записів"
              // Архів — лише перегляд і «Відновити» через ПКМ/«⋮», масові дії
              // сюди не мають сенсу (єдина дія над архівом — по одному запису)
              {...(tab !== 'archived' && !readOnly ? { selectedRecords: selection, onSelectedRecordsChange: setSelection } : {})}
              onRowClick={
                tab === 'archived' || readOnly
                  ? undefined
                  : ({ record }) => navigate({ to: '/clients/$clientId', params: { clientId: record.id } })
              }
              onRowContextMenu={({ event, record }) => {
                // FR-8.5: Shift+ПКМ і виділений текст — нативне меню браузера, не наше
                if (!me || readOnly || event.shiftKey || window.getSelection()?.toString()) return;
                event.preventDefault();
                // FR-8.3: ПКМ по вже виділеному рядку — масові дії над усім виділенням;
                // по невиділеному — «клік по невиділеному рядку скидає виділення на нього»
                const isPartOfSelection = selection.length > 1 && selection.some((s) => s.id === record.id);
                if (isPartOfSelection) {
                  showContextMenu(toMenuItems(actions.filter((a) => a.bulk), { user: me, selection }))(event);
                } else {
                  setSelection([]);
                  showContextMenu(toMenuItems(actions, { user: me, record }))(event);
                }
              }}
            />
          </>
        )}
      </Stack>

      <CreateLeadDrawer opened={createOpened} onClose={createHandlers.close} />
    </>
  );
}

/**
 * Тулбар масових дій (FR-2.13, FR-8.3) — видимий дублікат ПКМ по виділенню
 * (FR-8.7), той самий реєстр, відфільтрований по bulk: true (FR-8.4).
 */
function BulkToolbar({
  actions,
  selection,
  user,
  onClear,
}: {
  actions: Action<ClientListItem>[];
  selection: ClientListItem[];
  user: NonNullable<ReturnType<typeof useMe>['data']>;
  onClear: () => void;
}) {
  const ctx: Ctx<ClientListItem> = { user, selection };
  const bulkActions = actions.filter((a) => a.bulk && !a.hidden?.(ctx));

  return (
    <Paper withBorder p="xs" radius="md">
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm" fw={500}>
          Обрано: {selection.length}
        </Text>
        <Group gap="xs" wrap="wrap">
          {bulkActions.map((a) =>
            a.items?.length ? (
              <Menu key={a.id} withinPortal>
                <Menu.Target>
                  <Button size="xs" variant="light" leftSection={a.icon} rightSection={<IconChevronDown size={12} />}>
                    {a.label}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>{renderMenuItems(a.items, ctx)}</Menu.Dropdown>
              </Menu>
            ) : (
              <Button key={a.id} size="xs" variant="light" leftSection={a.icon} onClick={() => void a.run?.(ctx)}>
                {a.label}
              </Button>
            ),
          )}
        </Group>
        <Button size="xs" variant="subtle" onClick={onClear}>
          Зняти виділення
        </Button>
      </Group>
    </Paper>
  );
}

function CreateLeadDrawer({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  const sources = useQuery({
    queryKey: ['dictionaries', 'lead-sources'],
    queryFn: () => api.get<Array<{ id: string; label: string }>>('/dictionaries/lead-sources'),
    enabled: opened,
  });

  const form = useForm({
    initialValues: { displayName: '', phone: '', email: '', sourceId: '' },
    validate: {
      displayName: (v) => (v.trim().length > 0 ? null : "Вкажіть ім'я або назву"),
      sourceId: (v) => (v ? null : 'Оберіть джерело'),
    },
  });

  const [phoneDebounced] = useDebouncedValue(form.values.phone, 400);
  const [emailDebounced] = useDebouncedValue(form.values.email, 400);
  const duplicates = useQuery({
    queryKey: ['clients', 'duplicates', phoneDebounced, emailDebounced],
    queryFn: () =>
      api.get<DuplicateMatch[]>(
        `/clients/duplicates?${phoneDebounced ? `phone=${encodeURIComponent(phoneDebounced)}&` : ''}${
          emailDebounced ? `email=${encodeURIComponent(emailDebounced)}` : ''
        }`,
      ),
    enabled: opened && (phoneDebounced.length >= 5 || emailDebounced.includes('@')),
  });

  const mutation = useMutation({
    mutationFn: (values: typeof form.values) =>
      api.post<{ id: string }>('/clients', {
        displayName: values.displayName,
        phone: values.phone || undefined,
        email: values.email || undefined,
        sourceId: values.sourceId,
      }),
    onSuccess: (client) => {
      void qc.invalidateQueries({ queryKey: ['clients'] });
      form.reset();
      onClose();
      navigate({ to: '/clients/$clientId', params: { clientId: client.id } });
    },
    onError: (e) => setError(e instanceof ApiRequestError ? e.message : 'Помилка'),
  });

  return (
    <Drawer opened={opened} onClose={onClose} position="right" title="Новий лід" size="md">
      <form
        onSubmit={form.onSubmit((v) => {
          if (!v.phone && !v.email) {
            setError('Вкажіть телефон або email');
            return;
          }
          setError(null);
          mutation.mutate(v);
        })}
      >
        <Stack>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <TextInput
            label="Ім'я або назва"
            placeholder='ТОВ «Ромашка» або Петренко Іван'
            data-autofocus
            {...form.getInputProps('displayName')}
          />
          <TextInput label="Телефон" placeholder="+380 67 123 45 67" {...form.getInputProps('phone')} />
          <TextInput label="Email" placeholder="client@example.com" {...form.getInputProps('email')} />
          <Select
            label="Джерело"
            placeholder="Оберіть джерело"
            data={sources.data?.map((s) => ({ value: s.id, label: s.label })) ?? []}
            {...form.getInputProps('sourceId')}
          />

          {duplicates.data && duplicates.data.length > 0 && (
            <Alert color="yellow" variant="light" title="Схожий контакт вже є">
              <Stack gap={6}>
                {duplicates.data.map((d) => (
                  <Text key={d.id} size="sm">
                    {d.displayName} · {d.status.label}
                    {d.primaryAssignee ? ` · веде ${d.primaryAssignee}` : ''}
                    {d.lastActivityAt ? ` · останній контакт ${formatRelative(d.lastActivityAt)}` : ''}
                  </Text>
                ))}
                <Text size="xs" c="dimmed">
                  Це попередження, а не заборона — можна все одно створити нову картку.
                </Text>
              </Stack>
            </Alert>
          )}

          <Button type="submit" loading={mutation.isPending}>
            Створити
          </Button>
        </Stack>
      </form>
    </Drawer>
  );
}
