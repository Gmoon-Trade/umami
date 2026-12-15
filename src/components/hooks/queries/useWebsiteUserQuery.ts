import { useApi } from '../useApi';
import { useTimezone } from '../useTimezone';

/** Gmoon: one user's card: totals, first visit source, identify data, sessions and active days. */
export function useWebsiteUserQuery(websiteId: string, userId: string) {
  const { get, useQuery } = useApi();
  const { timezone } = useTimezone();

  return useQuery({
    queryKey: ['user', { websiteId, userId, timezone }],
    queryFn: () => get(`/websites/${websiteId}/users/${encodeURIComponent(userId)}`, { timezone }),
    enabled: Boolean(websiteId && userId),
  });
}

/** Gmoon: a user's events from every session in a date range, newest first. */
export function useUserActivityQuery(
  websiteId: string,
  userId: string,
  startDate?: Date,
  endDate?: Date,
) {
  const { get, useQuery } = useApi();

  return useQuery({
    queryKey: ['user:activity', { websiteId, userId, startDate, endDate }],
    queryFn: () =>
      get(`/websites/${websiteId}/users/${encodeURIComponent(userId)}/activity`, {
        startAt: +new Date(startDate),
        endAt: +new Date(endDate),
      }),
    enabled: Boolean(websiteId && userId && startDate && endDate),
  });
}
