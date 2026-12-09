'use client';
import { Column, ListItem, Row, Select, Text } from '@umami/react-zen';
import { useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { useDateRange, useMessages, useTimezone } from '@/components/hooks';
import { LookupField } from '@/components/input/LookupField';
import type { RetentionUnit } from '@/queries/sql/retention/getRetention';
import { Retention } from './Retention';

/**
 * Gmoon: retention of users (a wallet on every device is one user) over any date range, by day, week or month, with
 * the event that starts a cohort and the event that counts as coming back. Empty events mean any activity.
 */
export function RetentionPage({ websiteId }: { websiteId: string }) {
  const { t, labels } = useMessages();
  const { timezone } = useTimezone();
  const {
    dateRange: { startDate, endDate },
  } = useDateRange({ timezone });
  const [unit, setUnit] = useState<RetentionUnit>('week');
  const [startEvent, setStartEvent] = useState('');
  const [returnEvent, setReturnEvent] = useState('');

  return (
    <Column gap>
      <WebsiteControls websiteId={websiteId} />
      <Row gap="4" alignItems="flex-end" wrap="wrap">
        <Column gap="1">
          <Text weight="bold">{t(labels.retentionBy)}</Text>
          <Select
            aria-label={t(labels.retentionBy)}
            value={unit}
            onChange={value => setUnit(value as RetentionUnit)}
            buttonProps={{ style: { minWidth: '140px' } }}
          >
            <ListItem id="day">{t(labels.day)}</ListItem>
            <ListItem id="week">{t(labels.week)}</ListItem>
            <ListItem id="month">{t(labels.month)}</ListItem>
          </Select>
        </Column>
        <Column gap="1" minWidth="240px">
          <Text weight="bold">{t(labels.startEvent)}</Text>
          <LookupField
            websiteId={websiteId}
            type="event"
            value={startEvent}
            placeholder={t(labels.anyEvent)}
            onChange={setStartEvent}
          />
        </Column>
        <Column gap="1" minWidth="240px">
          <Text weight="bold">{t(labels.returnEvent)}</Text>
          <LookupField
            websiteId={websiteId}
            type="event"
            value={returnEvent}
            placeholder={t(labels.anyEvent)}
            onChange={setReturnEvent}
          />
        </Column>
      </Row>
      <Retention
        websiteId={websiteId}
        startDate={startDate}
        endDate={endDate}
        unit={unit}
        startEvent={startEvent || undefined}
        returnEvent={returnEvent || undefined}
      />
    </Column>
  );
}
