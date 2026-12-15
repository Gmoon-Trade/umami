import { EVENT_TYPE } from '@/lib/constants';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
import prisma from '@/lib/prisma';
import type { QueryFilters } from '@/lib/types';

const FUNCTION_NAME = 'getWebsiteUsers';

export interface WebsiteUser {
  id: string;
  firstAt: string;
  lastAt: string;
  sessions: number;
  visits: number;
  views: number;
  events: number;
  country: string | null;
  device: string | null;
}

/**
 * Gmoon: per-user totals over every session of a distinct ID (a wallet address). Country and device are the latest
 * seen. `userFilter` narrows the users, as a SQL condition on session.distinct_id.
 */
export function getUsersSQL(userFilter: string) {
  return `
    select
      session.distinct_id as "id",
      min(website_event.created_at) as "firstAt",
      max(website_event.created_at) as "lastAt",
      count(distinct session.session_id)::int as "sessions",
      count(distinct website_event.visit_id)::int as "visits",
      sum(case when website_event.event_type = ${EVENT_TYPE.pageView} then 1 else 0 end)::int as "views",
      sum(case when website_event.event_type = ${EVENT_TYPE.customEvent} then 1 else 0 end)::int as "events",
      (array_agg(session.country order by website_event.created_at desc))[1] as "country",
      (array_agg(session.device order by website_event.created_at desc))[1] as "device"
    from website_event
    join session on session.session_id = website_event.session_id
      and session.website_id = website_event.website_id
    where website_event.website_id = {{websiteId::uuid}}
      and website_event.event_type != ${EVENT_TYPE.performance}
      and session.distinct_id is not null
      ${userFilter}
    group by session.distinct_id
  `;
}

export async function getWebsiteUsers(...args: [websiteId: string, filters: QueryFilters]) {
  return runQuery({
    [PRISMA]: () => relationalQuery(...args),
    [CLICKHOUSE]: () => {
      throw new Error('Users are available with Postgres only.');
    },
  });
}

async function relationalQuery(websiteId: string, filters: QueryFilters) {
  const { pagedRawQuery } = prisma;
  const { search } = filters;
  const searchQuery = search ? 'and session.distinct_id ilike {{search}}' : '';

  return pagedRawQuery(
    `select * from (${getUsersSQL(searchQuery)}) users\n`,
    { websiteId, search: search ? `%${search}%` : undefined },
    { ...filters, orderBy: undefined },
    FUNCTION_NAME,
    '"lastAt" desc, "id"',
  );
}
