import { z } from 'zod';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { canViewWebsiteSection } from '@/permissions';
import { getEventWallets, getSessionActivity, getUserSessions } from '@/queries/sql';

/**
 * Gmoon: a user's events from every session in a date range, newest first (at most 500, as for a session),
 * each with the wallet app it was made with, when the event says so.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string; userId: string }> },
) {
  const { auth, query, error } = await parseRequest(
    request,
    z.object({ startAt: z.coerce.number().int(), endAt: z.coerce.number().int() }),
  );

  if (error) {
    return error();
  }

  const { websiteId, userId } = await params;

  if (!(await canViewWebsiteSection(auth, websiteId, 'sessions'))) {
    return unauthorized();
  }

  const sessions = await getUserSessions(websiteId, decodeURIComponent(userId));

  if (!sessions.length) {
    return json([]);
  }

  const filters = await getQueryFilters(query, websiteId);

  const activity = await getSessionActivity(
    websiteId,
    sessions.map(session => session.id),
    filters,
  );

  if (!activity.length) {
    return json([]);
  }

  const wallets = new Map(
    (
      await getEventWallets(
        websiteId,
        activity.map(item => item.eventId),
      )
    ).map(row => [row.eventId, row.wallet]),
  );

  return json(activity.map(item => ({ ...item, wallet: wallets.get(item.eventId) ?? null })));
}
