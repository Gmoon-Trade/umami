import { useApi } from '../useApi';
import { useDateParameters } from '../useDateParameters';

/** Gmoon: the Active wallets report. Shapes match src/queries/sql/active/getActiveWallets.ts. */
export type ActiveMode = 'all' | 'tx';
export type ActiveBreakdown = 'channel' | 'referrer' | 'utm' | 'referral';

export interface ActiveWalletsData {
  cards: { dau: number; yesterday: number; wau: number; mau: number };
  days: { day: string; active: number; new: number; returning: number }[];
  sources: { group: string; wallets: number }[];
  countries: { country: string; wallets: number }[];
}

export function useActiveWalletsQuery(
  websiteId: string,
  mode: ActiveMode,
  breakdown: ActiveBreakdown,
) {
  const { get, useQuery } = useApi();
  const { startAt, endAt, timezone } = useDateParameters();

  return useQuery<ActiveWalletsData>({
    queryKey: ['websites:active', { websiteId, startAt, endAt, timezone, mode, breakdown }],
    queryFn: () =>
      get(`/websites/${websiteId}/active-wallets`, { startAt, endAt, timezone, mode, breakdown }),
    enabled: !!websiteId,
  });
}
