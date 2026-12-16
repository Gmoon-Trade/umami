import {
  EMAIL_DOMAINS,
  EVENT_TYPE,
  LLM_DOMAINS,
  PAID_AD_PARAMS,
  SEARCH_DOMAINS,
  SHOPPING_DOMAINS,
  SOCIAL_DOMAINS,
  VIDEO_DOMAINS,
} from '@/lib/constants';
import prisma from '@/lib/prisma';
import type { QueryFilters } from '@/lib/types';

/**
 * Gmoon: the overview's wallet metrics and the series behind its cards and chart. Postgres only, like the rest of
 * the fork (prod Umami runs on Postgres).
 */

/** Every confirmed onchain transaction the front reports (see the event schema sheet). */
export const TX_EVENTS = [
  'buy_tx_confirmed',
  'sell_tx_confirmed',
  'coin_create_tx_confirmed',
  'vault_deposit_tx_confirmed',
  'vault_withdraw_tx_confirmed',
  'claim_tx_confirmed',
];

/**
 * Volume counts the trades that pay a fee: buys, sells and the creator's dev buy in the creation transaction (the
 * Hook takes the coin's base fee on it too). A creation without a dev buy carries amount_usd 0.
 */
export const VOLUME_EVENTS = ['buy_tx_confirmed', 'sell_tx_confirmed', 'coin_create_tx_confirmed'];

export const OVERVIEW_METRICS = [
  'visitors',
  'pageviews',
  'wallets',
  'transactions',
  'visits',
  'duration',
  'bounceRate',
  'volume',
] as const;

export type OverviewMetric = (typeof OVERVIEW_METRICS)[number];

export const OVERVIEW_BREAKDOWNS = [
  'none',
  'channel',
  'referrer',
  'utmSource',
  'utmCampaign',
  'country',
  'device',
  'walletApp',
] as const;

export type OverviewBreakdown = (typeof OVERVIEW_BREAKDOWNS)[number];

/** Rates and averages do not add up across groups, so they are drawn as one line. */
export const UNSPLIT_METRICS: OverviewMetric[] = ['duration', 'bounceRate'];

const sqlList = (values: string[]) => values.map(v => `'${v.replace(/'/g, "''")}'`).join(', ');

const PAGE_EVENTS = `website_event.event_type not in (${EVENT_TYPE.customEvent}, ${EVENT_TYPE.performance})`;

const RANGE_PAGE_EVENTS = `
  select website_event.*
  from website_event
  where website_event.website_id = {{websiteId::uuid}}
    and website_event.created_at between {{startDate}} and {{endDate}}
    and ${PAGE_EVENTS}`;

export interface OverviewWalletStats {
  wallets: number;
  transactions: number;
  volume: number;
}

/** Totals for the range: wallets seen, confirmed transactions and trade volume in USD. */
export async function getWalletStats(
  websiteId: string,
  filters: QueryFilters,
): Promise<OverviewWalletStats> {
  const { parseFilters, rawQuery } = prisma;
  const { filterQuery, joinSessionQuery, cohortQuery, excludeBounceQuery, queryParams } =
    parseFilters({ ...filters, websiteId }, { joinSession: true });

  const [row] = await rawQuery(
    `
    select
      count(distinct session.distinct_id) as "wallets",
      count(*) filter (
        where website_event.event_type = ${EVENT_TYPE.customEvent}
          and website_event.event_name in (${sqlList(TX_EVENTS)})
      ) as "transactions",
      coalesce(sum(volume_data.number_value), 0) as "volume"
    from website_event
    ${cohortQuery}
    ${excludeBounceQuery}
    ${joinSessionQuery}
    ${volumeJoin()}
    where website_event.website_id = {{websiteId::uuid}}
      and website_event.created_at between {{startDate}} and {{endDate}}
      and website_event.event_type != ${EVENT_TYPE.performance}
      ${filterQuery}
    `,
    queryParams,
    'getWalletStats',
  );

  return {
    wallets: Number(row?.wallets ?? 0),
    transactions: Number(row?.transactions ?? 0),
    volume: Number(row?.volume ?? 0),
  };
}

function volumeJoin() {
  return `
    left join event_data volume_data
      on volume_data.website_event_id = website_event.event_id
      and volume_data.data_key = 'amount_usd'
      and website_event.event_name in (${sqlList(VOLUME_EVENTS)})`;
}

