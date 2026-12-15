import { z } from 'zod';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { badRequest, json, unauthorized } from '@/lib/response';
import { filterParams, withDateRange } from '@/lib/schema';
import { canViewWebsiteSection } from '@/permissions';
import {
  getOverviewSeries,
  getOverviewTable,
  OVERVIEW_BREAKDOWNS,
  OVERVIEW_METRICS,
  OVERVIEW_TABLE_METRICS,
  OVERVIEW_TABLE_TYPES,
  type OverviewPoint,
  type TableMetric,
  UNSPLIT_METRICS,
} from '@/queries/sql';

/** Groups beyond this many are summed into "other". */
const TOP_GROUPS = 5;

/**
 * Gmoon: series for the overview. `metric=all` gives every card's sparkline (no breakdown); a single metric gives
 * the chart, split into the largest groups of `breakdown` plus "other". With `table`, a panel under the chart: the
 * metric over the whole range per row of that type.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const schema = withDateRange({
    ...filterParams,
    metric: z.enum([...OVERVIEW_METRICS, 'all']),
    breakdown: z.enum(OVERVIEW_BREAKDOWNS).optional(),
    table: z.enum(OVERVIEW_TABLE_TYPES).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  });

  const { auth, query, error } = await parseRequest(request, schema);

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canViewWebsiteSection(auth, websiteId, ['overview', 'compare']))) {
    return unauthorized();
  }

  const filters = await getQueryFilters(query, websiteId);
  const { metric, breakdown = 'none', table, limit } = query;

  if (table) {
    if (!OVERVIEW_TABLE_METRICS.includes(metric as TableMetric)) {
      return badRequest({ message: `metric ${metric} has no table` });
    }

    return json(await getOverviewTable(websiteId, filters, metric as TableMetric, table, limit));
  }

  if (metric === 'all') {
    const series = await Promise.all(
      OVERVIEW_METRICS.map(m => getOverviewSeries(websiteId, filters, m, 'none')),
    );

    return json(
      Object.fromEntries(
        OVERVIEW_METRICS.map((m, i) => [m, series[i].map(({ x, y }) => ({ x, y }))]),
      ),
    );
  }

  const split = UNSPLIT_METRICS.includes(metric) ? 'none' : breakdown;
  const points = await getOverviewSeries(websiteId, filters, metric, split);

  return json({ metric, breakdown: split, groups: topGroups(points) });
}

/** The largest groups by their total over the range, the rest summed per bucket into "other". */
function topGroups(points: OverviewPoint[]) {
  const totals = new Map<string, number>();

  for (const { group, y } of points) {
    totals.set(group, (totals.get(group) ?? 0) + y);
  }

  const ranked = [...totals].sort((a, b) => b[1] - a[1]).map(([group]) => group);
  const top = new Set(ranked.slice(0, TOP_GROUPS));
  const groups = new Map<string, Map<string, number>>();

  for (const { x, group, y } of points) {
    const key = top.has(group) ? group : '__other__';
    const series = groups.get(key) ?? new Map<string, number>();
    series.set(x, (series.get(x) ?? 0) + y);
    groups.set(key, series);
  }

  return [...ranked.filter(g => top.has(g)), ...(groups.has('__other__') ? ['__other__'] : [])].map(
    group => ({
      group,
      data: [...groups.get(group)].map(([x, y]) => ({ x, y })),
    }),
  );
}
