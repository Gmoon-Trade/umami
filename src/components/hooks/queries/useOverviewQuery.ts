import type { ReactQueryOptions } from '@/lib/types';
import { useApi } from '../useApi';
import { useDateParameters } from '../useDateParameters';
import { useFilterParameters } from '../useFilterParameters';

/** Gmoon: the overview cards and chart. Keys match src/queries/sql/overview/getOverviewStats.ts. */
export type OverviewMetric =
  | 'visitors'
  | 'pageviews'
  | 'wallets'
  | 'transactions'
  | 'visits'
  | 'duration'
  | 'bounceRate'
  | 'volume';

export type OverviewBreakdown =
  | 'none'
  | 'channel'
  | 'referrer'
  | 'utmSource'
  | 'utmCampaign'
  | 'country'
  | 'device'
  | 'walletApp';

export type OverviewPoint = { x: string; y: number };

/** What a panel under the chart counts. */
export type TableMetric = 'visitors' | 'visits' | 'wallets' | 'transactions' | 'volume';

/** The rows a panel lists; sources and the wallet app are first touch (see getOverviewTable). */
export type OverviewTableType =
  | 'path'
  | 'entry'
  | 'exit'
  | 'channel'
  | 'referrer'
  | 'utm'
  | 'referral'
  | 'country'
  | 'device'
  | 'os'
  | 'browser'
  | 'walletApp';

export type OverviewSparklines = Record<OverviewMetric, OverviewPoint[]>;

export interface OverviewSeries {
  metric: OverviewMetric;
  breakdown: OverviewBreakdown;
  /** The largest groups first; "__other__" sums the rest. */
  groups: { group: string; data: OverviewPoint[] }[];
}

function useOverviewQuery<T>(
  websiteId: string,
  params: Record<string, string>,
  options?: ReactQueryOptions<T>,
) {
  const { get, useQuery } = useApi();
  const { startAt, endAt, unit, timezone } = useDateParameters();
  const filters = useFilterParameters();

  return useQuery<T>({
    queryKey: [
      'websites:overview',
      { websiteId, startAt, endAt, unit, timezone, ...params, ...filters },
    ],
    queryFn: () =>
      get(`/websites/${websiteId}/overview`, {
        startAt,
        endAt,
        unit,
        timezone,
        ...params,
        ...filters,
      }),
    enabled: !!websiteId,
    ...options,
  });
}

/** Every card's series, for the sparklines. */
export function useOverviewSparklinesQuery(websiteId: string) {
  return useOverviewQuery<OverviewSparklines>(websiteId, { metric: 'all' });
}

/** One metric split by a breakdown, for the chart. */
export function useOverviewSeriesQuery(
  websiteId: string,
  metric: OverviewMetric,
  breakdown: OverviewBreakdown,
) {
  return useOverviewQuery<OverviewSeries>(websiteId, { metric, breakdown });
}

/** One panel under the chart: the metric over the range per row of `table`. */
export function useOverviewTableQuery(
  websiteId: string,
  metric: TableMetric,
  table: OverviewTableType,
) {
  return useOverviewQuery<OverviewPoint[]>(websiteId, { metric, table, limit: '100' });
}