/** Each metric over the rows of the events query (aliased e), for one bucket or one group. */
const METRIC_SQL: Record<Exclude<OverviewMetric, 'duration' | 'bounceRate'>, string> = {
  visitors: `count(distinct e.user_key) filter (where e.event_type != ${EVENT_TYPE.customEvent})`,
  pageviews: `count(*) filter (where e.event_type != ${EVENT_TYPE.customEvent})`,
  visits: `count(distinct e.visit_id) filter (where e.event_type != ${EVENT_TYPE.customEvent})`,
  wallets: `count(distinct e.distinct_id)`,
  transactions: `count(*) filter (where e.event_type = ${EVENT_TYPE.customEvent} and e.event_name in (${sqlList(TX_EVENTS)}))`,
  volume: `coalesce(sum(e.amount), 0)`,
};

/** The range's events with the user behind each one, the session columns and, for volume, the trade amount. */
function eventsQuery(
  getUserKeySQL: (alias: string) => string,
  { filterQuery, joinSessionQuery, cohortQuery, excludeBounceQuery }: Record<string, any>,
  withVolume: boolean,
) {
  return `
    select
      website_event.session_id,
      website_event.visit_id,
      website_event.event_id,
      website_event.event_type,
      website_event.event_name,
      website_event.created_at,
      website_event.url_path,
      session.distinct_id,
      ${getUserKeySQL('session')} as user_key,
      session.country,
      session.device,
      session.os,
      session.browser
      ${withVolume ? ', volume_data.number_value as amount' : ''}
    from website_event
    ${cohortQuery}
    ${excludeBounceQuery}
    ${joinSessionQuery}
    ${withVolume ? volumeJoin() : ''}
    where website_event.website_id = {{websiteId::uuid}}
      and website_event.created_at between {{startDate}} and {{endDate}}
      and website_event.event_type != ${EVENT_TYPE.performance}
      ${filterQuery}`;
}

/** What the panels under the chart can count. Rates and averages are left out: they do not split into rows. */
export const OVERVIEW_TABLE_METRICS = [
  'visitors',
  'visits',
  'wallets',
  'transactions',
  'volume',
] as const;

export type TableMetric = (typeof OVERVIEW_TABLE_METRICS)[number];

/**
 * The rows the panels can list. Sources (channel, referrer, utm, referral) and the wallet app are first touch: a user
 * keeps the values of their first visit ever, so everything they do later counts for what brought them.
 */
export const OVERVIEW_TABLE_TYPES = [
  'path',
  'entry',
  'exit',
  'channel',
  'referrer',
  'utm',
  'referral',
  'country',
  'device',
  'os',
  'browser',
  'walletApp',
] as const;

export type OverviewTableType = (typeof OVERVIEW_TABLE_TYPES)[number];

export interface OverviewPoint {
  x: string;
  group: string;
  y: number;
}

/**
 * One metric per time bucket, split by a visit-level group (the channel, referrer or campaign that brought the
 * visit, the wallet app used in it) or a session column. Events belong to the group of the visit they happened in.
 */
export async function getOverviewSeries(
  websiteId: string,
  filters: QueryFilters,
  metric: OverviewMetric,
  breakdown: OverviewBreakdown,
): Promise<OverviewPoint[]> {
  const { timezone = 'utc', unit = 'day' } = filters;
  const { getDateSQL, getTimestampDiffSQL, getUserKeySQL, parseFilters, rawQuery } = prisma;
  const parsed = parseFilters({ ...filters, websiteId }, { joinSession: true });
  const { queryParams } = parsed;

  const events = eventsQuery(getUserKeySQL, parsed, metric === 'volume');

  if (UNSPLIT_METRICS.includes(metric)) {
    // Per visit, bucketed by the visit's first page view, the way the overview cards count them.
    const value =
      metric === 'bounceRate'
        ? `100.0 * sum(case when v.c = 1 and v.custom = 0 then 1 else 0 end) / nullif(count(*), 0)`
        : `sum(${getTimestampDiffSQL('v.min_time', 'v.max_time')}) / nullif(count(*), 0)`;

    return rawQuery(
      `
      with events as (${events})
      select ${getDateSQL('v.min_time', unit, timezone)} as x, '' as "group", ${value} as y
      from (
        select
          session_id,
          visit_id,
          sum(case when event_type != ${EVENT_TYPE.customEvent} then 1 else 0 end) as c,
          max(case when event_type = ${EVENT_TYPE.customEvent} then 1 else 0 end) as custom,
          min(case when event_type != ${EVENT_TYPE.customEvent} then created_at end) as min_time,
          max(case when event_type != ${EVENT_TYPE.customEvent} then created_at end) as max_time
        from events
        group by 1, 2
        having sum(case when event_type != ${EVENT_TYPE.customEvent} then 1 else 0 end) > 0
      ) v
      group by 1
      order by 1
      `,
      queryParams,
      'getOverviewSeries',
    ).then(toPoints);
  }

  const value = METRIC_SQL[metric as TableMetric];

  const { groupsQuery, groupColumn } = getGroups(breakdown);

  return rawQuery(
    `
    with events as (${events})
    ${groupsQuery ? `, groups as (${groupsQuery})` : ''}
    select
      ${getDateSQL('e.created_at', unit, timezone)} as x,
      ${groupColumn} as "group",
      ${value} as y
    from events e
    ${groupsQuery ? 'left join groups g on g.session_id = e.session_id and g.visit_id = e.visit_id' : ''}
    group by 1, 2
    order by 1
    `,
    queryParams,
    'getOverviewSeries',
  ).then(toPoints);
}

