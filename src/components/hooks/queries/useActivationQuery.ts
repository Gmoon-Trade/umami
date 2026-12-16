import { useApi } from '../useApi';
import { useDateParameters } from '../useDateParameters';

/** Gmoon: the Activation report. Shapes match src/queries/sql/activation/getActivation.ts. */
export type ActivationWindow = 1 | 7 | 14;
export type ActivationBreakdown =
  | 'channel'
  | 'referrer'
  | 'utm'
  | 'referral'
  | 'device'
  | 'connectSource';

export interface ActivationFunnel {
  newUsers: number;
  connected: number;
  intent: number;
  clicked: number;
  activated: number;
  connectedNoIntent: number;
  intentNoWallet: number;
  inWindow: number;
}

export interface ActivationData {
  windowDays: ActivationWindow;
  funnel: ActivationFunnel;
  previousFunnel: ActivationFunnel;
  sources: (ActivationFunnel & { group: string })[];
  weeks: (ActivationFunnel & { week: string })[];
  speed: {
    firstVisit: number;
    sameDay: number;
    days1to3: number;
    days4to7: number;
    later: number;
    medianFromFirst: number | null;
    medianFromConnect: number | null;
    medianVisits: number | null;
  };
  reasons: { kind: 'closed' | 'failed' | 'network'; key: string; detail: string; users: number }[];
  kinds: { kind: string; users: number }[];
}

export function useActivationQuery(
  websiteId: string,
  window: ActivationWindow,
  breakdown: ActivationBreakdown,
) {
  const { get, useQuery } = useApi();
  const { startAt, endAt, timezone } = useDateParameters();

  return useQuery<ActivationData>({
    queryKey: ['websites:activation', { websiteId, startAt, endAt, timezone, window, breakdown }],
    queryFn: () =>
      get(`/websites/${websiteId}/activation`, { startAt, endAt, timezone, window, breakdown }),
    enabled: !!websiteId,
  });
}
