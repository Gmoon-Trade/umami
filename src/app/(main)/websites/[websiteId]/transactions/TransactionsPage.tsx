'use client';
import { Column, Grid, Heading, Row, Text } from '@umami/react-zen';
import { type ReactNode, useState } from 'react';
import { WalletIcon } from '@/app/(main)/websites/[websiteId]/users/[userId]/WalletIcon';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useMessages, useTimezone } from '@/components/hooks';
import {
  type TxAction,
  type TxBreakdown,
  type TxCounts,
  type TxFailuresData,
  useTxFailuresQuery,
} from '@/components/hooks/queries/useTxFailuresQuery';
import { formatLongCurrency } from '@/lib/format';

/**
 * Gmoon: the Transaction failures dashboard. What happens after a click on an action button: outcomes by action,
 * where the wallet requests stop, the reasons, outcomes by wallet app or device, and the latest failures.
 */

/** Button names as the app shows them. */
const ACTION_NAMES: Record<TxAction, string> = {
  buy: 'Buy',
  sell: 'Sell',
  deposit: 'Deposit',
  withdraw: 'Withdraw',
  claim: 'Claim',
  create: 'Create coin',
  refUse: 'Use ref code',
  refSet: 'Set ref code',
};

const BLUE = '#3b82f6';
const RED = '#ef4444';
const RED_TEXT = '#b91c1c';

const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
const formatPct = (n: number) => `${Math.round(n)}%`;
/** An error share of 10% or more is a problem to look at. */
const badErrors = (c: TxCounts) => c.tries > 0 && c.error / c.tries >= 0.1;

/** wallet_list → Wallet list: param values read as words. */
const humanize = (value: string) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, ' ') : '';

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

export function TransactionsPage({ websiteId }: { websiteId: string }) {
  const { t, labels } = useMessages();
  const [by, setBy] = useState<TxBreakdown>('wallet');
  const { data, isLoading, isFetching, error } = useTxFailuresQuery(websiteId, by);

  return (
    <Column gap>
      <WebsiteControls websiteId={websiteId} allowFilter={false} />
      <Column gap="1">
        <Heading size="2xl">{t(labels.txFailures)}</Heading>
        <Text color="muted">{t(labels.txFailuresHint)}</Text>
      </Column>
      <LoadingPanel data={data} isLoading={isLoading} isFetching={isFetching} error={error}>
        {data && (
          <Column gap>
            <Cards data={data} />
            <Panel>
              <ByAction data={data} />
            </Panel>
            <Panel>
              <Steps data={data} />
            </Panel>
            <Grid columns={{ base: '1fr', lg: '1fr 1fr' }} gap>
              <Panel>
                <Reasons data={data} />
              </Panel>
              <Panel>
                <By data={data} by={by} onByChange={setBy} />
              </Panel>
            </Grid>
            <Panel>
              <Feed data={data} websiteId={websiteId} />
            </Panel>
          </Column>
        )}
      </LoadingPanel>
    </Column>
  );
}

function total(data: TxFailuresData): TxCounts {
  return data.actions.reduce(
    (sum, a) => ({
      tries: sum.tries + a.tries,
      ok: sum.ok + a.ok,
      rejected: sum.rejected + a.rejected,
      error: sum.error + a.error,
      unknown: sum.unknown + a.unknown,
      abandoned: sum.abandoned + a.abandoned,
    }),
    { tries: 0, ok: 0, rejected: 0, error: 0, unknown: 0, abandoned: 0 },
  );
}

