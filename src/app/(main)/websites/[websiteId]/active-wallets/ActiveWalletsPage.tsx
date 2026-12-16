'use client';
import { Column, Grid, Heading, ListItem, Row, Select, Text } from '@umami/react-zen';
import { type ReactNode, useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useCountryNames, useLocale, useMessages, useTimezone } from '@/components/hooks';
import {
  type ActiveBreakdown,
  type ActiveMode,
  type ActiveWalletsData,
  useActiveWalletsQuery,
} from '@/components/hooks/queries/useActiveWalletsQuery';

/**
 * Gmoon: the Active wallets dashboard. DAU / WAU / MAU and stickiness as of now, DAU per day, new vs returning, and
 * the period's active wallets by first-touch source and by country. A switch counts only wallets with a transaction.
 */

const BLUE = '#3b82f6';
const ORANGE = '#f97316';

const BREAKDOWNS: ActiveBreakdown[] = ['channel', 'referrer', 'utm', 'referral'];

const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

const toggleStyle = (on: boolean) => ({
  height: 36,
  padding: '0 12px',
  borderRadius: 8,
  border: '1px solid var(--zen-border-color, #d4d4d4)',
  background: on ? 'var(--zen-primary)' : 'transparent',
  color: on ? '#fff' : 'inherit',
  font: 'inherit',
  cursor: 'pointer',
});

export function ActiveWalletsPage({ websiteId }: { websiteId: string }) {
  const { t, labels } = useMessages();
  const [mode, setMode] = useState<ActiveMode>('all');
  const [breakdown, setBreakdown] = useState<ActiveBreakdown>('channel');
  const { data, isLoading, isFetching, error } = useActiveWalletsQuery(websiteId, mode, breakdown);
  const modes: { id: ActiveMode; label: string }[] = [
    { id: 'all', label: t(labels.allWallets) },
    { id: 'tx', label: t(labels.withTransaction) },
  ];

  return (
    <Column gap>
      <WebsiteControls websiteId={websiteId} allowFilter={false} />
      <Row justifyContent="space-between" alignItems="flex-end" gap="3" wrap="wrap">
        <Column gap="1">
          <Heading size="2xl">{t(labels.activeWallets)}</Heading>
          <Text color="muted">{t(labels.activeWalletsHint)}</Text>
        </Column>
        <Row role="group" aria-label={t(labels.activeWallets)} gap="1">
          {modes.map(m => (
            <button
              key={m.id}
              type="button"
              aria-pressed={m.id === mode}
              onClick={() => setMode(m.id)}
              style={toggleStyle(m.id === mode)}
            >
              {m.label}
            </button>
          ))}
        </Row>
      </Row>
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        {data && (
          <Column gap>
            <Cards data={data} />
            <Panel>
              <DauChart data={data} />
            </Panel>
            <Panel>
              <NewReturning data={data} />
            </Panel>
            <Grid columns={{ base: '1fr', lg: '1fr 1fr' }} gap>
              <Panel>
                <Sources data={data} breakdown={breakdown} onBreakdownChange={setBreakdown} />
              </Panel>
              <Panel>
                <Countries data={data} />
              </Panel>
            </Grid>
          </Column>
        )}
      </LoadingPanel>
    </Column>
  );
}

function Cards({ data }: { data: ActiveWalletsData }) {
  const { t, labels } = useMessages();
  const c = data.cards;
  const cards = [
    { label: 'DAU', value: String(c.dau), hint: `${t(labels.dauHint)} ${c.yesterday}` },
    { label: 'WAU', value: String(c.wau), hint: t(labels.last7Days) },
    { label: 'MAU', value: String(c.mau), hint: t(labels.last30Days) },
    {
      label: 'DAU / MAU',
      value: `${Math.round(pct(c.yesterday, c.mau))}%`,
      hint: t(labels.stickinessHint),
    },
  ];

  return (
    <Grid columns={{ base: '1fr 1fr', lg: 'repeat(4, 1fr)' }} gap>
      {cards.map(card => (
        <Panel key={card.label}>
          <Column gap="2">
            <Text size="sm" weight="bold" color="muted">
              {card.label}
            </Text>
            <Text size="3xl" weight="bold">
              {card.value}
            </Text>
            <Text size="sm" color="muted">
              {card.hint}
            </Text>
          </Column>
        </Panel>
      ))}
    </Grid>
  );
}

