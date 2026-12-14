import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Breadcrumbs,
  Button,
  Card,
  Checkbox,
  Grid,
  Group,
  Loader,
  Modal,
  NumberInput,
  Paper,
  Select,
  Stack,
  Switch,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useForm } from '@mantine/form';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IconArrowLeft, IconPencil, IconPhoneCall, IconPlus, IconUserCheck } from '@tabler/icons-react';
import { Link, useParams } from '@tanstack/react-router';
import { useContextMenu } from 'mantine-contextmenu';
import { useState } from 'react';
import { CLIENT_STATUS_CODE, TaxSystem } from 'shared';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState, ErrorState } from '../../components/EmptyState';
import { ApiRequestError, api } from '../../lib/api';
import { CLIENT_TYPE_LABELS, TAX_SYSTEM_LABELS, formatDate, formatRelative } from '../../lib/format';
import { useCan, useMe } from '../auth/useAuth';
import { ActivityFeed } from '../activity/ActivityFeed';
import { UtmCard } from './utm';
import { CommentsPanel } from '../comments/CommentsPanel';
import { FilesPanel } from '../files/FilesPanel';
import { ActionMenu } from '../registry/ActionMenu';
import { toMenuItems } from '../registry/toMenuItems';
import { useCompleteTask, useCreateTask, useTasks } from '../tasks/api';
import { useTaskActions } from '../tasks/actions';
import { openCompleteTaskModal } from '../tasks/TaskModals';
import { TASK_TYPE_LABELS, TaskItem } from '../tasks/types';
import { ClientCard, ContactRef } from './types';

// Поля блока «Для тарифу» (FR-2.0.5) — чек-лист при переході в «Клієнт» перевіряє саме їх.
const TARIFF_FIELDS: Array<{ key: keyof ClientCard; label: string }> = [
  { key: 'taxSystem', label: 'Система оподаткування' },
  { key: 'documentsPerMonth', label: 'Документів на місяць' },
  { key: 'employeeCount', label: 'Кількість працівників' },
];