function Cards({ data }: { data: TxFailuresData }) {
  const { t, labels } = useMessages();
  const c = total(data);
  const cards = [
    { label: labels.attempts, value: String(c.tries), hint: '' },
    {
      label: labels.successful,
      value: formatPct(pct(c.ok, c.tries)),
      hint: `${c.ok} ${t(labels.confirmedOnchain)}`,
    },
    {
      label: labels.txErrors,
      value: String(c.error),
      hint: `${formatPct(pct(c.error, c.tries))} ${t(labels.ofAttempts)}`,
      red: c.error > 0,
    },
    {
      label: labels.rejectedInWallet,
      value: String(c.rejected),
      hint: `${formatPct(pct(c.rejected, c.tries))} ${t(labels.ofAttempts)}`,
    },
    { label: labels.unknownOutcome, value: String(c.unknown), hint: t(labels.unknownOutcomeHint) },
    { label: labels.abandoned, value: String(c.abandoned), hint: t(labels.abandonedHint) },
  ];

  return (
    <Grid columns={{ base: '1fr 1fr', md: 'repeat(3, 1fr)', xl: 'repeat(6, 1fr)' }} gap>
      {cards.map(card => (
        <Panel key={card.label}>
          <Column gap="2">
            <Text size="sm" weight="bold" color="muted" style={{ textTransform: 'uppercase' }}>
              {t(card.label)}
            </Text>
            <Text size="3xl" weight="bold" style={{ color: card.red ? RED_TEXT : undefined }}>
              {card.value}
            </Text>
            <Text size="sm" color="muted">
              {card.hint || ' '}
            </Text>
          </Column>
        </Panel>
      ))}
    </Grid>
  );
}

function Title({ title, hint }: { title: string; hint?: string }) {
  return (
    <Column gap="1">
      <Text size="lg" weight="bold">
        {title}
      </Text>
      {hint && <Text color="muted">{hint}</Text>}
    </Column>
  );
}

