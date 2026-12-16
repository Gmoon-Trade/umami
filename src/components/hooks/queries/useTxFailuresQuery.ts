import { useApi } from '../useApi';
import { useDateParameters } from '../useDateParameters';

/** Gmoon: the Transaction failures report. Shapes match src/queries/sql/transactions/getTxFailures.ts. */
export type TxAction =
  | 'buy'
  | 'sell'
  | 'deposit'
  | 'withdraw'
  | 'claim'
  | 'create'
  | 'refUse'
  | 'refSet';
export type TxBreakdown = 'wallet' | 'device';

export interface TxCounts {
  tries: number;
  ok: number;
  rejected: number;
  error: number;
  unknown: number;
  abandoned: number;
}

export interface TxFailuresData {
  actions: (TxCounts & { action: TxAction })[];
  steps: { action: TxAction; clicked: number; shown: number; final: number; confirmed: number }[];
  by: (TxCounts & { group: string })[];
  reasons: {
    reason: string;
    error: string;
    step: string;
    times: number;
    users: number;
    lastAt: string;
  }[];
  feed: {
    id: string;
    createdAt: string;
    userKey: string;
    action: TxAction;
    device: string;
    reason: string;
    error: string;
    step: string;
    wallet: string;
    amountUsd: number | null;
  }[];
}

export function useTxFailuresQuery(websiteId: string, by: TxBreakdown) {
  const { get, useQuery } = useApi();
  const { startAt, endAt, timezone } = useDateParameters();

  return useQuery<TxFailuresData>({
    queryKey: ['websites:transactions', { websiteId, startAt, endAt, timezone, by }],
    queryFn: () => get(`/websites/${websiteId}/transactions`, { startAt, endAt, timezone, by }),
    enabled: !!websiteId,
  });
}
