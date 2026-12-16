import { z } from 'zod';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { timezoneParam, withDateRange } from '@/lib/schema';
import { canViewWebsiteSection } from '@/permissions';
import {
  ACTIVATION_BREAKDOWNS,
  ACTIVATION_WINDOWS,
  type ActivationWindow,
  getActivationBySource,
  getActivationFunnel,
  getActivationKinds,
  getActivationReasons,
  getActivationSpeed,
  getActivationWeeks,
} from '@/queries/sql';

/**
 * Gmoon: the Activation report in one response. New users of the range, their funnel within the window (1, 7 or
 * 14 days after the first visit), the same for the range before it (for the cards' change), by source, by week,
 * how fast they activate, why they did not connect and what they activated with.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const schema = withDateRange({
    timezone: timezoneParam.optional(),
    window: z.coerce
      .number()
      .refine(n => ACTIVATION_WINDOWS.includes(n as ActivationWindow))
      .optional(),
    breakdown: z.enum(ACTIVATION_BREAKDOWNS).optional(),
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
  const windowDays = (query.window ?? 7) as ActivationWindow;
  const base = { websiteId, startDate, endDate, windowDays, timezone };
  const span = endDate.getTime() - startDate.getTime();
  const previous = {
    ...base,
    startDate: new Date(startDate.getTime() - span - 1),
    endDate: new Date(startDate.getTime() - 1),
  };

  const [funnel, previousFunnel, sources, weeks, speed, reasons, kinds] = await Promise.all([
    getActivationFunnel(base),
    getActivationFunnel(previous),
    getActivationBySource(base, query.breakdown ?? 'channel'),
    getActivationWeeks(base),
    getActivationSpeed(base),
    getActivationReasons(base),
    getActivationKinds(base),
  ]);

  return json({ windowDays, funnel, previousFunnel, sources, weeks, speed, reasons, kinds });
}
