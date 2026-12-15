import clickhouse from '@/lib/clickhouse';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
import prisma from '@/lib/prisma';
import type { QueryFilters } from '@/lib/types';

export type RetentionUnit = 'day' | 'week' | 'month';

export interface RetentionParameters {
  startDate: Date;
  endDate: Date;
  timezone?: string;
  /** Gmoon: the period of a cohort and of its columns. Default day. */
  retentionUnit?: RetentionUnit;
  /** Gmoon: the event that puts a user into a cohort, the first time ever; any event when empty. */
  startEvent?: string;
  /** Gmoon: the events that count as coming back, names separated by commas; any event when empty. */
  returnEvent?: string;
}

export interface RetentionResult {
  date: string;
  /** The period after the cohort's own (0 = the cohort itself), in retentionUnit. */
  day: number;
  visitors: number;
  returnVisitors: number;
  percentage: number;
}

/** Gmoon: how many periods after the cohort are counted. */
export const RETENTION_PERIODS: Record<RetentionUnit, number> = { day: 31, week: 26, month: 12 };

export async function getRetention(
  ...args: [websiteId: string, parameters: RetentionParameters, filters: QueryFilters]
): Promise<RetentionResult[]> {
  return runQuery({
    [PRISMA]: () => relationalQuery(...args),
    [CLICKHOUSE]: () => clickhouseQuery(...args),
  });
}

function getPeriodDiffSQL(unit: RetentionUnit, later: string, earlier: string): string {
  if (unit === 'month') {
    return `((extract(year from ${later}) - extract(year from ${earlier})) * 12 + extract(month from ${later}) - extract(month from ${earlier}))::int`;
  }

  const days = `(${later}::date - ${earlier}::date)`;

  return unit === 'week' ? `(${days} / 7)` : days;
}

/**
 * Gmoon: retention of users, not sessions. A user is the wallet behind a session (every device, network and month of
 * one wallet is one user), or the session itself when it never identified. A user enters the cohort of the period of
 * their first ever start event; the date range picks the cohorts, and coming back is counted up to today. Filters and
 * a saved cohort pick who enters: they apply to the start event.
 */
