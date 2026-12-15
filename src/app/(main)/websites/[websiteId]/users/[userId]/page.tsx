import type { Metadata } from 'next';
import { UserProfile } from './UserProfile';

export default async function ({
  params,
}: {
  params: Promise<{ websiteId: string; userId: string }>;
}) {
  const { websiteId, userId } = await params;

  return <UserProfile websiteId={websiteId} userId={decodeURIComponent(userId)} />;
}

export const metadata: Metadata = {
  title: 'User',
};
