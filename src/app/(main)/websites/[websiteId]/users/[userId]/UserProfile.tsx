'use client';
import { Breadcrumb, Breadcrumbs, Column, Grid, Row, Text } from '@umami/react-zen';
import { Avatar } from '@/components/common/Avatar';
import { CopyButton } from '@/components/common/CopyButton';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useMessages, useMobile, useWebsiteUserQuery } from '@/components/hooks';
import { shortId } from '../UsersTable';
import { UserActivity } from './UserActivity';
import { UserActivityHeatmap } from './UserActivityHeatmap';
import { UserDetails } from './UserDetails';

/** Gmoon: the wallet card. Left: who the user is. Right: what they did, by day. */
export function UserProfile({ websiteId, userId }: { websiteId: string; userId: string }) {
  const { data, isLoading, error } = useWebsiteUserQuery(websiteId, userId);
  const { t, labels } = useMessages();
  const { isMobile } = useMobile();

  return (
    <LoadingPanel data={data} isLoading={isLoading} error={error}>
      {data && (
        <Column gap="4">
          <Breadcrumbs>
            <Breadcrumb>
              <Link href={`/websites/${websiteId}/users`}>{t(labels.users)}</Link>
            </Breadcrumb>
            <Breadcrumb>{shortId(data.id)}</Breadcrumb>
          </Breadcrumbs>
          <Grid columns={isMobile ? '1fr' : '340px minmax(0, 1fr)'} gap="4" alignItems="start">
            <Panel>
              <Column gap="6">
                <Column alignItems="center" gap="3">
                  <Avatar seed={data.id} size={128} />
                  <Row alignItems="center" gap="1">
                    <Text size="lg" weight="bold">
                      {shortId(data.id)}
                    </Text>
                    <CopyButton value={data.id} />
                  </Row>
                </Column>
                <UserDetails data={data} />
              </Column>
            </Panel>
            <Panel minWidth="0">
              <Column gap="6">
                <UserActivityHeatmap days={data.days} />
                <UserActivity
                  websiteId={websiteId}
                  userId={userId}
                  firstAt={data.firstAt}
                  lastAt={data.lastAt}
                  sessions={data.sessionList}
                />
              </Column>
            </Panel>
          </Grid>
        </Column>
      )}
    </LoadingPanel>
  );
}
