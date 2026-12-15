import { Grid } from '@umami/react-zen';
import { GridRow } from '@/components/common/GridRow';
import { Panel } from '@/components/common/Panel';
import { useMobile } from '@/components/hooks';
import { WorldMap } from '@/components/metrics/WorldMap';
import { OverviewPanel } from './overview/OverviewPanel';

/**
 * Gmoon: the panels under the overview chart, Formo style. Each one picks its rows with tabs and what they count
 * with a dropdown (visitors, visits, wallets, transactions, volume).
 */
export function WebsitePanels({ websiteId }: { websiteId: string }) {
  const { isMobile } = useMobile();
  const minHeight = '560px';

  return (
    <Grid gap="3">
      <GridRow layout="two">
        <OverviewPanel
          websiteId={websiteId}
          minHeight={minHeight}
          tabs={[
            { id: 'path', label: 'pages' },
            { id: 'entry', label: 'entries' },
            { id: 'exit', label: 'exits' },
          ]}
        />
        <OverviewPanel
          websiteId={websiteId}
          minHeight={minHeight}
          tabs={[
            { id: 'channel', label: 'channels' },
            { id: 'referrer', label: 'referrers' },
            { id: 'utm', label: 'utm' },
            { id: 'referral', label: 'referrals' },
          ]}
        />
      </GridRow>

      <GridRow layout="two">
        <OverviewPanel
          websiteId={websiteId}
          minHeight={minHeight}
          tabs={[
            { id: 'device', label: 'devices' },
            { id: 'os', label: 'os' },
            { id: 'browser', label: 'browsers' },
          ]}
        />
        <OverviewPanel
          websiteId={websiteId}
          minHeight={minHeight}
          tabs={[{ id: 'walletApp', label: 'walletApp' }]}
        />
      </GridRow>

      <GridRow layout="two-one">
        <Panel paddingX="0" paddingY="0" style={{ gridColumn: isMobile ? 'span 1' : 'span 2' }}>
          <WorldMap websiteId={websiteId} />
        </Panel>
        <OverviewPanel
          websiteId={websiteId}
          minHeight={minHeight}
          tabs={[{ id: 'country', label: 'countries' }]}
        />
      </GridRow>
    </Grid>
  );
}
