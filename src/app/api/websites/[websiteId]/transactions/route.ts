import { z } from 'zod';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { timezoneParam, withDateRange } from '@/lib/schema';
import { canViewWebsiteSection } from '@/permissions';
import { getTxBy, getTxByAction, getTxFeed, getTxReasons, getTxSteps } from '@/queries/sql';

/**
 * Gmoon: the Transaction failures report in one response. Outcomes of every action button in the range, where the
 * wallet requests stop, the reasons, outcomes by wallet app or device, and the latest failures one by one.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const schema = withDateRange({
    timezone: timezoneParam.optional(),
    by: z.enum(['wallet', 'device']).optional(),
  });

  const { auth, query, error } = await parseRequest(request, schema);

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canViewWebsiteSection(auth, websiteId, ['funnels']))) {
    return unauthorized();
  }

  const { startDate, endDate } = await getQueryFilters(query, websiteId);
  const base = { websiteId, startDate, endDate };

  const [actions, steps, by, reasons, feed] = await Promise.all([
    getTxByAction(base),
    getTxSteps(base),
    getTxBy(base, query.by ?? 'wallet'),
    getTxReasons(base),
    getTxFeed(base),
  ]);

  return json({ actions, steps, by, reasons, feed });
}
