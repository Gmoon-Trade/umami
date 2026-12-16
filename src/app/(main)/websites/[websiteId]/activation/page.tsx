import type { Metadata } from 'next';
import { ActivationPage } from './ActivationPage';

export default async function ({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;

  return <ActivationPage websiteId={websiteId} />;
}

export const metadata: Metadata = {
  title: 'Activation',
};
