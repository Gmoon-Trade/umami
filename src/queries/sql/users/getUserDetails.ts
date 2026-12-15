import { EVENT_TYPE } from '@/lib/constants';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
import prisma from '@/lib/prisma';

export interface UserProperty {
  key: string;
  /** The latest value sent with identify. */
  value: string | null;
  firstAt: string;
  lastAt: string;
}

export interface UserSession {
  id: string;
  firstAt: string;
  lastAt: string;
  visits: number;
  views: number;
  events: number;
  country: string | null;
  device: string | null;
  browser: string | null;
}

export interface UserActivityDay {
  date: string;
  events: number;
}

function postgresOnly<T>(query: () => Promise<T>) {
  return runQuery({
    [PRISMA]: query,
    [CLICKHOUSE]: () => {
      throw new Error('Users are available with Postgres only.');
    },
  });
}

/** Gmoon: the identify data of a user over all their sessions, by key. */
export function getUserProperties(websiteId: string, userId: string): Promise<UserProperty[]> {
  return postgresOnly(() =>
    prisma.rawQuery(
      `
      select session_data.data_key as "key",
        (array_agg(coalesce(session_data.string_value, session_data.number_value::text, session_data.date_value::text)
          order by session_data.created_at desc))[1] as "value",
        min(session_data.created_at) as "firstAt",
        max(session_data.created_at) as "lastAt"
      from session_data
      join session on session.session_id = session_data.session_id
        and session.website_id = session_data.website_id
      where session_data.website_id = {{websiteId::uuid}}
        and session.distinct_id = {{userId}}
      group by session_data.data_key
      order by session_data.data_key
      `,
      { websiteId, userId },
      'getUserProperties',
    ),
  );
}

/** Gmoon: every session of a user, newest first. */
export function getUserSessions(websiteId: string, userId: string): Promise<UserSession[]> {
  return postgresOnly(() =>
    prisma.rawQuery(
      `
      select session.session_id as "id",
        min(website_event.created_at) as "firstAt",
        max(website_event.created_at) as "lastAt",
        count(distinct website_event.visit_id)::int as "visits",
        sum(case when website_event.event_type = ${EVENT_TYPE.pageView} then 1 else 0 end)::int as "views",
        sum(case when website_event.event_type = ${EVENT_TYPE.customEvent} then 1 else 0 end)::int as "events",
        session.country, session.device, session.browser
      from session
      join website_event on website_event.session_id = session.session_id
        and website_event.website_id = session.website_id
      where session.website_id = {{websiteId::uuid}}
        and session.distinct_id = {{userId}}
        and website_event.event_type != ${EVENT_TYPE.performance}
      group by session.session_id, session.country, session.device, session.browser
      order by max(website_event.created_at) desc
      limit 500
      `,
      { websiteId, userId },
      'getUserSessions',
    ),
  );
}

/** Gmoon: how many events a user had on each day of the last year, for the activity heatmap. */
export function getUserActivityDays(
  websiteId: string,
  userId: string,
  timezone = 'UTC',
): Promise<UserActivityDay[]> {
  return postgresOnly(() =>
    prisma.rawQuery(
      `
      select to_char(date_trunc('day', website_event.created_at at time zone {{timezone}}), 'YYYY-MM-DD') as "date",
        count(*)::int as "events"
      from website_event
      join session on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
      where website_event.website_id = {{websiteId::uuid}}
        and session.distinct_id = {{userId}}
        and website_event.event_type != ${EVENT_TYPE.performance}
        and website_event.created_at >= now() - interval '1 year'
      group by 1
      order by 1
      `,
      { websiteId, userId, timezone },
      'getUserActivityDays',
    ),
  );
}

/**
 * Gmoon: the wallet app (the `wallet` event param, e.g. MetaMask) of each of these events that carries one.
 * Wallets only picked in the connect modal (`wallet_selected`, `wallet_connection_failed`) are left out:
 * the user may not have them, as when Rabby is picked but not installed.
 */
export function getEventWallets(
  websiteId: string,
  eventIds: string[],
): Promise<{ eventId: string; wallet: string }[]> {
  return postgresOnly(() =>
    prisma.rawQuery(
      `
      select event_data.website_event_id as "eventId", event_data.string_value as "wallet"
      from event_data
      join website_event on website_event.event_id = event_data.website_event_id
        and website_event.website_id = event_data.website_id
      where event_data.website_id = {{websiteId::uuid}}
        and event_data.website_event_id = any({{eventIds}}::uuid[])
        and event_data.data_key = 'wallet'
        and event_data.string_value is not null
        and website_event.event_name not in ('wallet_selected', 'wallet_connection_failed')
      `,
      { websiteId, eventIds },
      'getEventWallets',
    ),
  );
}
