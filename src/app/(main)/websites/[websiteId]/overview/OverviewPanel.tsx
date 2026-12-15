import { Box, Column, ListItem, Row, Select, Tab, TabList, Tabs, Text } from '@umami/react-zen';
import { useMemo, useState } from 'react';
import { Favicon } from '@/components/common/Favicon';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useMessages } from '@/components/hooks';
import {
  type OverviewTableType,
  type TableMetric,
  useOverviewTableQuery,
} from '@/components/hooks/queries/useOverviewQuery';
import { Share2 } from '@/components/icons';
import { ListTable } from '@/components/metrics/ListTable';
import { MetricLabel } from '@/components/metrics/MetricLabel';
import { percentFilter } from '@/lib/filters';
import { decodePunycodeDomain, formatLongCurrency, formatLongNumber } from '@/lib/format';
import { WalletIcon } from '../users/[userId]/WalletIcon';

/** Gmoon: a panel under the overview chart, Formo style: tabs pick the rows, the dropdown picks what they count. */

const METRICS: { id: TableMetric; label: string }[] = [
  { id: 'visitors', label: 'visitors' },
  { id: 'visits', label: 'visits' },
  { id: 'wallets', label: 'wallets' },
  { id: 'transactions', label: 'transactions' },
  { id: 'volume', label: 'volume' },
];

/** Rows with a filter that means the same as the row: pages and session columns. Sources are first touch, so an
 * event-level filter on them would show something else. */
const FILTERABLE: OverviewTableType[] = [
  'path',
  'entry',
  'exit',
  'country',
  'device',
  'os',
  'browser',
];

export interface OverviewPanelTab {
  id: OverviewTableType;
  /** Key in `labels`. */
  label: string;
}

export function OverviewPanel({
  websiteId,
  tabs,
  minHeight,
}: {
  websiteId: string;
  tabs: OverviewPanelTab[];
  minHeight?: string;
}) {
  const { t, labels } = useMessages();
  const [type, setType] = useState<OverviewTableType>(tabs[0].id);
  const [metric, setMetric] = useState<TableMetric>('visitors');

  return (
    <Panel minHeight={minHeight}>
      <Column gap="3" height="100%">
        <Row justifyContent="space-between" alignItems="flex-end" gap="3">
          <Tabs
            selectedKey={type}
            onSelectionChange={key => setType(key as OverviewTableType)}
            style={{ flex: 1, minWidth: 0 }}
          >
            <TabList>
              {tabs.map(({ id, label }) => (
                <Tab key={id} id={id}>
                  {t(labels[label])}
                </Tab>
              ))}
            </TabList>
          </Tabs>
          <Select
            value={metric}
            onChange={value => setMetric(value as TableMetric)}
            popoverProps={{ side: 'bottom', align: 'end' }}
            buttonProps={{ style: { minWidth: 140 } }}
          >
            {METRICS.map(({ id, label }) => (
              <ListItem key={id} id={id}>
                {t(labels[label])}
              </ListItem>
            ))}
          </Select>
        </Row>
        <OverviewTable
          websiteId={websiteId}
          type={type}
          metric={metric}
          title={t(labels[tabs.find(tab => tab.id === type)?.label])}
          metricLabel={t(labels[METRICS.find(m => m.id === metric)?.label])}
        />
      </Column>
    </Panel>
  );
}

function OverviewTable({
  websiteId,
  type,
  metric,
  title,
  metricLabel,
}: {
  websiteId: string;
  type: OverviewTableType;
  metric: TableMetric;
  title: string;
  metricLabel: string;
}) {
  const { data, isLoading, isFetching, error } = useOverviewTableQuery(websiteId, metric, type);

  const rows = useMemo(() => {
    if (!data) return [];
    // Most users come without a campaign or a referral code: these tabs list the campaigns and codes only.
    const items = type === 'utm' || type === 'referral' ? data.filter(({ x }) => x) : data;

    return percentFilter(items.map(({ x, y }) => ({ x, y }))).map(({ x, y, z }) => ({
      label: x,
      count: y,
      percent: z,
    }));
  }, [data, type]);

  return (
    <LoadingPanel
      data={data}
      isLoading={isLoading}
      isFetching={isFetching}
      error={error}
      minHeight="400px"
    >
      <Column style={{ maxHeight: 440, overflowY: 'auto' }} padding="2">
        <ListTable
          data={rows}
          title={title}
          metric={metricLabel}
          formatCount={metric === 'volume' ? n => formatLongCurrency(n, 'USD') : formatLongNumber}
          renderLabel={row => <RowLabel type={type} label={row.label} data={row} />}
        />
      </Column>
    </LoadingPanel>
  );
}

function RowLabel({ type, label, data }: { type: OverviewTableType; label: string; data: any }) {
  const { t, labels } = useMessages();

  // A first-level group (/token/*) is many pages: no single page to filter by.
  if (label?.endsWith('/*')) {
    return <Text truncate>{label}</Text>;
  }

  if (FILTERABLE.includes(type)) {
    return <MetricLabel type={type} data={data} />;
  }

  switch (type) {
    case 'channel':
      return <Text>{t(labels[label]) || label}</Text>;
    case 'referrer':
      return (
        <Row alignItems="center" gap="2">
          {label ? <Favicon domain={label} /> : <Share2 size={16} />}
          <Text truncate>{label ? decodePunycodeDomain(label) : t(labels.direct)}</Text>
        </Row>
      );
    case 'walletApp':
      return (
        <Row alignItems="center" gap="2">
          {label && label !== 'unknown' ? (
            <WalletIcon name={label} tooltip={false} />
          ) : (
            <Box width="16px" />
          )}
          <Text truncate>
            {label === 'unknown' ? t(labels.unknown) : label || t(labels.noWallet)}
          </Text>
        </Row>
      );
    default:
      return <Text truncate>{label || t(labels.notSet)}</Text>;
  }
}