export function ClientCardPage() {
  const { clientId } = useParams({ from: '/clients/$clientId' });
  const { data: me } = useMe();
  const can = useCan(me);
  const qc = useQueryClient();
  const [editOpened, editHandlers] = useDisclosure(false);
  const [statusOpened, statusHandlers] = useDisclosure(false);
  const [contactLogOpened, contactLogHandlers] = useDisclosure(false);

  const query = useQuery({
    queryKey: ['clients', clientId],
    queryFn: () => api.get<ClientCard>(`/clients/${clientId}`),
  });

  const claim = useMutation({
    mutationFn: () => api.post(`/clients/${clientId}/claim`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['clients', clientId] });
      notifications.show({ message: 'Клієнта взято в роботу', color: 'green' });
    },
  });

  if (query.isLoading) {
    return (
      <Group justify="center" py="xl">
        <Loader />
      </Group>
    );
  }

  if (query.isError) {
    const e = query.error;
    if (e instanceof ApiRequestError && e.status === 404) {
      return (
        <EmptyState
          title="Клієнта не знайдено"
          description="Можливо, його видалили або посилання застаріле"
          action={
            <Button component={Link} to="/leads" variant="light">
              До списку
            </Button>
          }
        />
      );
    }
    return (
      <ErrorState
        message={e instanceof ApiRequestError ? e.message : 'Не вдалося завантажити картку'}
        requestId={e instanceof ApiRequestError ? e.requestId : undefined}
        onRetry={() => query.refetch()}
      />
    );
  }

  const client = query.data!;
  const primary = client.assignees.find((a) => a.role === 'PRIMARY');
  const isMine = primary?.user.id === me?.id;
  const missingTariff = TARIFF_FIELDS.filter((f) => client[f.key] === null || client[f.key] === undefined);
  // Картка спільна — «назад» веде в розділ за статусом, а не за URL
  const isClient = client.status.code === CLIENT_STATUS_CODE;
  const listTo = isClient ? '/clients' : '/leads';

  return (
    <>
      {/* Не завжди зрозуміло, чи ти зараз на клієнті чи на задачі (feedback 27.08.2026) */}
      <Breadcrumbs mb="xs">
        <Anchor component={Link} to={listTo} size="sm" c="dimmed">
          {isClient ? 'Клієнти' : 'Ліди'}
        </Anchor>
        <Text size="sm" c="dimmed">
          {client.displayName}
        </Text>
      </Breadcrumbs>

      <PageHeader
        title={client.displayName}
        subtitle={`${CLIENT_TYPE_LABELS[client.type] ?? client.type} · у статусі ${formatRelative(client.statusSince)}`}
        actions={
          <Button component={Link} to={listTo} variant="subtle" leftSection={<IconArrowLeft size={16} />}>
            До списку
          </Button>
        }
      />

      <Grid>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Stack>
            <Card withBorder radius="md">
              <Group justify="space-between" mb="sm">
                <Group gap="xs">
                  <Badge color={client.status.color} variant="light" style={{ cursor: 'pointer' }} onClick={statusHandlers.open}>
                    {client.status.label}
                  </Badge>
                  {client.needsQualification && (
                    <Badge color="orange" variant="outline">
                      ⚠ уточнити назву
                    </Badge>
                  )}
                </Group>
                <Group gap="xs">
                  {!isMine && can('client:assign') && (
                    <Button
                      size="xs"
                      variant="light"
                      leftSection={<IconUserCheck size={14} />}
                      loading={claim.isPending}
                      onClick={() => claim.mutate()}
                    >
                      Взяти в роботу
                    </Button>
                  )}
                  <Button size="xs" variant="light" leftSection={<IconPhoneCall size={14} />} onClick={contactLogHandlers.open}>
                    Зафіксувати контакт
                  </Button>
                  {can('client:update') && (
                    <Button size="xs" variant="default" onClick={editHandlers.open}>
                      Редагувати
                    </Button>
                  )}
                </Group>
              </Group>
              <Grid>
                <Field label="Юридична назва" value={client.legalName} />
                <Field label="ЄДРПОУ / РНОКПП" value={client.edrpou ?? client.rnokpp} />
                <Field label="Джерело" value={client.source?.label} />
                <Field
                  label="Відповідальний"
                  value={primary?.user.fullName}
                  warn={!primary}
                  warnLabel="Нерозподілений"
                />
                <Field label="Юридична адреса" value={client.legalAddress} />
                <Field label="Фактична адреса" value={client.actualAddress} />
                <Field label="Дата створення" value={formatDate(client.createdAt)} />
              </Grid>
              {client.notes && (
                <Text size="sm" mt="sm" c="dimmed">
                  {client.notes}
                </Text>
              )}
            </Card>

            <Tabs defaultValue="activity">
              <Tabs.List>
                <Tabs.Tab value="activity">Активність</Tabs.Tab>
                <Tabs.Tab value="comments">Коментарі</Tabs.Tab>
                <Tabs.Tab value="contacts">Контактні особи</Tabs.Tab>
                <Tabs.Tab value="tasks">Задачі</Tabs.Tab>
                <Tabs.Tab value="files">Документи</Tabs.Tab>
              </Tabs.List>

              <Tabs.Panel value="activity" pt="md">
                <ActivityFeed clientId={clientId} />
              </Tabs.Panel>

              <Tabs.Panel value="comments" pt="md">
                <CommentsPanel scope={{ clientId }} target={{ entityType: 'client', entityId: clientId }} />
              </Tabs.Panel>

              <Tabs.Panel value="contacts" pt="md">
                <ContactsPanel client={client} />
              </Tabs.Panel>

              <Tabs.Panel value="tasks" pt="md">
                <ClientTasksPanel clientId={clientId} />
              </Tabs.Panel>

              <Tabs.Panel value="files" pt="md">
                <FilesPanel scope={{ clientId }} />
              </Tabs.Panel>
            </Tabs>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 4 }}>
          <Stack>
            <Card withBorder radius="md">
              <Group justify="space-between" mb="sm">
                <Title order={5}>Для тарифу</Title>
                {missingTariff.length > 0 && (
                  <Badge size="sm" color="yellow" variant="light">
                    не заповнено: {missingTariff.length}
                  </Badge>
                )}
              </Group>
              <Stack gap="xs">
                <Text size="sm">
                  Система: {client.taxSystem ? TAX_SYSTEM_LABELS[client.taxSystem as TaxSystem] : '—'}
                </Text>
                <Text size="sm">Платник ПДВ: {client.isVatPayer ? 'так' : 'ні'}</Text>
                <Text size="sm">Документів на місяць: {client.documentsPerMonth ?? '—'}</Text>
                <Text size="sm">Працівників: {client.employeeCount ?? '—'}</Text>
                <Text size="sm">Дія.City: {client.isDiiaCity ? 'так' : 'ні'}</Text>
              </Stack>
            </Card>

            <Card withBorder radius="md">
              <Title order={5} mb="sm">
                Договір
              </Title>
              <Stack gap="xs">
                <Text size="sm">
                  {client.contractNo ? `№ ${client.contractNo}` : 'Договір ще не укладено'}
                  {client.contractDate ? ` від ${new Date(client.contractDate).toLocaleDateString('uk-UA')}` : ''}
                </Text>
                <Text size="sm">Абонплата: {client.monthlyFee ? `${client.monthlyFee} ₴` : '—'}</Text>
              </Stack>
            </Card>

            {/* Мітки реклами (first touch) — згорнуті, бо потрібні рідко */}
            <UtmCard record={client} />
          </Stack>
        </Grid.Col>
      </Grid>

      {editOpened && <EditClientModal client={client} onClose={editHandlers.close} />}
      {statusOpened && <ChangeStatusModal client={client} onClose={statusHandlers.close} />}
      {contactLogOpened && <ContactLogModal clientId={clientId} onClose={contactLogHandlers.close} />}
    </>
  );
}

