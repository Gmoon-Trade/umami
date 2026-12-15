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

/** Volume counts trades only: the transactions that pay a fee. */
export const VOLUME_EVENTS = ['buy_tx_confirmed', 'sell_tx_confirmed'];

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
  const { filterQuery, joinSessionQuery, cohortQuery, excludeBounceQuery, queryParams } =
    parseFilters({ ...filters, websiteId }, { joinSession: true });

  const events = `
    select
      website_event.session_id,
      website_event.visit_id,
      website_event.event_id,
      website_event.event_type,
      website_event.event_name,
      website_event.created_at,
      session.distinct_id,
      ${getUserKeySQL('session')} as user_key,
      session.country,
      session.device
      ${metric === 'volume' ? ', volume_data.number_value as amount' : ''}
    from website_event
    ${cohortQuery}
    ${excludeBounceQuery}
    ${joinSessionQuery}
    ${metric === 'volume' ? volumeJoin() : ''}
    where website_event.website_id = {{websiteId::uuid}}
      and website_event.created_at between {{startDate}} and {{endDate}}
      and website_event.event_type != ${EVENT_TYPE.performance}
      ${filterQuery}`;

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

  const value = {
    visitors: `count(distinct e.user_key) filter (where e.event_type != ${EVENT_TYPE.customEvent})`,
    pageviews: `count(*) filter (where e.event_type != ${EVENT_TYPE.customEvent})`,
    visits: `count(distinct e.visit_id) filter (where e.event_type != ${EVENT_TYPE.customEvent})`,
    wallets: `count(distinct e.distinct_id)`,
    transactions: `count(*) filter (where e.event_type = ${EVENT_TYPE.customEvent} and e.event_name in (${sqlList(TX_EVENTS)}))`,
    volume: `coalesce(sum(e.amount), 0)`,
  }[metric];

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

/** The channel of each visit, classified the way Umami's Channels report does. */
function channelsQuery() {
  const like = (column: string, values: string[]) =>
    values
      .map(
        v =>
          `${column} ilike '%${v.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_').replace(/'/g, "''")}%'`,
      )
      .join(' or ');

  return `
    select session_id, visit_id,
      coalesce(nullif((array_agg(x order by case when x != '' then 0 else 1 end, created_at, event_id))[1], ''), 'direct') as value
    from (
      select
        session_id,
        visit_id,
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
        select website_event.*,
          case when utm_medium like 'p%' or utm_medium like '%ppc%' or utm_medium like '%retargeting%'
            or utm_medium like '%paid%' then 'paid' else 'organic' end as prefix
        from website_event
        where website_id = {{websiteId::uuid}}
          and created_at between {{startDate}} and {{endDate}}
          and ${PAGE_EVENTS}
      ) p
    ) c
    group by 1, 2`;
}
