'use client';
import { Column, Grid, Heading, ListItem, Row, Select, Text } from '@umami/react-zen';
import { useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useMessages } from '@/components/hooks';
import {
  type ActivationBreakdown,
  type ActivationData,
  type ActivationFunnel,
  type ActivationWindow,
  useActivationQuery,
} from '@/components/hooks/queries/useActivationQuery';
import { formatShortTime } from '@/lib/format';

/**
 * Gmoon: the Activation dashboard. New visitors by their first visit and how far they get within the window:
 * visit → wallet → intent → click → activated, by source, by week, how fast, why they did not connect and what
 * they activated with.
 */

const WINDOWS: ActivationWindow[] = [1, 7, 14];

const BREAKDOWNS: { id: ActivationBreakdown; label: string }[] = [
  { id: 'channel', label: 'channel' },
  { id: 'referrer', label: 'referrer' },
  { id: 'utm', label: 'utm' },
  { id: 'referral', label: 'referral' },
  { id: 'device', label: 'device' },
  { id: 'connectSource', label: 'connectSource' },
];

const BLUE = '#3b82f6';
const RED = '#ef4444';

const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
const formatPct = (n: number) => `${n.toFixed(1)}%`;

/** wallet_list → Wallet list: param values read as words. */
const humanize = (value: string) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, ' ') : '';

const formatSeconds = (s: number | null) =>
  s === null ? '-' : formatShortTime(Math.round(s), s >= 86400 ? ['d', 'h'] : ['h', 'm', 's'], ' ');

export function ActivationPage({ websiteId }: { websiteId: string }) {
  const { t, labels } = useMessages();
  const [window, setWindow] = useState<ActivationWindow>(7);
  const [breakdown, setBreakdown] = useState<ActivationBreakdown>('channel');
  const { data, isLoading, isFetching, error } = useActivationQuery(websiteId, window, breakdown);

  return (
    <Column gap>
      <WebsiteControls websiteId={websiteId} allowFilter={false} />
      <Row justifyContent="space-between" alignItems="center" gap="3" wrap="wrap">
        <Heading size="2xl">{t(labels.activation)}</Heading>
        <Row alignItems="center" gap="3">
          <Text color="muted">{t(labels.activationWindow)}</Text>
          <Row role="group" aria-label={t(labels.activationWindow)} gap="1">
            {WINDOWS.map(n => (
              <button
                key={n}
                type="button"
                aria-pressed={n === window}
                onClick={() => setWindow(n)}
                style={{
                  height: 36,
                  minWidth: 52,
                  padding: '0 12px',
                  borderRadius: 8,
                  border: '1px solid var(--zen-border-color, #d4d4d4)',
                  background: n === window ? 'var(--zen-primary)' : 'transparent',
                  color: n === window ? '#fff' : 'inherit',
                  font: 'inherit',
                  cursor: 'pointer',
                }}
              >
                {n}
                {t(labels.days)}
              </button>
            ))}
          </Row>
        </Row>
      </Row>
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        {data && (
          <Column gap>
            <Cards data={data} />
            <Panel>
              <Funnel data={data} breakdown={breakdown} onBreakdownChange={setBreakdown} />
            </Panel>
            <Grid columns={{ base: '1fr', lg: '1fr 1fr' }} gap>
              <Panel>
                <Weeks data={data} />
              </Panel>
              <Panel>
                <Speed data={data} />
              </Panel>
            </Grid>
            <Grid columns={{ base: '1fr', lg: '1fr 1fr' }} gap>
              <Panel>
                <Reasons data={data} />
              </Panel>
              <Panel>
                <Kinds data={data} />
              </Panel>
            </Grid>
          </Column>
        )}
      </LoadingPanel>
    </Column>
  );
}

function Change({ now, before, percent }: { now: number; before: number; percent?: boolean }) {
  if (!before) return <Text color="muted">-</Text>;
  const diff = percent ? now - before : pct(now - before, before);
  const up = diff >= 0;

  return (
    <Text size="sm" style={{ color: up ? '#15803d' : '#b91c1c' }}>
      {up ? '▲' : '▼'} {Math.abs(diff).toFixed(1)}
      {percent ? ' pp' : '%'}
    </Text>
  );
}

