import { DataColumn, DataTable, type DataTableProps, Row, Text } from '@umami/react-zen';
import { Avatar } from '@/components/common/Avatar';
import { DateDistance } from '@/components/common/DateDistance';
import Link from '@/components/common/Link';
import { TypeIcon } from '@/components/common/TypeIcon';
import { useFormat, useMessages } from '@/components/hooks';

/** Gmoon: a short wallet address, 0x1234…abcd; any other distinct ID as it is. */
export function shortId(id: string) {
  return /^0x[0-9a-f]{40}$/i.test(id) ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}

export function UsersTable({ websiteId, ...props }: DataTableProps & { websiteId: string }) {
  const { t, labels } = useMessages();
  const { formatValue } = useFormat();

  return (
    <DataTable {...props}>
      <DataColumn id="id" label={t(labels.wallet)} width="220px">
        {(row: any) => (
          <Link href={`/websites/${websiteId}/users/${encodeURIComponent(row.id)}`}>
            <Row alignItems="center" gap="3">
              <Avatar seed={row.id} size={32} />
              <Text weight="bold">{shortId(row.id)}</Text>
            </Row>
          </Link>
        )}
      </DataColumn>
      <DataColumn id="visits" label={t(labels.sessions)} width="90px" />
      <DataColumn id="events" label={t(labels.events)} width="80px" />
      <DataColumn id="country" label={t(labels.country)} width="160px">
        {(row: any) => (
          <TypeIcon type="country" value={row.country}>
            {formatValue(row.country, 'country')}
          </TypeIcon>
        )}
      </DataColumn>
      <DataColumn id="device" label={t(labels.device)} width="120px">
        {(row: any) => (
          <TypeIcon type="device" value={row.device}>
            {formatValue(row.device, 'device')}
          </TypeIcon>
        )}
      </DataColumn>
      <DataColumn id="firstAt" label={t(labels.firstSeen)} width="140px">
        {(row: any) => <DateDistance date={new Date(row.firstAt)} />}
      </DataColumn>
      <DataColumn id="lastAt" label={t(labels.lastSeen)} width="140px">
        {(row: any) => <DateDistance date={new Date(row.lastAt)} />}
      </DataColumn>
    </DataTable>
  );
}