function toPoints(rows: any[]): OverviewPoint[] {
  return rows.map(({ x, group, y }) => ({ x, group: group ?? '', y: Number(y ?? 0) }));
}

/** The first non-empty value of a column within each visit of the range. */
function firstInVisit(column: string) {
  return `
    select
      session_id,
      visit_id,
      (array_agg(${column} order by created_at, event_id)
        filter (where coalesce(${column}, '') != ''))[1] as value
    from website_event
    where website_id = {{websiteId::uuid}}
      and created_at between {{startDate}} and {{endDate}}
      and ${PAGE_EVENTS}
    group by 1, 2`;
}

function getGroups(breakdown: OverviewBreakdown): { groupsQuery?: string; groupColumn: string } {
  switch (breakdown) {
    case 'country':
      return { groupColumn: `coalesce(e.country, '')` };
    case 'device':
      return { groupColumn: `coalesce(e.device, '')` };
    case 'referrer':
      // Own-domain referrers are internal navigation, not a source.
      return {
        groupsQuery: firstInVisit(
          `nullif(website_event.referrer_domain, regexp_replace(website_event.hostname, '^www.', ''))`,
        ),
        groupColumn: `coalesce(g.value, '')`,
      };
    case 'utmSource':
      return {
        groupsQuery: firstInVisit('website_event.utm_source'),
        groupColumn: `coalesce(g.value, '')`,
      };
    case 'utmCampaign':
      return {
        groupsQuery: firstInVisit('website_event.utm_campaign'),
        groupColumn: `coalesce(g.value, '')`,
      };
    case 'walletApp':
      // The wallet app named on the visit's first event that carries one (wallet_connected, tx events).
      return {
        groupsQuery: `
          select
            website_event.session_id,
            website_event.visit_id,
            (array_agg(event_data.string_value order by website_event.created_at))[1] as value
          from website_event
          join event_data
            on event_data.website_event_id = website_event.event_id
            and event_data.data_key = 'wallet'
          where website_event.website_id = {{websiteId::uuid}}
            and website_event.created_at between {{startDate}} and {{endDate}}
          group by 1, 2`,
        groupColumn: `coalesce(g.value, '')`,
      };
    case 'channel':
      return { groupsQuery: channelsQuery(), groupColumn: `coalesce(g.value, 'direct')` };
    default:
      return { groupColumn: `''` };
  }
}

/**
 * The channel of each visit, classified the way Umami's Channels report does. `source` gives the page events to
 * classify (website_event columns) and `keys` the columns to group by.
 */