function Cards({ data }: { data: ActivationData }) {
  const { t, labels } = useMessages();
  const { funnel: f, previousFunnel: p } = data;
  const rate = pct(f.activated, f.newUsers);
  const cards = [
    { label: labels.newVisitors, value: String(f.newUsers), now: f.newUsers, before: p.newUsers },
    {
      label: labels.walletConnected,
      value: String(f.connected),
      now: f.connected,
      before: p.connected,
    },
    {
      label: labels.activatedUsers,
      value: String(f.activated),
      now: f.activated,
      before: p.activated,
    },
    {
      label: labels.activationRate,
      value: formatPct(rate),
      now: rate,
      before: pct(p.activated, p.newUsers),
      percent: true,
    },
  ];

  return (
    <Grid columns={{ base: '1fr 1fr', lg: 'repeat(4, 1fr)' }} gap>
      {cards.map(card => (
        <Panel key={card.label}>
          <Column gap="2">
            <Text size="sm" weight="bold" color="muted" style={{ textTransform: 'uppercase' }}>
              {t(card.label)}
            </Text>
            <Text size="3xl" weight="bold">
              {card.value}
            </Text>
            <Change now={card.now} before={card.before} percent={card.percent} />
          </Column>
        </Panel>
      ))}
    </Grid>
  );
}

function funnelSteps(f: ActivationFunnel) {
  return [
    { label: 'funnelVisit', count: f.newUsers },
    { label: 'walletConnected', count: f.connected },
    { label: 'funnelIntent', count: f.intent, hint: 'funnelIntentHint' },
    { label: 'funnelClicked', count: f.clicked },
    { label: 'activatedUsers', count: f.activated },
  ];
}

function groupLabel(
  breakdown: ActivationBreakdown,
  group: string,
  t: (key: string) => string,
  labels: Record<string, string>,
) {
  switch (breakdown) {
    case 'channel':
      return labels[group] ? t(labels[group]) : group;
    case 'referrer':
      return group || t(labels.direct);
    case 'connectSource':
      return group ? humanize(group) : t(labels.notConnected);
    case 'device':
      return group ? humanize(group) : t(labels.unknown);
    default:
      return group || t(labels.notSet);
  }
}