function Field({
  label,
  value,
  warn,
  warnLabel,
}: {
  label: string;
  value?: string | null;
  warn?: boolean;
  warnLabel?: string;
}) {
  return (
    <Grid.Col span={6}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" c={warn ? 'orange' : undefined}>
        {warn ? (warnLabel ?? '—') : (value ?? '—')}
      </Text>
    </Grid.Col>
  );
}

/** Задачі клієнта (FR-3.4) — той самий реєстр дій, що й на загальному екрані «Задачі». */
function ClientTasksPanel({ clientId }: { clientId: string }) {
  const { data: me } = useMe();
  const { showContextMenu } = useContextMenu();
  const actions = useTaskActions();
  const complete = useCompleteTask();
  const createTask = useCreateTask();
  const [quickTitle, setQuickTitle] = useState('');

  const query = useTasks({ clientId, status: 'OPEN,IN_PROGRESS' });

  return (
    <Stack gap="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const title = quickTitle.trim();
          if (!title) return;
          createTask.mutate({ title, clientId }, { onSuccess: () => setQuickTitle('') });
        }}
      >
        <TextInput
          placeholder="Що зробити?"
          leftSection={<IconPlus size={14} />}
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.currentTarget.value)}
          disabled={createTask.isPending}
        />
      </form>

      {query.isLoading ? (
        <Group justify="center" py="md">
          <Loader size="sm" />
        </Group>
      ) : !query.data || query.data.items.length === 0 ? (
        <EmptyState title="Відкритих задач немає" description="Поставте задачу вище або через кнопку «+ Задача»" />
      ) : (
        <Paper withBorder radius="md">
          {query.data.items.map((task: TaskItem, index) => {
            const ctx = { user: me!, record: task };
            return (
              <Group
                key={task.id}
                p="sm"
                justify="space-between"
                wrap="nowrap"
                style={{ borderTop: index === 0 ? undefined : '1px solid var(--mantine-color-gray-2)' }}
                onContextMenu={(e) => {
                  if (!me || e.shiftKey || window.getSelection()?.toString()) return;
                  e.preventDefault();
                  showContextMenu(toMenuItems(actions, ctx))(e);
                }}
              >
                <Group gap="sm" wrap="nowrap">
                  <Checkbox
                    aria-label={`Завершити «${task.title}»`}
                    checked={false}
                    // Той самий openCompleteTaskModal, що й у ПКМ-меню (features/tasks/actions.ts):
                    // для решти типів форма опційна, а не пропущена мовчки
                    onChange={() => openCompleteTaskModal(task.type, (result) => complete.mutate({ id: task.id, result }))}
                  />
                  <Text size="sm">{task.title}</Text>
                </Group>
                <Group gap="xs" wrap="nowrap">
                  <Text size="xs" c="dimmed">
                    {task.dueAt ? formatRelative(task.dueAt) : ''}
                  </Text>
                  <Badge size="sm" variant="light">
                    {TASK_TYPE_LABELS[task.type]}
                  </Badge>
                  <Text size="xs" c={task.assignee ? 'dimmed' : 'orange'}>
                    {task.assignee?.fullName ?? 'Нерозподілена'}
                  </Text>
                  {me && <ActionMenu actions={actions} ctx={ctx} />}
                </Group>
              </Group>
            );
          })}
        </Paper>
      )}
    </Stack>
  );
}