function channelsQuery(source = RANGE_PAGE_EVENTS, keys = 'session_id, visit_id') {
  const like = (column: string, values: string[]) =>
    values
      .map(
        v =>
          `${column} ilike '%${v.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_').replace(/'/g, "''")}%'`,
      )
      .join(' or ');

  return `
    select ${keys},
      coalesce(nullif((array_agg(x order by case when x != '' then 0 else 1 end, created_at, event_id))[1], ''), 'direct') as value
    from (
      select
        ${keys},
        event_id,
        created_at,
        case
          when referrer_domain = '' and url_query = '' then 'direct'
          when ${like('url_query', PAID_AD_PARAMS)} then 'paidAds'
          when ${like('utm_medium', ['referral', 'app', 'link'])} then 'referral'
          when utm_medium ilike '%affiliate%' then 'affiliate'
          when utm_medium ilike '%sms%' or utm_source ilike '%sms%' then 'sms'
          when ${like('referrer_domain', LLM_DOMAINS)} then 'llm'
          when ${like('referrer_domain', SEARCH_DOMAINS)} or utm_medium ilike '%organic%' then concat(prefix, 'Search')
          when ${like('referrer_domain', SOCIAL_DOMAINS)} then concat(prefix, 'Social')
          when ${like('referrer_domain', EMAIL_DOMAINS)} or utm_medium ilike '%mail%' then 'email'
          when ${like('referrer_domain', SHOPPING_DOMAINS)} or utm_medium ilike '%shop%' then concat(prefix, 'Shopping')
          when ${like('referrer_domain', VIDEO_DOMAINS)} or utm_medium ilike '%video%' then concat(prefix, 'Video')
          when referrer_domain != regexp_replace(hostname, '^www.', '') and referrer_domain != '' then 'referral'
          else '' end as x
      from (
        select s.*,
          case when utm_medium like 'p%' or utm_medium like '%ppc%' or utm_medium like '%retargeting%'
            or utm_medium like '%paid%' then 'paid' else 'organic' end as prefix
        from (${source}) s
      ) p
    ) c
    group by ${keys}`;
}

export interface OverviewTableRow {
  x: string;
  y: number;
}

/** One panel under the chart: a metric over the range, per row of `type`, largest first. */
export async function getOverviewTable(
  websiteId: string,
  filters: QueryFilters,
  metric: TableMetric,
  type: OverviewTableType,
  limit = 100,
): Promise<OverviewTableRow[]> {
  const { getUserKeySQL, parseFilters, rawQuery } = prisma;
  const parsed = parseFilters({ ...filters, websiteId }, { joinSession: true });
  const { groupsQuery, join, column } = getTableRows(type, getUserKeySQL);

  const rows = await rawQuery(
    `
    with events as (${eventsQuery(getUserKeySQL, parsed, metric === 'volume')})
    ${groupsQuery ? `, groups as (${groupsQuery})` : ''}
    select ${column} as x, ${METRIC_SQL[metric]} as y
    from events e
    ${join ?? ''}
    group by 1
    having ${METRIC_SQL[metric]} > 0
    order by 2 desc, 1
    limit ${Math.max(1, Math.min(500, Math.floor(limit)))}
    `,
    parsed.queryParams,
    'getOverviewTable',
  );

  return rows.map(({ x, y }) => ({ x: x ?? '', y: Number(y ?? 0) }));
}

/**
 * A page by its first level: every coin page is one row /token/*, every profile /profile/*. Which coin or profile
 * does not matter in the overview, only that people went there. A page without a deeper level stays as it is.
 */
function firstLevel(column: string) {
  return `regexp_replace(coalesce(${column}, ''), '^(/[^/]+)/.+$', '\\1/*')`;
}

/** The first-touch source of each user (user_key, value), for reports outside the overview (Activation). */
export function firstTouchQuery(
  type: 'channel' | 'referrer' | 'utm' | 'referral',
  getUserKeySQL: (alias: string) => string,
) {
  return getTableRows(type, getUserKeySQL).groupsQuery;
}

