import { z } from 'zod';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { timezoneParam, withDateRange } from '@/lib/schema';
import { canViewWebsiteSection } from '@/permissions';
import {
  ACTIVE_BREAKDOWNS,
  ACTIVE_MODES,
  getActiveByCountry,
  getActiveBySource,
  getActiveCards,
  getActiveDays,
} from '@/queries/sql';

/**
 * Gmoon: the Active wallets report in one response. The cards as of now (DAU, yesterday, WAU, MAU), active wallets
 * per day of the range split into new and returning, and the range's active wallets by first-touch source and by
 * country. `mode=tx` counts only wallets with a confirmed transaction.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const schema = withDateRange({
    timezone: timezoneParam.optional(),
    mode: z.enum(ACTIVE_MODES).optional(),
    breakdown: z.enum(ACTIVE_BREAKDOWNS).optional(),
  });

  const { auth, query, error } = await parseRequest(request, schema);

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canViewWebsiteSection(auth, websiteId, ['funnels']))) {
    return unauthorized();
  }

  const { startDate, endDate, timezone } = await getQueryFilters(query, websiteId);
  const base = { websiteId, startDate, endDate, timezone, mode: query.mode ?? 'all' };

  const [cards, days, sources, countries] = await Promise.all([
    getActiveCards(base),
    getActiveDays(base),
    getActiveBySource(base, query.breakdown ?? 'channel'),
    getActiveByCountry(base),
  ]);

  return json({ cards, days, sources, countries });
}
