import type { Metadata } from 'next';
import { UsersPage } from './UsersPage';

export default async function ({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;

  return <UsersPage websiteId={websiteId} />;
}

export const metadata: Metadata = {
  title: 'Users',
};
