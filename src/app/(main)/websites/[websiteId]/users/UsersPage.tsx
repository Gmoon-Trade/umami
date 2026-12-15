'use client';
import { Column } from '@umami/react-zen';
import { DataGrid } from '@/components/common/DataGrid';
import { Panel } from '@/components/common/Panel';
import { useWebsiteUsersQuery } from '@/components/hooks';
import { UsersTable } from './UsersTable';

/** Gmoon: every wallet that identified on the website, latest seen first. */
export function UsersPage({ websiteId }: { websiteId: string }) {
  const queryResult = useWebsiteUsersQuery(websiteId);

  return (
    <Column gap="3">
      <Panel minWidth="0" width="100%" style={{ overflow: 'hidden' }}>
        <DataGrid query={queryResult} allowPaging allowSearch>
          {({ data }) => <UsersTable data={data} websiteId={websiteId} />}
        </DataGrid>
      </Panel>
    </Column>
  );
}