function getTableRows(
  type: OverviewTableType,
  getUserKeySQL: (alias: string) => string,
): { groupsQuery?: string; join?: string; column: string } {
  const byVisit = 'left join groups g on g.session_id = e.session_id and g.visit_id = e.visit_id';
  const byUser = 'left join groups g on g.user_key = e.user_key';

  switch (type) {
    case 'path':
      return { column: firstLevel(`e.url_path`) };
    case 'entry':
    case 'exit':
      // The first or last page of each visit in the range; every event of the visit counts for it. Custom events
      // carry the page they happened on, so a visit with no page view in the range (a wallet switch) still has one.
      return {
        groupsQuery: `
          select session_id, visit_id,
            (array_agg(url_path order by created_at ${type === 'exit' ? 'desc' : ''}, event_id)
              filter (where coalesce(url_path, '') != ''))[1] as value
          from events
          group by 1, 2`,
        join: byVisit,
        column: firstLevel('g.value'),
      };
    case 'country':
    case 'device':
    case 'os':
    case 'browser':
      return { column: `coalesce(e.${type}, '')` };
    case 'channel':
      return {
        groupsQuery: channelsQuery(firstVisitEvents(getUserKeySQL), 'user_key'),
        join: byUser,
        column: `coalesce(g.value, 'direct')`,
      };
    case 'referrer':
      return {
        groupsQuery: firstInFirstVisit(
          getUserKeySQL,
          `nullif(s.referrer_domain, regexp_replace(s.hostname, '^www.', ''))`,
        ),
        join: byUser,
        column: `coalesce(g.value, '')`,
      };
    case 'utm':
      return {
        groupsQuery: firstInFirstVisit(
          getUserKeySQL,
          `concat_ws(' / ', nullif(s.utm_source, ''), nullif(s.utm_campaign, ''))`,
        ),
        join: byUser,
        column: `coalesce(g.value, '')`,
      };
    case 'referral':
      // The code of the referral link opened in the user's first visit.
      return {
        groupsQuery: `
          select fv.user_key, (array_agg(d.string_value order by r.created_at, r.event_id))[1] as value
          from (${firstVisits(getUserKeySQL)}) fv
          join website_event r
            on r.session_id = fv.session_id
            and r.visit_id = fv.visit_id
            and r.website_id = {{websiteId::uuid}}
            and r.event_type = ${EVENT_TYPE.customEvent}
            and r.event_name = 'referral_link_opened'
          join event_data d on d.website_event_id = r.event_id and d.data_key = 'ref_code'
          group by 1`,
        join: byUser,
        column: `coalesce(g.value, '')`,
      };
    case 'walletApp':
      // The wallet app of the user's first connection. A wallet that never fired wallet_connected (autoconnect, an
      // address switch) takes it from its other events: transactions carry the app too. Picking a wallet in the
      // modal (wallet_selected) or failing to connect does not count, the user may end up in another app.
      return {
        groupsQuery: `
          select ${getUserKeySQL('session')} as user_key,
            (array_agg(event_data.string_value order by
              case when website_event.event_name = 'wallet_connected' then 0 else 1 end,
              website_event.created_at, website_event.event_id))[1] as value
          from website_event
          join session
            on session.session_id = website_event.session_id
            and session.website_id = website_event.website_id
          join event_data
            on event_data.website_event_id = website_event.event_id
            and event_data.data_key = 'wallet'
          where website_event.website_id = {{websiteId::uuid}}
            and website_event.created_at <= {{endDate}}
            and website_event.event_type = ${EVENT_TYPE.customEvent}
            and website_event.event_name not in ('wallet_selected', 'wallet_connection_failed')
            and coalesce(event_data.string_value, '') != ''
          group by 1`,
        join: byUser,
        // A wallet whose app is not known is "unknown"; an empty value is a visitor who never connected.
        column: `coalesce(g.value, case when e.distinct_id is not null then 'unknown' else '' end)`,
      };
  }
}

/**
 * Each user's first visit ever (up to the end of the range): the visit with their earliest event of any kind. Not
 * only page views: a wallet switched in the extension mid-page is a new user whose first events are custom ones.
 * A user is a wallet across its sessions, or an anonymous session on its own.
 */
function firstVisits(getUserKeySQL: (alias: string) => string) {
  return `
    select distinct on (user_key) user_key, session_id, visit_id
    from (
      select
        ${getUserKeySQL('session')} as user_key,
        website_event.session_id,
        website_event.visit_id,
        website_event.created_at,
        website_event.event_id
      from website_event
      join session
        on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
      where website_event.website_id = {{websiteId::uuid}}
        and website_event.created_at <= {{endDate}}
        and website_event.event_type != ${EVENT_TYPE.performance}
    ) p
    order by user_key, created_at, event_id`;
}

/** The page events of each user's first visit, with the user key. */
function firstVisitEvents(getUserKeySQL: (alias: string) => string) {
  return `
    select website_event.*, fv.user_key
    from website_event
    join (${firstVisits(getUserKeySQL)}) fv
      on fv.session_id = website_event.session_id
      and fv.visit_id = website_event.visit_id
    where website_event.website_id = {{websiteId::uuid}}
      and ${PAGE_EVENTS}`;
}

/** The first non-empty value of an expression over the page events (aliased s) of each user's first visit. */
function firstInFirstVisit(getUserKeySQL: (alias: string) => string, expression: string) {
  return `
    select s.user_key,
      (array_agg(${expression} order by s.created_at, s.event_id)
        filter (where coalesce(${expression}, '') != ''))[1] as value
    from (${firstVisitEvents(getUserKeySQL)}) s
    group by 1`;
}