/** ContactDto.email — @IsOptional() пропускає лише null/undefined, а не '':
 * порожній рядок з незаповненого текстового поля форми долетів би до
 * @IsEmail() і впав би 400-ю. Незаповнені поля тому не шлються зовсім, а не
 * шлються порожніми (баг, знайдений 27.08.2026 при додаванні редагування). */
function cleanContactValues<T extends Record<string, unknown>>(values: T): Partial<T> {
  const cleaned: Partial<T> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== '') (cleaned as Record<string, unknown>)[key] = value;
  }
  return cleaned;
}

/** Контактні особи клієнта (FR-2.2.х) — перегляд, додавання і (27.08.2026,
 * backlog) редагування/видалення через модалку по кліку на олівець. Раніше
 * редагування не було зовсім — на реальному ліді з сайту це не дозволяло
 * виправити ПІБ, яке форма сайту пише лише в Client.displayName. */
function ContactsPanel({ client }: { client: ClientCard }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const can = useCan(me);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ContactRef | null>(null);
  const form = useForm({ initialValues: { fullName: '', position: '', phone: '', email: '', messenger: '' } });

  const addContact = useMutation({
    mutationFn: (values: typeof form.values) => api.post(`/clients/${client.id}/contacts`, cleanContactValues(values)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['clients', client.id] });
      form.reset();
      setAdding(false);
    },
  });

  return (
    <Stack>
      {client.contacts.length === 0 && !adding && (
        <EmptyState title="Контактних осіб ще немає" description="Додайте директора чи бухгалтера клієнта" />
      )}
      {client.contacts.map((c) => (
        <Paper key={c.id} withBorder p="sm" radius="md">
          <Group justify="space-between" wrap="nowrap">
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Group gap={6}>
                <Text size="sm" fw={500}>
                  {c.fullName ?? '—'}
                </Text>
                {c.isPrimary && <Badge size="xs">основний</Badge>}
              </Group>
              <Text size="xs" c="dimmed">
                {c.position}
              </Text>
            </Stack>
            <Group gap="xs" wrap="nowrap">
              <Text size="sm">{c.phone ?? c.email ?? '—'}</Text>
              {can('client:update') && (
                <ActionIcon variant="subtle" color="gray" onClick={() => setEditing(c)}>
                  <IconPencil size={16} />
                </ActionIcon>
              )}
            </Group>
          </Group>
        </Paper>
      ))}

      {editing && <EditContactModal clientId={client.id} contact={editing} onClose={() => setEditing(null)} />}

      {adding ? (
        <Paper withBorder p="sm" radius="md">
          <form
            onSubmit={form.onSubmit((v) => {
              if (!v.fullName && !v.phone && !v.email) return;
              addContact.mutate(v);
            })}
          >
            <Stack gap="xs">
              <TextInput label="ПІБ" {...form.getInputProps('fullName')} />
              <TextInput label="Посада" {...form.getInputProps('position')} />
              <TextInput label="Телефон" {...form.getInputProps('phone')} />
              <TextInput label="Email" {...form.getInputProps('email')} />
              <TextInput label="Месенджер" {...form.getInputProps('messenger')} />
              <Group>
                <Button type="submit" size="xs" loading={addContact.isPending}>
                  Зберегти
                </Button>
                <Button size="xs" variant="subtle" onClick={() => setAdding(false)}>
                  Скасувати
                </Button>
              </Group>
            </Stack>
          </form>
        </Paper>
      ) : (
        <Button variant="light" onClick={() => setAdding(true)}>
          Додати контактну особу
        </Button>
      )}
    </Stack>
  );
}

