import { getCompareDate } from '@/lib/date';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { canViewWebsiteSection } from '@/permissions';
import { getWalletStats, getWebsiteStats } from '@/queries/sql';
import { analyticsQuerySchema } from '../analytics-schema';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, query, error } = await parseRequest(request, analyticsQuerySchema);

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canViewWebsiteSection(auth, websiteId, ['overview', 'compare']))) {
    return unauthorized();
  }

  const filters = await getQueryFilters(query, websiteId);

  // Gmoon: wallets, confirmed transactions and trade volume next to Umami's own totals.
  const [data, wallet] = await Promise.all([
    getWebsiteStats(websiteId, filters),
    getWalletStats(websiteId, filters),
  ]);

  const { startDate, endDate } = getCompareDate(
    filters.compare ?? 'prev',
    filters.startDate,
    filters.endDate,
    new Date(),
  );

  const compareFilters = { ...filters, startDate, endDate };
  const [comparison, compareWallet] = await Promise.all([
    getWebsiteStats(websiteId, compareFilters),
    getWalletStats(websiteId, compareFilters),
  ]);

  return json({ ...data, ...wallet, comparison: { ...comparison, ...compareWallet } });
}
