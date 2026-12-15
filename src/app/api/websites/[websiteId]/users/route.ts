import { z } from 'zod';
import { parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { pagingParams, searchParams } from '@/lib/schema';
import { canViewWebsiteSection } from '@/permissions';
import { getWebsiteUsers } from '@/queries/sql';

/** Gmoon: the users of a website (one per distinct ID, usually a wallet address), latest seen first. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, query, error } = await parseRequest(
    request,
    z.object({ ...pagingParams, ...searchParams }),
  );

  if (error) {
    return error();
  }

  const { websiteId } = await params;

  if (!(await canViewWebsiteSection(auth, websiteId, 'sessions'))) {
    return unauthorized();
  }

  return json(await getWebsiteUsers(websiteId, query));
}
