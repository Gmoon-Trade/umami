import { EVENT_TYPE } from '@/lib/constants';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
import prisma from '@/lib/prisma';
import { getUsersSQL, type WebsiteUser } from './getWebsiteUsers';

const FUNCTION_NAME = 'getWebsiteUser';

export interface WebsiteUserDetails extends WebsiteUser {
  /** Where the user's first ever event came from. */
  referrerDomain: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  /** The wallet's earliest `activated` event: when, and through which key action (activation_event). */
  activatedAt: Date | null;
  activationEvent: string | null;
}

/**
 * Gmoon: one user (a distinct ID, usually a wallet address) with the source of their first ever event
 * and their activation. `activated` is sent once per wallet; if another device repeated it, the earliest one is the truth.
 */
export async function getWebsiteUser(...args: [websiteId: string, userId: string]) {
  return runQuery({
    [PRISMA]: () => relationalQuery(...args),
    [CLICKHOUSE]: () => {
      throw new Error('Users are available with Postgres only.');
    },
  });
}

async function relationalQuery(
  websiteId: string,
  userId: string,
): Promise<WebsiteUserDetails | null> {
  const { rawQuery } = prisma;

  const [user] = await rawQuery(
    `
    select users.*,
      first_event.referrer_domain as "referrerDomain",
      first_event.utm_source as "utmSource",
      first_event.utm_medium as "utmMedium",
      first_event.utm_campaign as "utmCampaign",
      activation.created_at as "activatedAt",
      activation.string_value as "activationEvent"
    from (${getUsersSQL('and session.distinct_id = {{userId}}')}) users
    left join lateral (
      select website_event.referrer_domain, website_event.utm_source, website_event.utm_medium,
        website_event.utm_campaign
      from website_event
      join session on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
      where website_event.website_id = {{websiteId::uuid}}
        and session.distinct_id = {{userId}}
        and website_event.event_type != ${EVENT_TYPE.performance}
      order by website_event.created_at, website_event.event_id
      limit 1
    ) first_event on true
    left join lateral (
      select website_event.created_at, event_data.string_value
      from website_event
      join session on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
      left join event_data on event_data.website_event_id = website_event.event_id
        and event_data.website_id = website_event.website_id
        and event_data.data_key = 'activation_event'
      where website_event.website_id = {{websiteId::uuid}}
        and session.distinct_id = {{userId}}
        and website_event.event_type = ${EVENT_TYPE.customEvent}
        and website_event.event_name = 'activated'
      order by website_event.created_at, website_event.event_id
      limit 1
    ) activation on true
    `,
    { websiteId, userId },
    FUNCTION_NAME,
  );

  return user ?? null;
}
