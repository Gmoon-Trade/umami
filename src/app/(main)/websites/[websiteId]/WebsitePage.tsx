'use client';
import { Column } from '@umami/react-zen';
import { useState } from 'react';
import { ExpandedViewModal } from '@/app/(main)/websites/[websiteId]/ExpandedViewModal';
import { Panel } from '@/components/common/Panel';
import type {
  OverviewBreakdown,
  OverviewMetric,
} from '@/components/hooks/queries/useOverviewQuery';
import { DialogButton } from '@/components/input/DialogButton';
import type { AnnotationRange } from '@/lib/annotations';
import { AnnotationsButton } from './annotations/AnnotationsButton';
import { AnnotationsModal } from './annotations/AnnotationsModal';
import { OverviewChart } from './overview/OverviewChart';
import { OverviewMetrics } from './overview/OverviewMetrics';
import { WebsiteControls } from './WebsiteControls';
import { WebsitePanels } from './WebsitePanels';

export function WebsitePage({ websiteId }: { websiteId: string }) {
  const [annotationRange, setAnnotationRange] = useState<AnnotationRange | null>(null);
  // Gmoon: the card that drives the chart, and how the chart is split.
  const [metric, setMetric] = useState<OverviewMetric>('visitors');
  const [breakdown, setBreakdown] = useState<OverviewBreakdown>('channel');

  return (
    <Column gap>
      <WebsiteControls websiteId={websiteId} allowBounceFilter={true} />
      <OverviewMetrics websiteId={websiteId} selected={metric} onSelect={setMetric} />
      <Panel minHeight="520px">
        <OverviewChart
          websiteId={websiteId}
          metric={metric}
          breakdown={breakdown}
          onBreakdownChange={setBreakdown}
          onAnnotationMoreClick={setAnnotationRange}
          legendActions={<AnnotationsButton websiteId={websiteId} />}
        />
      </Panel>
      <WebsitePanels websiteId={websiteId} />
      <ExpandedViewModal websiteId={websiteId} />
      <DialogButton
        isOpen={!!annotationRange}
        onOpenChange={isOpen => !isOpen && setAnnotationRange(null)}
        title={null}
        width="800px"
      >
        {({ close }) =>
          annotationRange && (
            <AnnotationsModal
              websiteId={websiteId}
              range={annotationRange}
              onClose={() => {
                close();
                setAnnotationRange(null);
              }}
            />
          )
        }
      </DialogButton>
    </Column>
  );
}