function Funnel({
  data,
  breakdown,
  onBreakdownChange,
}: {
  data: ActivationData;
  breakdown: ActivationBreakdown;
  onBreakdownChange: (value: ActivationBreakdown) => void;
}) {
  const { t, labels } = useMessages();
  const f = data.funnel;
  const steps = funnelSteps(f);
  let worst = -1;
  let worstRate = 2;
  steps.forEach((step, i) => {
    if (i === 0) return;
    const rate = steps[i - 1].count ? step.count / steps[i - 1].count : 1;
    if (rate < worstRate && steps[i - 1].count > 0) {
      worstRate = rate;
      worst = i;
    }
  });
  const top = Math.max(f.newUsers, 1);

  return (
    <Column gap="5">
      <Row justifyContent="space-between" alignItems="flex-start" gap="3" wrap="wrap">
        <Column gap="1">
          <Text size="lg" weight="bold">
            {t(labels.newVisitorsFunnel)}
          </Text>
          <Text color="muted">{t(labels.newVisitorsFunnelHint)}</Text>
        </Column>
        <Select
          aria-label={t(labels.breakdown)}
          value={breakdown}
          onChange={value => onBreakdownChange(value as ActivationBreakdown)}
          popoverProps={{ side: 'bottom', align: 'end' }}
          buttonProps={{ style: { minWidth: 170 } }}
        >
          {BREAKDOWNS.map(({ id, label }) => (
            <ListItem key={id} id={id}>
              {t(labels[label])}
            </ListItem>
          ))}
        </Select>
      </Row>

      <Grid columns="repeat(5, minmax(0, 1fr))" gap="3" style={{ alignItems: 'end', height: 240 }}>
        {steps.map((step, i) => (
          <Column key={step.label} justifyContent="flex-end" gap="1" style={{ height: '100%' }}>
            <Text weight="bold">{step.count}</Text>
            <div
              style={{
                height: `${Math.max(3, (step.count / top) * 200)}px`,
                background: i === worst ? RED : BLUE,
                borderRadius: '6px 6px 0 0',
              }}
            />
          </Column>
        ))}
      </Grid>
      <Grid columns="repeat(5, minmax(0, 1fr))" gap="3">
        {steps.map((step, i) => (
          <Column key={step.label} gap="1">
            <Text size="sm" weight="bold">
              {t(labels[step.label])}
            </Text>
            {step.hint && (
              <Text size="xs" color="muted">
                {t(labels[step.hint])}
              </Text>
            )}
            {i > 0 && (
              <Text size="sm" style={{ color: i === worst ? '#b91c1c' : undefined }}>
                {i === worst && `${t(labels.biggestDrop)} · `}
                {formatPct(pct(step.count, steps[i - 1].count))} {t(labels.ofPreviousStep)}
              </Text>
            )}
          </Column>
        ))}
      </Grid>

      <Column gap="1">
        <Text color="muted">
          {t(labels.connectedNoIntent)}: <b>{f.connectedNoIntent}</b>
        </Text>
        <Text color="muted">
          {t(labels.intentNoWallet)}: <b>{f.intentNoWallet}</b>
        </Text>
        {f.inWindow > 0 && (
          <Text color="muted">
            {t(labels.stillInWindow)}: <b>{f.inWindow}</b>
          </Text>
        )}
      </Column>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr>
              <Th align="left">{t(labels[BREAKDOWNS.find(b => b.id === breakdown).label])}</Th>
              <Th>{t(labels.newVisitors)}</Th>
              <Th>{t(labels.walletConnected)}</Th>
              <Th>{t(labels.funnelIntent)}</Th>
              <Th>{t(labels.activatedUsers)}</Th>
              <Th>{t(labels.activationRate)}</Th>
            </tr>
          </thead>
          <tbody>
            {data.sources.map(row => (
              <tr key={row.group}>
                <Td align="left">{groupLabel(breakdown, row.group, t, labels)}</Td>
                <Td>{row.newUsers}</Td>
                <Td>{row.connected}</Td>
                <Td>{row.intent}</Td>
                <Td>{row.activated}</Td>
                <Td>{formatPct(pct(row.activated, row.newUsers))}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Column>
  );
}

function Th({
  children,
  align = 'right',
}: {
  children: React.ReactNode;
  align?: 'left' | 'right';
}) {
  return (
    <th
      scope="col"
      style={{
        textAlign: align,
        padding: '8px 10px',
        fontSize: 12,
        textTransform: 'uppercase',
        color: 'var(--zen-text-muted, #5f5f5f)',
        borderBottom: '1px solid var(--zen-border-color, #e5e5e5)',
      }}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  align = 'right',
}: {
  children: React.ReactNode;
  align?: 'left' | 'right';
}) {
  return (
    <td
      style={{
        textAlign: align,
        padding: '8px 10px',
        borderBottom: '1px solid var(--zen-border-color, #eeeeee)',
      }}
    >
      {children}
    </td>
  );
}

function Weeks({ data }: { data: ActivationData }) {
  const { t, labels } = useMessages();
  const now = Date.now();
  const weeks = data.weeks.map(w => {
    const rate = pct(w.activated, w.newUsers);
    // A week is in progress while the window of its last day has not passed.
    const end = new Date(`${w.week}T00:00:00Z`).getTime() + (7 + data.windowDays) * 86400000;
    return { ...w, rate, inProgress: end > now };
  });
  const max = Math.max(...weeks.map(w => w.rate), 1);

  return (
    <Column gap="3">
      <Text size="lg" weight="bold">
        {t(labels.activationByWeek)}
      </Text>
      <Text color="muted">{t(labels.activationByWeekHint)}</Text>
      <Row gap="3" alignItems="flex-end" style={{ height: 200, overflowX: 'auto' }}>
        {weeks.map(w => (
          <Column
            key={w.week}
            justifyContent="flex-end"
            gap="1"
            style={{ height: '100%', minWidth: 64, flex: 1 }}
          >
            <Text size="xs" weight="bold" align="center">
              {formatPct(w.rate)}
              {w.inProgress && ` · ${t(labels.inProgress)}`}
            </Text>
            <div
              style={{
                height: `${Math.max(3, (w.rate / max) * 130)}px`,
                background: w.inProgress
                  ? `repeating-linear-gradient(45deg, ${BLUE}33, ${BLUE}33 4px, transparent 4px, transparent 8px)`
                  : BLUE,
                border: w.inProgress ? `1px dashed ${BLUE}` : 'none',
                borderRadius: '5px 5px 0 0',
              }}
            />
            <Text size="xs" color="muted" align="center">
              {w.week.slice(5)} · {w.newUsers}
            </Text>
          </Column>
        ))}
      </Row>
    </Column>
  );
}

function Bars({ rows, color }: { rows: { label: string; value: number }[]; color: string }) {
  const max = Math.max(...rows.map(r => r.value), 1);
  const total = rows.reduce((n, r) => n + r.value, 0);

  return (
    <Column gap="2">
      {rows.map(row => (
        <Grid key={row.label} columns="150px minmax(0, 1fr) 72px" gap="3" alignItems="center">
          <Text size="sm">{row.label}</Text>
          <div
            style={{
              height: 18,
              background: 'var(--zen-surface-sunken, #f0f0f0)',
              borderRadius: 4,
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${(row.value / max) * 100}%`,
                background: color,
                borderRadius: 4,
              }}
            />
          </div>
          <Text size="sm" align="right">
            {row.value} · {Math.round(pct(row.value, total))}%
          </Text>
        </Grid>
      ))}
    </Column>
  );
}

function Speed({ data }: { data: ActivationData }) {
  const { t, labels } = useMessages();
  const s = data.speed;

  return (
    <Column gap="3">
      <Text size="lg" weight="bold">
        {t(labels.activationSpeed)}
      </Text>
      <Text color="muted">{t(labels.activationSpeedHint)}</Text>
      <Row gap="6" wrap="wrap">
        <Column>
          <Text size="sm" color="muted">
            {t(labels.medianFromFirstVisit)}
          </Text>
          <Text size="xl" weight="bold">
            {formatSeconds(s.medianFromFirst)}
          </Text>
        </Column>
        <Column>
          <Text size="sm" color="muted">
            {t(labels.medianFromWallet)}
          </Text>
          <Text size="xl" weight="bold">
            {formatSeconds(s.medianFromConnect)}
          </Text>
        </Column>
        <Column>
          <Text size="sm" color="muted">
            {t(labels.visitsBeforeActivation)}
          </Text>
          <Text size="xl" weight="bold">
            {s.medianVisits === null ? '-' : s.medianVisits}
          </Text>
        </Column>
      </Row>
      <Bars
        color={BLUE}
        rows={[
          { label: t(labels.inFirstVisit), value: s.firstVisit },
          { label: t(labels.sameDay), value: s.sameDay },
          { label: t(labels.days1to3), value: s.days1to3 },
          { label: t(labels.days4to7), value: s.days4to7 },
          { label: t(labels.laterThan7), value: s.later },
        ]}
      />
    </Column>
  );
}

function Reasons({ data }: { data: ActivationData }) {
  const { t, labels } = useMessages();
  const text = (r: ActivationData['reasons'][number]) => {
    switch (r.kind) {
      case 'closed':
        return `${t(labels.closedModalOn)}: ${humanize(r.key)}`;
      case 'failed':
        return `${t(labels.connectionFailed)}: ${r.key} · ${r.detail}`;
      default:
        return `${t(labels.networkSwitch)}: ${r.key}`;
    }
  };

  return (
    <Column gap="3">
      <Text size="lg" weight="bold">
        {t(labels.whyNotConnected)}
      </Text>
      {data.reasons.length === 0 ? (
        <Text color="muted">{t(labels.noDataAvailable)}</Text>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <tbody>
            {data.reasons.map(r => (
              <tr key={`${r.kind}${r.key}${r.detail}`}>
                <Td align="left">{text(r)}</Td>
                <Td>{r.users}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Column>
  );
}

function Kinds({ data }: { data: ActivationData }) {
  const { t, labels } = useMessages();

  return (
    <Column gap="3">
      <Text size="lg" weight="bold">
        {t(labels.activatedWith)}
      </Text>
      {data.kinds.length === 0 ? (
        <Text color="muted">{t(labels.noDataAvailable)}</Text>
      ) : (
        <Bars
          color="#f97316"
          rows={data.kinds.map(k => ({ label: humanize(k.kind), value: k.users }))}
        />
      )}
    </Column>
  );
}