function ByAction({ data }: { data: TxFailuresData }) {
  const { t, labels } = useMessages();

  return (
    <Column gap="3">
      <Title title={t(labels.byAction)} hint={t(labels.byActionHint)} />
      <Table>
        <thead>
          <tr>
            <Th align="left">{t(labels.action)}</Th>
            <Th>{t(labels.attempts)}</Th>
            <Th>{t(labels.successful)}</Th>
            <Th>{t(labels.rejectedInWallet)}</Th>
            <Th>{t(labels.txErrors)}</Th>
            <Th>{t(labels.unknownOutcome)}</Th>
            <Th>{t(labels.abandoned)}</Th>
          </tr>
        </thead>
        <tbody>
          {data.actions.map(a => (
            <tr key={a.action}>
              <Td align="left">{ACTION_NAMES[a.action]}</Td>
              <Td>{a.tries}</Td>
              <Td>{a.tries ? `${a.ok} · ${formatPct(pct(a.ok, a.tries))}` : '-'}</Td>
              <Td>{a.rejected}</Td>
              <Td red={badErrors(a)}>
                {a.tries ? `${a.error} · ${formatPct(pct(a.error, a.tries))}` : '-'}
              </Td>
              <Td>{a.unknown}</Td>
              <Td>{a.abandoned}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Column>
  );
}

function Steps({ data }: { data: TxFailuresData }) {
  const { t, labels } = useMessages();
  const [action, setAction] = useState<TxAction>(data.steps[0]?.action ?? 'buy');
  const row = data.steps.find(s => s.action === action) ?? data.steps[0];
  const steps = row
    ? [
        { label: `${t(labels.clicked)} ${ACTION_NAMES[row.action]}`, count: row.clicked },
        { label: t(labels.walletShowedRequest), count: row.shown },
        { label: t(labels.reachedAction), count: row.final },
        { label: t(labels.confirmed), count: row.confirmed },
      ]
    : [];
  const top = Math.max(steps[0]?.count ?? 0, 1);

  return (
    <Column gap="4">
      <Row justifyContent="space-between" alignItems="flex-start" gap="3" wrap="wrap">
        <Title title={t(labels.whereItBreaks)} hint={t(labels.whereItBreaksHint)} />
        <Row role="group" aria-label={t(labels.action)} gap="1" wrap="wrap">
          {data.steps.map(s => (
            <button
              key={s.action}
              type="button"
              aria-pressed={s.action === action}
              onClick={() => setAction(s.action)}
              style={toggleStyle(s.action === action)}
            >
              {ACTION_NAMES[s.action]}
            </button>
          ))}
        </Row>
      </Row>
      <Grid columns={{ base: '1fr 1fr', lg: 'repeat(4, minmax(0, 1fr))' }} gap="3">
        {steps.map((step, i) => {
          const prev = i > 0 ? steps[i - 1].count : step.count;
          const lost = prev - step.count;
          const red = i > 0 && prev > 0 && lost / prev >= 0.25;

          return (
            <Column key={step.label} gap="2">
              <Text size="sm">{step.label}</Text>
              <div
                style={{
                  height: 26,
                  background: 'var(--zen-surface-sunken, #f0f0f0)',
                  borderRadius: 4,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${(step.count / top) * 100}%`,
                    background: red ? RED : BLUE,
                  }}
                />
              </div>
              <Text size="sm">
                <b>{step.count}</b>{' '}
                {i > 0 && lost > 0 && (
                  <span style={{ color: red ? RED_TEXT : 'var(--zen-text-muted, #5f5f5f)' }}>
                    −{lost} ({formatPct(pct(lost, prev))})
                  </span>
                )}
              </Text>
            </Column>
          );
        })}
      </Grid>
    </Column>
  );
}

function Reasons({ data }: { data: TxFailuresData }) {
  const { t, labels } = useMessages();
  const { formatTimezoneDate } = useTimezone();
  const text = (r: TxFailuresData['reasons'][number]) => {
    if (r.reason === 'rejected') {
      return r.step ? `${t(labels.rejectedOn)} ${r.step}` : t(labels.rejectedInWallet);
    }
    const name = humanize(r.reason) || t(labels.unknown);
    return r.error ? `${name} · ${r.error}` : name;
  };
  const ours = (r: TxFailuresData['reasons'][number]) =>
    r.reason !== 'rejected' && r.reason !== 'unknown';

  return (
    <Column gap="3">
      <Title title={t(labels.reasons)} />
      {data.reasons.length === 0 ? (
        <Text color="muted">{t(labels.noDataAvailable)}</Text>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th align="left">{t(labels.reasonCode)}</Th>
              <Th>{t(labels.times)}</Th>
              <Th>{t(labels.users)}</Th>
              <Th>{t(labels.lastSeen)}</Th>
            </tr>
          </thead>
          <tbody>
            {data.reasons.map(r => (
              <tr key={`${r.reason}:${r.error}:${r.step}`}>
                <Td align="left" red={ours(r)}>
                  {text(r)}
                </Td>
                <Td red={ours(r)}>{r.times}</Td>
                <Td>{r.users}</Td>
                <Td muted>{formatTimezoneDate(r.lastAt, 'MMM d, HH:mm')}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Column>
  );
}

function By({
  data,
  by,
  onByChange,
}: {
  data: TxFailuresData;
  by: TxBreakdown;
  onByChange: (by: TxBreakdown) => void;
}) {
  const { t, labels } = useMessages();
  const tabs: { id: TxBreakdown; label: string }[] = [
    { id: 'wallet', label: t(labels.wallet) },
    { id: 'device', label: t(labels.device) },
  ];

  return (
    <Column gap="3">
      <Row justifyContent="space-between" alignItems="center" gap="3" wrap="wrap">
        <Title title={t(labels.byWalletDevice)} />
        <Row role="group" aria-label={t(labels.breakdown)} gap="1">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={tab.id === by}
              onClick={() => onByChange(tab.id)}
              style={toggleStyle(tab.id === by)}
            >
              {tab.label}
            </button>
          ))}
        </Row>
      </Row>
      {data.by.length === 0 ? (
        <Text color="muted">{t(labels.noDataAvailable)}</Text>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th align="left">{by === 'wallet' ? t(labels.wallet) : t(labels.device)}</Th>
              <Th>{t(labels.attempts)}</Th>
              <Th>{t(labels.successful)}</Th>
              <Th>{t(labels.rejectedInWallet)}</Th>
              <Th>{t(labels.txErrors)}</Th>
            </tr>
          </thead>
          <tbody>
            {data.by.map(row => (
              <tr key={row.group}>
                <Td align="left">
                  {by === 'wallet' ? (
                    <Row alignItems="center" gap="2" style={{ whiteSpace: 'nowrap' }}>
                      {row.group && <WalletIcon name={row.group} tooltip={false} />}
                      {row.group || t(labels.unknown)}
                    </Row>
                  ) : (
                    humanize(row.group) || t(labels.unknown)
                  )}
                </Td>
                <Td>{row.tries}</Td>
                <Td>{formatPct(pct(row.ok, row.tries))}</Td>
                <Td>{formatPct(pct(row.rejected, row.tries))}</Td>
                <Td red={badErrors(row)}>{formatPct(pct(row.error, row.tries))}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Column>
  );
}

const shortKey = (key: string) =>
  /^0x[0-9a-fA-F]{40}$/.test(key) ? `${key.slice(0, 6)}…${key.slice(-4)}` : key.slice(0, 8);

function Feed({ data, websiteId }: { data: TxFailuresData; websiteId: string }) {
  const { t, labels } = useMessages();
  const { formatTimezoneDate } = useTimezone();

  return (
    <Column gap="3">
      <Title title={t(labels.latestFailures)} hint={t(labels.latestFailuresHint)} />
      {data.feed.length === 0 ? (
        <Text color="muted">{t(labels.noDataAvailable)}</Text>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th align="left">{t(labels.time)}</Th>
              <Th align="left">{t(labels.user)}</Th>
              <Th align="left">{t(labels.action)}</Th>
              <Th align="left">{t(labels.step)}</Th>
              <Th align="left">{t(labels.reason)}</Th>
              <Th align="left">{t(labels.wallet)}</Th>
              <Th>{t(labels.amount)}</Th>
            </tr>
          </thead>
          <tbody>
            {data.feed.map(f => {
              const rejected = f.reason === 'rejected';
              const unknown = f.reason === 'unknown';

              return (
                <tr key={f.id}>
                  <Td align="left" muted>
                    {formatTimezoneDate(f.createdAt, 'MMM d, HH:mm')}
                  </Td>
                  <Td align="left">
                    <Link href={`/websites/${websiteId}/users/${encodeURIComponent(f.userKey)}`}>
                      {shortKey(f.userKey)}
                    </Link>
                  </Td>
                  <Td align="left">{ACTION_NAMES[f.action]}</Td>
                  <Td align="left">{f.step || '-'}</Td>
                  <Td align="left" red={!rejected && !unknown}>
                    {rejected
                      ? t(labels.rejectedInWallet)
                      : unknown
                        ? t(labels.unknownOutcome)
                        : f.error || humanize(f.reason)}
                  </Td>
                  <Td align="left">
                    {f.wallet ? (
                      <Row alignItems="center" gap="2" style={{ whiteSpace: 'nowrap' }}>
                        <WalletIcon name={f.wallet} tooltip={false} />
                        {f.wallet}
                        {f.device && f.device !== 'desktop' && (
                          <Text color="muted">· {humanize(f.device)}</Text>
                        )}
                      </Row>
                    ) : (
                      '-'
                    )}
                  </Td>
                  <Td>{f.amountUsd === null ? '-' : formatLongCurrency(f.amountUsd, 'USD')}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Column>
  );
}

function Table({ children }: { children: ReactNode }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>{children}</table>
    </div>
  );
}

function Th({ children, align = 'right' }: { children: ReactNode; align?: 'left' | 'right' }) {
  return (
    <th
      scope="col"
      style={{
        textAlign: align,
        padding: '8px 10px',
        fontSize: 12,
        textTransform: 'uppercase',
        whiteSpace: 'nowrap',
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
  red,
  muted,
}: {
  children: ReactNode;
  align?: 'left' | 'right';
  red?: boolean;
  muted?: boolean;
}) {
  return (
    <td
      style={{
        textAlign: align,
        padding: '8px 10px',
        borderBottom: '1px solid var(--zen-border-color, #eeeeee)',
        color: red ? RED_TEXT : muted ? 'var(--zen-text-muted, #5f5f5f)' : undefined,
        fontWeight: red ? 600 : undefined,
        whiteSpace: align === 'right' ? 'nowrap' : undefined,
      }}
    >
      {children}
    </td>
  );
}
