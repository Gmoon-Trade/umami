import { Column, FloatingTooltip, ListItem, Row, Select, Text, useTheme } from '@umami/react-zen';
import { colord } from 'colord';
import { memo, type ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { Chart } from '@/components/charts/Chart';
import type { ChartAnnotation } from '@/components/charts/ChartAnnotationMarkers';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import {
  useBarDrillDown,
  useCountryNames,
  useDateParameters,
  useDateRange,
  useLocale,
  useMessages,
  useNavigation,
  useTimezone,
  useWebsiteAnnotationsQuery,
} from '@/components/hooks';
import {
  type OverviewBreakdown,
  type OverviewMetric,
  useOverviewSeriesQuery,
} from '@/components/hooks/queries/useOverviewQuery';
import { UnitFilter } from '@/components/input/UnitFilter';
import { type AnnotationRange, getAnnotationDateRangeValue } from '@/lib/annotations';
import { renderDateLabels } from '@/lib/charts';
import { getThemeColors } from '@/lib/colors';
import { CHART_COLORS } from '@/lib/constants';
import { DATE_FORMATS, DATE_FUNCTIONS, formatDate, generateTimeSeries } from '@/lib/date';
import { OVERVIEW_METRICS, UNSPLIT_METRICS } from './metricConfig';

const BREAKDOWNS: { id: OverviewBreakdown; label: string }[] = [
  { id: 'channel', label: 'channel' },
  { id: 'referrer', label: 'referrer' },
  { id: 'utmSource', label: 'utmSource' },
  { id: 'utmCampaign', label: 'utmCampaign' },
  { id: 'country', label: 'country' },
  { id: 'device', label: 'device' },
  { id: 'walletApp', label: 'walletApp' },
  { id: 'none', label: 'none' },
];

const OTHER = '__other__';
const OTHER_COLOR = '#9ca3af';

const TOOLTIP_DATE_FORMATS: Record<string, string> = {
  minute: 'p',
  hour: 'p - PP',
  day: 'PPPP',
  week: 'PPPP',
  month: 'LLLL yyyy',
  year: 'yyyy',
};

interface TooltipState {
  title: string;
  /** `share`: the row's part of the bucket total, for split charts. */
  rows: { label: string; color: string; value: string; share?: string }[];
  total?: string;
}

/**
 * Gmoon: the overview chart, Formo style. The selected card's metric as stacked areas, split by a breakdown
 * (channel by default) into the largest groups plus "Other". Rates and averages are one line. Notes and a click
 * on a day (zoom into it) work as on Umami's own chart.
 */
export function OverviewChart({
  websiteId,
  metric,
  breakdown,
  onBreakdownChange,
  onAnnotationMoreClick,
  legendActions,
}: {
  websiteId: string;
  metric: OverviewMetric;
  breakdown: OverviewBreakdown;
  onBreakdownChange: (breakdown: OverviewBreakdown) => void;
  onAnnotationMoreClick?: (range: AnnotationRange) => void;
  legendActions?: ReactNode;
}) {
  const { t, labels } = useMessages();
  const { theme } = useTheme();
  const { locale, dateLocale } = useLocale();
  const { countryNames } = useCountryNames(locale);
  const { timezone, fromUtc, toUtc } = useTimezone();
  const { dateRange } = useDateRange({ timezone });
  const { startDate, endDate, unit, value: rangeValue } = dateRange;
  const { startAt, endAt } = useDateParameters();
  const { router, updateParams } = useNavigation();
  const { colors } = useMemo(() => getThemeColors(theme), [theme]);
  const config = OVERVIEW_METRICS[metric];
  const unsplit = UNSPLIT_METRICS.includes(metric);
  const { data, isLoading, isFetching, error } = useOverviewSeriesQuery(
    websiteId,
    metric,
    unsplit ? 'none' : breakdown,
  );
  const { data: annotationData } = useWebsiteAnnotationsQuery(
    websiteId,
    { startAt, endAt, pageSize: 1000 },
    { enabled: !!websiteId },
  );

  const groupLabel = useCallback(
    (group: string, by: OverviewBreakdown) => {
      if (group === OTHER) return t(labels.other);
      if (by === 'none') return t(labels[config.label]);

      switch (by) {
        case 'channel':
          return labels[group] ? t(labels[group]) : group;
        case 'referrer':
          return group || t(labels.direct);
        case 'country':
          return group ? countryNames[group] || group : t(labels.unknown);
        case 'device':
          return group ? (labels[group] ? t(labels[group]) : group) : t(labels.unknown);
        case 'walletApp':
          return group || t(labels.noWallet);
        default:
          return group || t(labels.notSet);
      }
    },
    [t, labels, config.label, countryNames],
  );

  const chartData = useMemo(() => {
    if (!data) return null;

    return {
      __id: Date.now(),
      datasets: data.groups.map(({ group, data: points }, i) => {
        const color = group === OTHER ? OTHER_COLOR : CHART_COLORS[i % CHART_COLORS.length];
        const series = generateTimeSeries(points, startDate, endDate, unit, dateLocale);

        return {
          type: 'line',
          label: groupLabel(group, data.breakdown),
          // Stacked areas need a number in every bucket; a rate has no value without visits.
          data: unsplit ? series : series.map(p => ({ ...p, y: p.y ?? 0 })),
          fill: unsplit || i === 0 ? 'origin' : '-1',
          backgroundColor: colord(color)
            .alpha(unsplit ? 0.12 : 0.3)
            .toRgbString(),
          borderColor: color,
          borderWidth: 2,
          // A single line may have lone points between buckets without visits.
          pointRadius: unsplit ? 3 : 0,
          pointHoverRadius: 4,
          pointBackgroundColor: color,
          tension: 0,
          spanGaps: true,
        };
      }),
    };
  }, [data, startDate, endDate, unit, dateLocale, unsplit, groupLabel]);

  const annotations = useMemo<ChartAnnotation[]>(() => {
    const isSubDayUnit = unit === 'hour' || unit === 'minute';
    const canDrill = unit !== 'hour' && unit !== 'minute';

    return (annotationData?.data || [])
      .filter(({ allDay }) => !isSubDayUnit || allDay === false)
      .map(({ id, date, note, allDay }) => {
        const annotationDate = fromUtc(new Date(date));

        return {
          id,
          date: annotationDate,
          markerDate: DATE_FUNCTIONS[unit].start(annotationDate),
          label: note,
          allDay,
          isClickable: canDrill,
          isGroupClickable: unit === 'month',
        };
      });
  }, [annotationData, unit, fromUtc]);

  const handleAnnotationClick = useCallback(
    (list: ChartAnnotation[]) => {
      const [annotation] = list;
      router.push(
        updateParams({
          date: getAnnotationDateRangeValue(annotation.date, annotation.allDay !== false),
          offset: undefined,
        }),
      );
    },
    [router, updateParams],
  );

  const handleAnnotationMoreClick = useCallback(
    (list: ChartAnnotation[]) => {
      const markerDate = list[0].markerDate || list[0].date;
      const { start, end } = DATE_FUNCTIONS[unit];

      onAnnotationMoreClick?.({
        startAt: +toUtc(start(markerDate)),
        endAt: +toUtc(end(markerDate)),
      });
    },
    [toUtc, onAnnotationMoreClick, unit],
  );

  const drill = useBarDrillDown(unit, true);
  const drillRef = useRef(drill);
  drillRef.current = drill;

  const format = config.format;
  const formatRef = useRef(format);
  formatRef.current = format;

  const chartOptions: any = useMemo(
    () => ({
      __id: Date.now(),
      interaction: { mode: 'index', intersect: false },
      onClick: (_event: unknown, elements: { index: number }[]) => {
        if (elements.length && drillRef.current) {
          const { add, start } = DATE_FUNCTIONS[unit];
          drillRef.current(add(start(startDate), elements[0].index));
        }
      },
      onHover: (event: { native?: { target?: HTMLElement } }, elements: unknown[]) => {
        if (event.native?.target) {
          event.native.target.style.cursor =
            elements.length && drillRef.current ? 'pointer' : 'default';
        }
      },
      scales: {
        x: {
          type: 'timeseries',
          min: formatDate(startDate, DATE_FORMATS[unit], locale),
          max: formatDate(endDate, DATE_FORMATS[unit], locale),
          time: { unit },
          grid: { display: false },
          border: { color: colors.chart.line },
          ticks: {
            color: colors.chart.text,
            autoSkip: true,
            maxRotation: 0,
            callback: renderDateLabels(unit, locale),
          },
        },
        y: {
          min: 0,
          beginAtZero: true,
          stacked: !unsplit,
          grid: { color: colors.chart.line },
          border: { display: false },
          ticks: {
            color: colors.chart.text,
            maxTicksLimit: 5,
            callback: (label: string) => formatRef.current(+label),
          },
        },
      },
    }),
    [startDate, endDate, unit, locale, colors, unsplit],
  );

  const rangeText = `${formatDate(startDate, 'd MMM yyyy', locale)} - ${formatDate(endDate, 'd MMM yyyy', locale)}`;

  return (
    <Column gap="4">
      <Row justifyContent="space-between" alignItems="flex-start" gap="4" wrap="wrap">
        <Column gap="1">
          <Text size="lg" weight="bold">
            {t(labels[config.label])}
          </Text>
          <Text color="muted">{t(labels[config.description])}</Text>
        </Column>
        <Column gap="2" alignItems="flex-end">
          <Row gap="2" alignItems="center">
            {!unsplit && (
              <Select
                value={breakdown}
                onChange={value => onBreakdownChange(value as OverviewBreakdown)}
                popoverProps={{ side: 'bottom', align: 'end' }}
                buttonProps={{ style: { minWidth: 150 } }}
              >
                {BREAKDOWNS.map(({ id, label }) => (
                  <ListItem key={id} id={id}>
                    {t(labels[label])}
                  </ListItem>
                ))}
              </Select>
            )}
            <UnitFilter />
          </Row>
          <Text size="sm" color="muted">
            {rangeText}
          </Text>
        </Column>
      </Row>
      <LoadingPanel
        data={chartData}
        isLoading={isLoading}
        isFetching={isFetching}
        error={error}
        minHeight="360px"
      >
        {chartData && (
          <StackedChart
            key={`${rangeValue}:${metric}:${unsplit ? 'none' : breakdown}`}
            chartData={chartData}
            baseOptions={chartOptions}
            format={format}
            unit={unit}
            startDate={startDate}
            locale={locale}
            unsplit={unsplit}
            annotations={annotations}
            onAnnotationClick={handleAnnotationClick}
            onAnnotationMoreClick={onAnnotationMoreClick ? handleAnnotationMoreClick : undefined}
            legendActions={legendActions}
          />
        )}
      </LoadingPanel>
    </Column>
  );
}

const MemoChart = memo(Chart);

/**
 * The canvas and its tooltip. The tooltip state lives here, not in OverviewChart: Chart.js reports the hover on every
 * mouse move, and re-rendering the whole panel each time rebuilt the chart, which jittered and dropped the tooltip.
 */
const StackedChart = memo(function StackedChart({
  chartData,
  baseOptions,
  format,
  unit,
  startDate,
  locale,
  unsplit,
  ...props
}: {
  chartData: any;
  baseOptions: any;
  format: (n: number) => string;
  unit: string;
  startDate: Date;
  locale: string;
  unsplit: boolean;
  annotations?: ChartAnnotation[];
  onAnnotationClick?: (list: ChartAnnotation[]) => void;
  onAnnotationMoreClick?: (list: ChartAnnotation[]) => void;
  legendActions?: ReactNode;
}) {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const handleTooltip = useCallback(
    ({ tooltip: model }: { tooltip: any }) => {
      if (!model.opacity || !model.dataPoints?.length) {
        setTooltip(null);
        return;
      }

      const points = [...model.dataPoints].reverse();
      // Empty buckets carry only a formatted label, which does not parse back for every unit, so the date comes
      // from the bucket's position, as in the click-to-zoom.
      const { add, start } = DATE_FUNCTIONS[unit];
      const date = add(start(startDate), points[0].dataIndex);
      const total = points.reduce((sum: number, p: any) => sum + (p.raw?.y ?? 0), 0);

      const next: TooltipState = {
        title: formatDate(date, TOOLTIP_DATE_FORMATS[unit] ?? 'PPPP', locale),
        rows: points.map((p: any) => ({
          label: p.dataset.label,
          color: p.dataset.borderColor,
          value: format(p.raw?.y ?? 0),
          share:
            !unsplit && points.length > 1
              ? `${(total ? ((p.raw?.y ?? 0) / total) * 100 : 0).toFixed(1)}%`
              : undefined,
        })),
        total: !unsplit && points.length > 1 ? format(total) : undefined,
      };

      // Called on every mouse move: keep the same state while the hovered bucket is the same.
      setTooltip(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    },
    [unit, locale, unsplit, format, startDate],
  );

  const chartOptions = useMemo(
    () => ({
      ...baseOptions,
      plugins: {
        legend: { display: false },
        tooltip: { enabled: false, mode: 'index', intersect: false, external: handleTooltip },
      },
    }),
    [baseOptions, handleTooltip],
  );

  return (
    <>
      <MemoChart
        {...props}
        type="line"
        chartData={chartData}
        chartOptions={chartOptions}
        onTooltip={handleTooltip}
        height="360px"
      />
      {tooltip && <OverviewTooltip {...tooltip} />}
    </>
  );
});

function OverviewTooltip({ title, rows, total }: TooltipState) {
  const { t, labels } = useMessages();

  return (
    <FloatingTooltip style={{ backgroundColor: 'transparent', padding: 0 }}>
      <Column
        gap="2"
        style={{
          backgroundColor: 'rgba(0,0,0,0.85)',
          borderRadius: 6,
          color: 'white',
          padding: '12px 14px',
          minWidth: 180,
          fontSize: 12,
        }}
      >
        <span style={{ opacity: 0.8 }}>{title}</span>
        {rows.map(row => (
          <Row key={row.label} justifyContent="space-between" gap="4" alignItems="center">
            <Row gap="2" alignItems="center">
              <span
                style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: row.color }}
                aria-hidden
              />
              <span>{row.label}</span>
            </Row>
            <Row gap="3" alignItems="center">
              <span style={{ fontWeight: 600 }}>{row.value}</span>
              {row.share && (
                <span style={{ opacity: 0.7, minWidth: 44, textAlign: 'right' }}>{row.share}</span>
              )}
            </Row>
          </Row>
        ))}
        {total && (
          <Row
            justifyContent="space-between"
            gap="4"
            style={{ borderTop: '1px solid rgba(255,255,255,0.2)', paddingTop: 6 }}
          >
            <span>{t(labels.total)}</span>
            <span style={{ fontWeight: 600 }}>{total}</span>
          </Row>
        )}
      </Column>
    </FloatingTooltip>
  );
}