function Title({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <Row justifyContent="space-between" alignItems="flex-start" gap="3" wrap="wrap">
      <Column gap="1">
        <Text size="lg" weight="bold">
          {title}
        </Text>
        {hint && <Text color="muted">{hint}</Text>}
      </Column>
      {children}
    </Row>
  );
}

/** The day shown under a chart: the hovered one, else the last full day. */
function useDayFocus(data: ActiveWalletsData) {
  const { formatTimezoneDate } = useTimezone();
  const [hover, setHover] = useState<number | null>(null);
  const today = formatTimezoneDate(new Date().toISOString(), 'yyyy-MM-dd');
  const last = data.days.length - 1;
  const running = last >= 0 && data.days[last].day === today;
  const fallback = running && last > 0 ? last - 1 : last;
  const index = hover ?? fallback;

  return {
    running,
    index,
    setHover,
    label: (day: string) => formatTimezoneDate(`${day}T12:00:00`, 'MMM d'),
  };
}

function Axis({
  days,
  label,
}: {
  days: ActiveWalletsData['days'];
  label: (day: string) => string;
}) {
  if (days.length === 0) return null;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(f * (days.length - 1)));

  return (
    <Row justifyContent="space-between">
      {[...new Set(ticks)].map(i => (
        <Text key={i} size="xs" color="muted">
          {label(days[i].day)}
        </Text>
      ))}
    </Row>
  );
}

