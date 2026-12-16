import type { Metadata } from 'next';
import { TransactionsPage } from './TransactionsPage';

export default async function ({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;

  return <TransactionsPage websiteId={websiteId} />;
}

export const metadata: Metadata = {
  title: 'Transaction failures',
};
