import { useApi } from '../useApi';
import { useModified } from '../useModified';
import { usePagedQuery } from '../usePagedQuery';

/** Gmoon: the users of a website (one per wallet), latest seen first, with search by address. */
export function useWebsiteUsersQuery(websiteId: string, params?: Record<string, string | number>) {
  const { get } = useApi();
  const { modified } = useModified('users');

  return usePagedQuery({
    queryKey: ['users', { websiteId, modified, ...params }],
    queryFn: pageParams => get(`/websites/${websiteId}/users`, { ...pageParams, ...params }),
  });
}