async function relationalQuery(
  websiteId: string,
  parameters: RetentionParameters,
  filters: QueryFilters,
): Promise<RetentionResult[]> {
  const { startDate, endDate, timezone, startEvent, returnEvent } = parameters;
  const unit: RetentionUnit = ['week', 'month'].includes(parameters.retentionUnit)
    ? parameters.retentionUnit
    : 'day';
  const { getUserKeySQL, rawQuery, parseFilters } = prisma;
  const tz = timezone && !['UTC', 'Etc/UTC'].includes(timezone) ? timezone : 'UTC';

  const { filterQuery, cohortQuery, queryParams } = parseFilters({
    ...filters,
    websiteId,
    startDate,
    endDate,
    timezone,
  });

  const periodStart = (column: string) => `date_trunc('${unit}', ${column} at time zone '${tz}')`;
  const startEventQuery = startEvent ? 'and website_event.event_name = {{startEvent}}' : '';
  const returnEvents = (returnEvent ?? '')
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);
  const returnEventQuery = returnEvents.length
    ? 'and later_event.event_name = any({{returnEvents}}::varchar[])'
    : '';

  return rawQuery(
    `
    WITH entry AS (
      select distinct on (user_key) user_key, event_id, created_at
      from (
        select ${getUserKeySQL('session')} as user_key, website_event.event_id, website_event.created_at
        from website_event
        join session on session.session_id = website_event.session_id
          and session.website_id = website_event.website_id
        where website_event.website_id = {{websiteId::uuid}}
          and website_event.created_at <= {{endDate}}
          ${startEventQuery}
      ) user_event
      order by user_key, created_at
    ),
    cohort_items AS (
      select entry.user_key, entry.created_at as entry_at, ${periodStart('entry.created_at')} as cohort_date
      from entry
      join website_event on website_event.event_id = entry.event_id
      join session on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
      ${cohortQuery}
      where website_event.website_id = {{websiteId::uuid}}
        and entry.created_at between {{startDate}} and {{endDate}}
        ${filterQuery}
    ),
    user_activities AS (
      select distinct cohort_items.user_key,
        ${getPeriodDiffSQL(unit, periodStart('later_event.created_at'), 'cohort_items.cohort_date')} as period_number
      from cohort_items
      join session later_session on ${getUserKeySQL('later_session')} = cohort_items.user_key
        and later_session.website_id = {{websiteId::uuid}}
      join website_event later_event on later_event.session_id = later_session.session_id
        and later_event.website_id = later_session.website_id
      where later_event.created_at > cohort_items.entry_at
        ${returnEventQuery}
    ),
    cohort_size AS (
      select cohort_date, count(*)::int as visitors
      from cohort_items
      group by 1
    ),
    period_counts AS (
      select cohort_items.cohort_date, user_activities.period_number, count(*)::int as visitors
      from user_activities
      join cohort_items on cohort_items.user_key = user_activities.user_key
      where user_activities.period_number between 1 and ${RETENTION_PERIODS[unit]}
      group by 1, 2
    )
    select to_char(cohort_size.cohort_date, 'YYYY-MM-DD"T"HH24:00:00"Z"') as date,
      0 as day,
      cohort_size.visitors,
      cohort_size.visitors as "returnVisitors",
      100.0 as percentage
    from cohort_size
    union all
    select to_char(period_counts.cohort_date, 'YYYY-MM-DD"T"HH24:00:00"Z"') as date,
      period_counts.period_number as day,
      cohort_size.visitors,
      period_counts.visitors as "returnVisitors",
      period_counts.visitors::float * 100 / cohort_size.visitors as percentage
    from period_counts
    join cohort_size on cohort_size.cohort_date = period_counts.cohort_date
    order by 1, 2`,
    { ...queryParams, startEvent, returnEvents },
  );
}

async function clickhouseQuery(
  websiteId: string,
  parameters: RetentionParameters,
  filters: QueryFilters,
): Promise<RetentionResult[]> {
  const { startDate, endDate, timezone } = parameters;
  const { getDateSQL, rawQuery, parseFilters } = clickhouse;
  const unit = 'day';

  const { filterQuery, cohortQuery, queryParams } = parseFilters({
    ...filters,
    websiteId,
    startDate,
    endDate,
    timezone,
  });

  return rawQuery(
    `
    WITH cohort_items AS (
      select
        min(${getDateSQL('created_at', unit, timezone)}) as cohort_date,
        session_id
      from website_event
      ${cohortQuery}
      where website_id = {websiteId:UUID}
        and created_at between {startDate:DateTime64} and {endDate:DateTime64}
        ${filterQuery}
      group by session_id
    ),
    user_activities AS (
      select distinct
        website_event.session_id as session_id,
        toInt32(dateDiff('day',
          toDate(parseDateTimeBestEffort(cohort_items.cohort_date)),
          toDate(parseDateTimeBestEffort(${getDateSQL('created_at', unit, timezone)}))
        )) as day_number
      from website_event
      join cohort_items
      on website_event.session_id = cohort_items.session_id
      where website_id = {websiteId:UUID}
        and created_at between {startDate:DateTime64} and {endDate:DateTime64}
    ),
    cohort_size as (
      select cohort_date,
        count(*) as visitors
      from cohort_items
      group by 1
      order by 1
    ),
    cohort_date as (
      select
        c.cohort_date,
        a.day_number,
        count(*) as visitors
      from user_activities a
      join cohort_items c
      on a.session_id = c.session_id
      group by 1, 2
    )
    select
      c.cohort_date as date,
      c.day_number as day,
      s.visitors as visitors,
      c.visitors returnVisitors,
      c.visitors * 100 / s.visitors as percentage
    from cohort_date c
    join cohort_size s
    on c.cohort_date = s.cohort_date
    where c.day_number <= 31
    order by 1, 2`,
    queryParams,
  );
}
