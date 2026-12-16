import { EVENT_TYPE } from '@/lib/constants';
import prisma from '@/lib/prisma';
import { firstTouchQuery, TX_EVENTS } from '../overview/getOverviewStats';

/**
 * Gmoon: the Active wallets report (DAU / WAU / MAU). A wallet is active on a day when anything happened with it
 * connected (any event of a session that called identify), or, in the `tx` mode, when it had a confirmed transaction.
 * Anonymous visitors are not counted. Days are calendar days in the report's timezone. Postgres only.
 */

export const ACTIVE_MODES = ['all', 'tx'] as const;
export type ActiveMode = (typeof ACTIVE_MODES)[number];

export const ACTIVE_BREAKDOWNS = ['channel', 'referrer', 'utm', 'referral'] as const;
export type ActiveBreakdown = (typeof ACTIVE_BREAKDOWNS)[number];

export interface ActiveParams {
  websiteId: string;
  startDate: Date;
  endDate: Date;
  timezone?: string;
  mode: ActiveMode;
}

const sqlList = (values: string[]) => values.map(v => `'${v}'`).join(', ');

/** The timezone is a validated IANA name (timezoneParam); quotes are dropped all the same. */
const zone = (params: ActiveParams) => (params.timezone || 'UTC').replace(/'/g, '');

/** Every activity of a wallet up to `until` (an SQL expression): the wallet, when, and its country. */
function activityQuery(params: ActiveParams, until: string) {
  const which =
    params.mode === 'tx'
      ? `and website_event.event_type = ${EVENT_TYPE.customEvent}
         and website_event.event_name in (${sqlList(TX_EVENTS)})`
      : `and website_event.event_type != ${EVENT_TYPE.performance}`;

  return `
    act as (
      select session.distinct_id as user_key, website_event.created_at, website_event.event_id, session.country
      from website_event
      join session
        on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
      where website_event.website_id = {{websiteId::uuid}}
        and session.distinct_id is not null
        and website_event.created_at <= ${until}
        ${which}
    )`;
}

function run(sql: string, params: ActiveParams, name: string) {
  return prisma.rawQuery(sql, { ...params }, name);
}

/**
 * The cards, as of now whatever the range: today so far, yesterday (a full day), the last 7 and 30 days.
 */
export async function getActiveCards(params: ActiveParams) {
  const tz = zone(params);
  const today = `(date_trunc('day', now() at time zone '${tz}') at time zone '${tz}')`;
  const [row] = await run(
    `with ${activityQuery(params, 'now()')}
    select
      count(distinct user_key) filter (where created_at >= ${today}) as dau,
      count(distinct user_key) filter (
        where created_at >= ${today} - interval '1 day' and created_at < ${today}
      ) as yesterday,
      count(distinct user_key) filter (where created_at > now() - interval '7 days') as wau,
      count(distinct user_key) as mau
    from act
    where created_at > now() - interval '30 days'`,
    params,
    'getActiveCards',
  );

  return {
    dau: Number(row?.dau ?? 0),
    yesterday: Number(row?.yesterday ?? 0),
    wau: Number(row?.wau ?? 0),
    mau: Number(row?.mau ?? 0),
  };
}

/**
 * Active wallets per day of the range, every day listed: new ones (the wallet's first active day ever) and the
 * returning rest.
 */
export async function getActiveDays(params: ActiveParams) {
  const tz = zone(params);
  const rows = await run(
    `with ${activityQuery(params, '{{endDate}}')},
    firsts as (
      select user_key, min((created_at at time zone '${tz}')::date) as first_day
      from act
      group by 1
    ),
    days as (
      select distinct user_key, (created_at at time zone '${tz}')::date as day
      from act
      where created_at between {{startDate}} and {{endDate}}
    ),
    calendar as (
      select generate_series(
        ({{startDate}}::timestamptz at time zone '${tz}')::date,
        ({{endDate}}::timestamptz at time zone '${tz}')::date,
        interval '1 day'
      )::date as day
    )
    select to_char(c.day, 'YYYY-MM-DD') as day,
      count(d.user_key) as active,
      count(d.user_key) filter (where f.first_day = d.day) as new
    from calendar c
    left join days d on d.day = c.day
    left join firsts f on f.user_key = d.user_key
    group by c.day
    order by c.day`,
    params,
    'getActiveDays',
  );

  return rows.map((row: any) => {
    const active = Number(row.active ?? 0);
    const added = Number(row.new ?? 0);
    return { day: row.day as string, active, new: added, returning: active - added };
  });
}

/** Wallets active in the range by where they first came from (first touch). */
export async function getActiveBySource(params: ActiveParams, breakdown: ActiveBreakdown) {
  const { getUserKeySQL } = prisma;
  const rows = await run(
    `with ${activityQuery(params, '{{endDate}}')},
    users as (select distinct user_key from act where created_at between {{startDate}} and {{endDate}}),
    groups as (${firstTouchQuery(breakdown, getUserKeySQL)})
    select coalesce(g.value, ${breakdown === 'channel' ? `'direct'` : `''`}) as "group", count(*) as wallets
    from users u
    left join groups g on g.user_key = u.user_key
    group by 1
    order by 2 desc, 1
    limit 20`,
    params,
    'getActiveBySource',
  );

  return rows.map((row: any) => ({ group: row.group ?? '', wallets: Number(row.wallets ?? 0) }));
}

/** Wallets active in the range by country: the country of each wallet's latest activity in the range. */
export async function getActiveByCountry(params: ActiveParams) {
  const rows = await run(
    `with ${activityQuery(params, '{{endDate}}')},
    latest as (
      select distinct on (user_key) user_key, country
      from act
      where created_at between {{startDate}} and {{endDate}}
      order by user_key, created_at desc, event_id desc
    )
    select coalesce(country, '') as country, count(*) as wallets
    from latest
    group by 1
    order by 2 desc, 1
    limit 20`,
    params,
    'getActiveByCountry',
  );

  return rows.map((row: any) => ({
    country: row.country ?? '',
    wallets: Number(row.wallets ?? 0),
  }));
}
