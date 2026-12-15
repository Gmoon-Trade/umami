import { useMemo } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { useDateRange, useLocale, useMessages, useTimezone } from '@/components/hooks';
import {
  type OverviewMetric,
  useOverviewSparklinesQuery,
} from '@/components/hooks/queries/useOverviewQuery';
import { useWebsiteStatsQuery } from '@/components/hooks/queries/useWebsiteStatsQuery';
import { generateTimeSeries } from '@/lib/date';
import { OVERVIEW_METRIC_KEYS, OVERVIEW_METRICS } from './metricConfig';
import styles from './OverviewMetrics.module.css';

/**
 * Gmoon: the overview's metric cards, Formo style. Each shows the total, the change against the previous period
 * and a sparkline; clicking one puts its metric on the chart below.
 */
export function OverviewMetrics({
  websiteId,
  selected,
  onSelect,
}: {
  websiteId: string;
  selected: OverviewMetric;
  onSelect: (metric: OverviewMetric) => void;
}) {
  const { timezone } = useTimezone();
  const { isAllTime, dateRange } = useDateRange({ timezone });
  const { t, labels, getErrorMessage } = useMessages();
  const { dateLocale } = useLocale();
  const stats = useWebsiteStatsQuery({ websiteId });
  const sparks = useOverviewSparklinesQuery(websiteId);
  const { startDate, endDate, unit } = dateRange;

  const lines = useMemo(() => {
    if (!sparks.data) return null;

    return Object.fromEntries(
      OVERVIEW_METRIC_KEYS.map(metric => [
        metric,
        generateTimeSeries(sparks.data[metric] ?? [], startDate, endDate, unit, dateLocale).map(
          ({ y }) => y,
        ),
      ]),
    ) as Record<OverviewMetric, (number | null)[]>;
  }, [sparks.data, startDate, endDate, unit, dateLocale]);

  const { data } = stats;

  return (
    <LoadingPanel
      data={data}
      isLoading={stats.isLoading}
      isFetching={stats.isFetching}
      error={getErrorMessage(stats.error)}
      minHeight="240px"
    >
      {data && (
        <div className={styles.frame}>
          <div className={styles.grid}>
            {OVERVIEW_METRIC_KEYS.map(metric => {
              const { label, value, format, reverseColors } = OVERVIEW_METRICS[metric];
              const current = value(data);
              const previous = value(data.comparison);

              return (
                <button
                  key={metric}
                  type="button"
                  className={[styles.card, metric === selected && styles.selected]
                    .filter(Boolean)
                    .join(' ')}
                  aria-pressed={metric === selected}
                  onClick={() => onSelect(metric)}
                >
                  <div className={styles.head}>
                    <span className={styles.label}>{t(labels[label])}</span>
                    {!isAllTime && (
                      <Change current={current} previous={previous} reverseColors={reverseColors} />
                    )}
                  </div>
                  <div className={styles.body}>
                    <span className={styles.value}>{format(current)}</span>
                    {lines && <Sparkline values={lines[metric]} />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </LoadingPanel>
  );
}

/** Percent change against the previous period; nothing to show when that period had no data. */
function Change({
  current,
  previous,
  reverseColors,
}: {
  current: number;
  previous: number;
  reverseColors?: boolean;
}) {
  if (!previous) return null;

  const pct = ((current - previous) / previous) * 100;
  const flat = Math.abs(pct) < 0.05;
  const good = reverseColors ? pct < 0 : pct > 0;
  const tone = flat ? styles.flat : good ? styles.good : styles.bad;

  return (
    <span className={`${styles.badge} ${tone}`}>
      {!flat && <span aria-hidden>{pct > 0 ? '▲' : '▼'}</span>}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

const SPARK_W = 64;
const SPARK_H = 28;

/** A small area chart of the metric over the range. Empty buckets are drawn as zero. */
function Sparkline({ values }: { values: (number | null)[] }) {
  if (values.length < 2) return null;

  const ys = values.map(v => v ?? 0);
  const max = Math.max(...ys);
  const min = Math.min(...ys);
  const span = max - min || 1;
  const step = SPARK_W / (ys.length - 1);
  const points = ys.map((y, i) => [i * step, SPARK_H - 2 - ((y - min) / span) * (SPARK_H - 4)]);
  const line = points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join('');
  const area = `${line}L${SPARK_W},${SPARK_H}L0,${SPARK_H}Z`;

  return (
    <svg
      className={styles.spark}
      width={SPARK_W}
      height={SPARK_H}
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      aria-hidden
    >
      <path d={area} fill="currentColor" fillOpacity={0.12} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}
