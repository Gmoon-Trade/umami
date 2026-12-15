import type { OverviewMetric } from '@/components/hooks/queries/useOverviewQuery';
import type { WebsiteStatsData } from '@/components/hooks/queries/useWebsiteStatsQuery';
import { formatLongCurrency, formatLongNumber, formatShortTime } from '@/lib/format';

type Totals = Omit<WebsiteStatsData, 'comparison'>;

export interface OverviewMetricConfig {
  /** Key in `labels` for the card title. */
  label: string;
  /** Key in `labels` for the line under the chart title. */
  description: string;
  value: (totals: Totals) => number;
  format: (n: number) => string;
  /** Lower is better, so a drop is shown green. */
  reverseColors?: boolean;
}

const formatDuration = (n: number) =>
  `${n < 0 ? '-' : ''}${formatShortTime(Math.abs(~~n), ['m', 's'], ' ')}`;

/** The cards in display order, three per row. */
export const OVERVIEW_METRICS: Record<OverviewMetric, OverviewMetricConfig> = {
  visitors: {
    label: 'visitors',
    description: 'overviewVisitors',
    value: t => t.visitors,
    format: formatLongNumber,
  },
  pageviews: {
    label: 'pageViews',
    description: 'overviewPageviews',
    value: t => t.pageviews,
    format: formatLongNumber,
  },
  wallets: {
    label: 'wallets',
    description: 'overviewWallets',
    value: t => t.wallets,
    format: formatLongNumber,
  },
  transactions: {
    label: 'transactions',
    description: 'overviewTransactions',
    value: t => t.transactions,
    format: formatLongNumber,
  },
  visits: {
    label: 'sessions',
    description: 'overviewVisits',
    value: t => t.visits,
    format: formatLongNumber,
  },
  duration: {
    label: 'sessionDuration',
    description: 'overviewDuration',
    value: t => (t.visits ? t.totaltime / t.visits : 0),
    format: formatDuration,
  },
  bounceRate: {
    label: 'bounceRate',
    description: 'overviewBounceRate',
    value: t => (t.visits ? (Math.min(t.visits, t.bounces) / t.visits) * 100 : 0),
    format: n => `${Math.round(n)}%`,
    reverseColors: true,
  },
  volume: {
    label: 'volume',
    description: 'overviewVolume',
    value: t => t.volume,
    format: n => formatLongCurrency(n, 'USD'),
  },
};

export const OVERVIEW_METRIC_KEYS = Object.keys(OVERVIEW_METRICS) as OverviewMetric[];

/** Rates and averages do not add up across groups: one line, no breakdown. */
export const UNSPLIT_METRICS: OverviewMetric[] = ['duration', 'bounceRate'];