function DauChart({ data }: { data: ActiveWalletsData }) {
  const { t, labels } = useMessages();
  const { running, index, setHover, label } = useDayFocus(data);
  const days = data.days;
  const max = Math.max(...days.map(d => d.active), 1) * 1.1;
  const x = (i: number) => (days.length > 1 ? (i / (days.length - 1)) * 1000 : 500);
  const y = (v: number) => 200 - (v / max) * 180;
  const points = days.map((d, i) => `${x(i).toFixed(1)},${y(d.active).toFixed(1)}`);
  const full = running ? points.slice(0, -1) : points;
  const line = full.length ? `M${full.join(' L')}` : '';
  const area = full.length > 1 ? `${line} L${x(full.length - 1)},200 L0,200 Z` : '';
  const dashed = running && points.length > 1 ? `M${points.at(-2)} L${points.at(-1)}` : '';
  const focus = days[index];

  return (
    <Column gap="3">
      <Title title={t(labels.dauByDay)} hint={t(labels.dauByDayHint)} />
      {focus && (
        <Text>
          <b>{focus.active}</b>{' '}
          <span style={{ color: 'var(--zen-text-muted, #5f5f5f)' }}>· {label(focus.day)}</span>
        </Text>
      )}
      <svg
        viewBox="0 0 1000 220"
        preserveAspectRatio="none"
        role="img"
        aria-label={t(labels.dauByDay)}
        style={{ width: '100%', height: 220, display: 'block' }}
        onMouseMove={e => {
          const box = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - box.left) / box.width) * (days.length - 1));
          setHover(Math.max(0, Math.min(days.length - 1, i)));
        }}
        onMouseLeave={() => setHover(null)}
      >
        <line x1="0" y1="200" x2="1000" y2="200" stroke="var(--zen-border-color, #ececec)" />
        {area && <path d={area} fill={BLUE} fillOpacity={0.08} />}
        {line && (
          <path
            d={line}
            fill="none"
            stroke={BLUE}
            strokeWidth={2.5}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {dashed && (
          <path
            d={dashed}
            fill="none"
            stroke={BLUE}
            strokeWidth={2.5}
            strokeDasharray="5 5"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {focus && (
          <line
            x1={x(index)}
            x2={x(index)}
            y1={0}
            y2={200}
            stroke={BLUE}
            strokeOpacity={0.35}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <Axis days={days} label={label} />
    </Column>
  );
}

function Legend({ color, children }: { color: string; children: ReactNode }) {
  return (
    <Row alignItems="center" gap="2">
      <span style={{ width: 12, height: 12, borderRadius: 3, background: color }} />
      <Text size="sm">{children}</Text>
    </Row>
  );
}

function NewReturning({ data }: { data: ActiveWalletsData }) {
  const { t, labels } = useMessages();
  const { index, setHover, label } = useDayFocus(data);
  const days = data.days;
  const max = Math.max(...days.map(d => d.active), 1);
  const focus = days[index];

  return (
    <Column gap="3">
      <Title title={t(labels.newAndReturning)} hint={t(labels.newAndReturningHint)}>
        <Row gap="4">
          <Legend color={ORANGE}>{t(labels.newWallets)}</Legend>
          <Legend color={BLUE}>{t(labels.returningWallets)}</Legend>
        </Row>
      </Title>
      {focus && (
        <Text>
          <span style={{ color: ORANGE, fontWeight: 600 }}>{focus.new}</span>
          {' + '}
          <span style={{ color: BLUE, fontWeight: 600 }}>{focus.returning}</span>{' '}
          <span style={{ color: 'var(--zen-text-muted, #5f5f5f)' }}>· {label(focus.day)}</span>
        </Text>
      )}
      <Row
        gap="1"
        alignItems="flex-end"
        style={{ height: 180 }}
        onMouseLeave={() => setHover(null)}
      >
        {days.map((d, i) => (
          <Column
            key={d.day}
            justifyContent="flex-end"
            style={{ flex: 1, height: '100%', opacity: i === index ? 1 : 0.85 }}
            onMouseEnter={() => setHover(i)}
          >
            <div
              style={{
                height: `${(d.new / max) * 170}px`,
                background: ORANGE,
                borderRadius: d.returning ? 0 : '3px 3px 0 0',
              }}
            />
            <div
              style={{
                height: `${(d.returning / max) * 170}px`,
                background: BLUE,
                borderRadius: d.new ? 0 : '3px 3px 0 0',
              }}
            />
          </Column>
        ))}
      </Row>
      <Axis days={days} label={label} />
    </Column>
  );
}

function Bars({ rows }: { rows: { key: string; label: ReactNode; value: number }[] }) {
  const { t, labels } = useMessages();
  const max = Math.max(...rows.map(r => r.value), 1);
  const total = rows.reduce((n, r) => n + r.value, 0);

  if (rows.length === 0) return <Text color="muted">{t(labels.noDataAvailable)}</Text>;

  return (
    <Column gap="2">
      {rows.map(row => (
        <Grid key={row.key} columns="170px minmax(0, 1fr) 80px" gap="3" alignItems="center">
          <Text size="sm" truncate>
            {row.label}
          </Text>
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
                background: BLUE,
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

function Sources({
  data,
  breakdown,
  onBreakdownChange,
}: {
  data: ActiveWalletsData;
  breakdown: ActiveBreakdown;
  onBreakdownChange: (value: ActiveBreakdown) => void;
}) {
  const { t, labels } = useMessages();
  const name = (group: string) => {
    switch (breakdown) {
      case 'channel':
        return labels[group] ? t(labels[group]) : group;
      case 'referrer':
        return group || t(labels.direct);
      default:
        return group || t(labels.notSet);
    }
  };

  return (
    <Column gap="4">
      <Title title={t(labels.activeBySource)} hint={t(labels.activeBySourceHint)}>
        <Select
          aria-label={t(labels.breakdown)}
          value={breakdown}
          onChange={value => onBreakdownChange(value as ActiveBreakdown)}
          popoverProps={{ side: 'bottom', align: 'end' }}
          buttonProps={{ style: { minWidth: 150 } }}
        >
          {BREAKDOWNS.map(id => (
            <ListItem key={id} id={id}>
              {t(labels[id])}
            </ListItem>
          ))}
        </Select>
      </Title>
      <Bars
        rows={data.sources.map(s => ({ key: s.group, label: name(s.group), value: s.wallets }))}
      />
    </Column>
  );
}

function Countries({ data }: { data: ActiveWalletsData }) {
  const { t, labels } = useMessages();
  const { locale } = useLocale();
  const { countryNames } = useCountryNames(locale);

  return (
    <Column gap="4">
      <Title title={t(labels.activeByCountry)} hint={t(labels.activeByCountryHint)} />
      <Bars
        rows={data.countries.map(c => ({
          key: c.country,
          label: countryNames[c.country] || c.country || t(labels.unknown),
          value: c.wallets,
        }))}
      />
    </Column>
  );
}