/** Той самий набір полів, що й форма додавання (ContactDto) — редагування і
 * видалення (з підтвердженням) в одній модалці, без окремого PATCH-конкурентності:
 * бекенд (`updateContact`) її не вимагає, на відміну від картки клієнта/задачі. */
function EditContactModal({
  clientId,
  contact,
  onClose,
}: {
  clientId: string;
  contact: ContactRef;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const form = useForm({
    initialValues: {
      fullName: contact.fullName ?? '',
      position: contact.position ?? '',
      phone: contact.phone ?? '',
      email: contact.email ?? '',
      messenger: contact.messenger ?? '',
      isPrimary: contact.isPrimary,
    },
  });

  const invalidate = () => void qc.invalidateQueries({ queryKey: ['clients', clientId] });

  const save = useMutation({
    mutationFn: (values: typeof form.values) =>
      api.patch(`/clients/${clientId}/contacts/${contact.id}`, cleanContactValues(values)),
    onSuccess: () => {
      invalidate();
      onClose();
    },
    onError: (e) => setError(e instanceof ApiRequestError ? e.message : 'Помилка'),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/clients/${clientId}/contacts/${contact.id}`),
    onSuccess: () => {
      invalidate();
      onClose();
    },
    onError: (e) =>
      notifications.show({ color: 'red', message: e instanceof ApiRequestError ? e.message : 'Не вдалося видалити' }),
  });

  const confirmDelete = () =>
    modals.openConfirmModal({
      title: 'Видалити контактну особу?',
      children: `«${contact.fullName ?? 'без ПІБ'}» зникне з картки клієнта — дію не можна скасувати.`,
      labels: { confirm: 'Видалити', cancel: 'Відміна' },
      confirmProps: { color: 'red' },
      onConfirm: () => remove.mutate(),
    });

  return (
    <Modal opened onClose={onClose} title="Контактна особа">
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <TextInput label="ПІБ" {...form.getInputProps('fullName')} />
          <TextInput label="Посада" {...form.getInputProps('position')} />
          <TextInput label="Телефон" {...form.getInputProps('phone')} />
          <TextInput label="Email" {...form.getInputProps('email')} />
          <TextInput label="Месенджер" {...form.getInputProps('messenger')} />
          <Checkbox
            label="Основний контакт"
            checked={form.values.isPrimary}
            onChange={(e) => form.setFieldValue('isPrimary', e.currentTarget.checked)}
          />
          <Group justify="space-between">
            <Button color="red" variant="subtle" loading={remove.isPending} onClick={confirmDelete}>
              Видалити
            </Button>
            <Button type="submit" loading={save.isPending}>
              Зберегти
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function EditClientModal({ client, onClose }: { client: ClientCard; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const form = useForm({
    initialValues: {
      displayName: client.displayName,
      legalName: client.legalName ?? '',
      edrpou: client.edrpou ?? '',
      rnokpp: client.rnokpp ?? '',
      legalAddress: client.legalAddress ?? '',
      actualAddress: client.actualAddress ?? '',
      taxSystem: client.taxSystem ?? '',
      isVatPayer: client.isVatPayer,
      employeeCount: client.employeeCount ?? undefined,
      documentsPerMonth: client.documentsPerMonth ?? undefined,
      isDiiaCity: client.isDiiaCity,
      monthlyFee: typeof client.monthlyFee === 'string' ? Number(client.monthlyFee) : (client.monthlyFee ?? undefined),
      contractNo: client.contractNo ?? '',
      notes: client.notes ?? '',
      sourceId: client.source?.id ?? '',
    },
  });

  const sources = useQuery({
    queryKey: ['dictionaries', 'lead-sources'],
    queryFn: () => api.get<Array<{ id: string; label: string }>>('/dictionaries/lead-sources'),
  });
  // Довідник віддає лише активні — поточне (можливо деактивоване) джерело
  // додаємо вручну, щоб Select його показав, а не порожнє поле.
  const sourceOptions = (sources.data ?? []).map((s) => ({ value: s.id, label: s.label }));
  if (client.source?.id && !sourceOptions.some((o) => o.value === client.source?.id)) {
    sourceOptions.push({ value: client.source.id, label: client.source.label });
  }

  const mutation = useMutation({
    mutationFn: (values: typeof form.values) =>
      api.patch(`/clients/${client.id}`, {
        ...values,
        edrpou: values.edrpou || undefined,
        rnokpp: values.rnokpp || undefined,
        taxSystem: values.taxSystem || undefined,
        sourceId: values.sourceId || undefined,
        updatedAt: client.updatedAt,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['clients', client.id] });
      void qc.invalidateQueries({ queryKey: ['clients'] });
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiRequestError && e.status === 409) {
        setError('Дані змінено іншим користувачем. Закрийте форму і відкрийте картку заново.');
      } else {
        setError(e instanceof ApiRequestError ? e.message : 'Помилка');
      }
    },
  });

  return (
    <Modal opened onClose={onClose} title="Редагування картки" size="lg">
      <form onSubmit={form.onSubmit((v) => mutation.mutate(v))}>
        <Stack>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <TextInput label="Назва" {...form.getInputProps('displayName')} />
          <TextInput label="Юридична назва" {...form.getInputProps('legalName')} />
          <Select label="Джерело" data={sourceOptions} allowDeselect={false} {...form.getInputProps('sourceId')} />
          <Group grow>
            <TextInput label="ЄДРПОУ" {...form.getInputProps('edrpou')} />
            <TextInput label="РНОКПП" {...form.getInputProps('rnokpp')} />
          </Group>
          <TextInput label="Юридична адреса" {...form.getInputProps('legalAddress')} />
          <TextInput label="Фактична адреса" {...form.getInputProps('actualAddress')} />

          <Title order={6} mt="sm">
            Для тарифу
          </Title>
          <Select
            label="Система оподаткування"
            data={Object.entries(TAX_SYSTEM_LABELS).map(([value, label]) => ({ value, label }))}
            clearable
            {...form.getInputProps('taxSystem')}
          />
          <Switch label="Платник ПДВ" checked={form.values.isVatPayer} onChange={(e) => form.setFieldValue('isVatPayer', e.currentTarget.checked)} />
          <Group grow>
            <NumberInput label="Працівників" min={0} {...form.getInputProps('employeeCount')} />
            <NumberInput label="Документів на місяць" min={0} {...form.getInputProps('documentsPerMonth')} />
          </Group>
          <Switch label="Дія.City" checked={form.values.isDiiaCity} onChange={(e) => form.setFieldValue('isDiiaCity', e.currentTarget.checked)} />

          <Title order={6} mt="sm">
            Договір
          </Title>
          <Group grow>
            <TextInput label="Номер договору" {...form.getInputProps('contractNo')} />
            <NumberInput label="Абонплата, ₴" min={0} {...form.getInputProps('monthlyFee')} />
          </Group>

          <Textarea label="Нотатки" autosize minRows={2} {...form.getInputProps('notes')} />

          <Button type="submit" loading={mutation.isPending}>
            Зберегти
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

function ChangeStatusModal({ client, onClose }: { client: ClientCard; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [statusId, setStatusId] = useState<string | null>(null);
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [comment, setComment] = useState('');

  const statuses = useQuery({
    queryKey: ['dictionaries', 'statuses'],
    queryFn: () => api.get<Array<{ id: string; code: string; label: string; requiresReason: boolean }>>('/dictionaries/statuses'),
  });
  const reasons = useQuery({
    queryKey: ['dictionaries', 'lost-reasons'],
    queryFn: () => api.get<Array<{ id: string; label: string }>>('/dictionaries/lost-reasons'),
    enabled: statuses.data?.find((s) => s.id === statusId)?.requiresReason,
  });

  const target = statuses.data?.find((s) => s.id === statusId);
  const missingTariff = target?.code === CLIENT_STATUS_CODE ? TARIFF_FIELDS.filter((f) => !client[f.key]) : [];

  const mutation = useMutation({
    mutationFn: () => api.post(`/clients/${client.id}/status`, { statusId, reasonId: reasonId ?? undefined, comment: comment || undefined }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['clients', client.id] });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiRequestError ? e.message : 'Помилка'),
  });

  return (
    <Modal opened onClose={onClose} title="Зміна статусу">
      <Stack>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Select
          label="Новий статус"
          data={statuses.data?.map((s) => ({ value: s.id, label: s.label })) ?? []}
          value={statusId}
          onChange={setStatusId}
        />
        {target?.requiresReason && (
          <Select
            label="Причина"
            data={reasons.data?.map((r) => ({ value: r.id, label: r.label })) ?? []}
            value={reasonId}
            onChange={setReasonId}
          />
        )}
        {missingTariff.length > 0 && (
          // FR-2.0.5: неблокирующее напоминание перед закриттям угоди
          <Alert color="yellow" variant="light" title="Не заповнено для тарифу">
            {missingTariff.map((f) => f.label).join(', ')}
          </Alert>
        )}
        <Textarea label="Коментар" value={comment} onChange={(e) => setComment(e.currentTarget.value)} autosize minRows={2} />
        <Button
          onClick={() => mutation.mutate()}
          loading={mutation.isPending}
          disabled={!statusId || (target?.requiresReason && !reasonId)}
        >
          Зберегти
        </Button>
      </Stack>
    </Modal>
  );
}

function ContactLogModal({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [result, setResult] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => api.post(`/clients/${clientId}/contact-log`, { result }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['clients', clientId, 'activity'] });
      onClose();
    },
    onError: (e) => setError(e instanceof ApiRequestError ? e.message : 'Помилка'),
  });

  return (
    <Modal opened onClose={onClose} title="Зафіксувати контакт">
      <Stack>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Textarea
          label="Результат розмови"
          placeholder="Домовились про КП до п'ятниці"
          value={result}
          onChange={(e) => setResult(e.currentTarget.value)}
          autosize
          minRows={3}
          data-autofocus
        />
        <Button onClick={() => mutation.mutate()} loading={mutation.isPending} disabled={!result.trim()}>
          Зберегти
        </Button>
      </Stack>
    </Modal>
  );
}
