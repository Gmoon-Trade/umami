import type { Metadata } from 'next';
import { ActiveWalletsPage } from './ActiveWalletsPage';

export default async function ({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;

  return <ActiveWalletsPage websiteId={websiteId} />;
}

export const metadata: Metadata = {
  title: 'Active wallets',
};
