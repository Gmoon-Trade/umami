import { z } from 'zod';
import { parseRequest } from '@/lib/request';
import { json, notFound, unauthorized } from '@/lib/response';
import { timezoneParam } from '@/lib/schema';
import { canViewWebsiteSection } from '@/permissions';
import {
  getUserActivityDays,
  getUserProperties,
  getUserSessions,
  getWebsiteUser,
} from '@/queries/sql';

/** Gmoon: one user's card: totals, the source of the first visit, identify data, sessions and active days. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string; userId: string }> },
) {
  const { auth, query, error } = await parseRequest(
    request,
    z.object({ timezone: timezoneParam.optional() }),
  );

  if (error) {
    return error();
  }

  const { websiteId, userId } = await params;

  if (!(await canViewWebsiteSection(auth, websiteId, 'sessions'))) {
    return unauthorized();
  }

  const id = decodeURIComponent(userId);
  const user = await getWebsiteUser(websiteId, id);

  if (!user) {
    return notFound();
  }

  const [properties, sessions, days] = await Promise.all([
    getUserProperties(websiteId, id),
    getUserSessions(websiteId, id),
    getUserActivityDays(websiteId, id, query.timezone ?? 'UTC'),
  ]);

  return json({ ...user, properties, sessionList: sessions, days });
}
