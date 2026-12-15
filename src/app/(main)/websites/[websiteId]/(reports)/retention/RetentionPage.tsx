'use client';
import { Button, Column, Icon, ListItem, Row, Select, Text } from '@umami/react-zen';
import { useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { useDateRange, useMessages, useTimezone } from '@/components/hooks';
import { X } from '@/components/icons';
import { LookupField } from '@/components/input/LookupField';
import type { RetentionUnit } from '@/queries/sql/retention/getRetention';
import { Retention } from './Retention';

/**
 * Gmoon: the key actions of a wallet in Gmoon (event schema, block G): coming back to any of them is coming back
 * for real, not just to look.
 */
const KEY_ACTIONS = [
  'buy_tx_confirmed',
  'sell_tx_confirmed',
  'vault_deposit_tx_confirmed',
  'coin_create_tx_confirmed',
  'claim_tx_confirmed',
];

/**
 * Gmoon: retention of users (a wallet on every device is one user) over any date range, by day, week or month, with
 * the event that starts a cohort and the events that count as coming back (several, or the key actions at once).
 * Empty events mean any activity.
 */
export function RetentionPage({ websiteId }: { websiteId: string }) {
  const { t, labels } = useMessages();
  const { timezone } = useTimezone();
  const {
    dateRange: { startDate, endDate },
  } = useDateRange({ timezone });
  const [unit, setUnit] = useState<RetentionUnit>('week');
  const [startEvent, setStartEvent] = useState('');
  const [returnEvents, setReturnEvents] = useState<string[]>([]);
  // A new field after each pick, so the lookup is empty again for the next event.
  const [lookupKey, setLookupKey] = useState(0);
  const addReturnEvent = (name: string) => {
    if (name && !returnEvents.includes(name)) {
      setReturnEvents([...returnEvents, name]);
    }
    setLookupKey(key => key + 1);
  };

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
          <Row gap="2" alignItems="center">
            <LookupField
              key={lookupKey}
              websiteId={websiteId}
              type="event"
              value=""
              placeholder={returnEvents.length ? '' : t(labels.anyEvent)}
              onChange={addReturnEvent}
            />
            <Button variant="outline" onPress={() => setReturnEvents(KEY_ACTIONS)}>
              {t(labels.keyActions)}
            </Button>
          </Row>
        </Column>
      </Row>
      {returnEvents.length > 0 && (
        <Row gap="2" wrap="wrap" alignItems="center">
          {returnEvents.map(name => (
            <Button
              key={name}
              size="sm"
              variant="outline"
              onPress={() => setReturnEvents(returnEvents.filter(event => event !== name))}
            >
              <Text>{name}</Text>
              <Icon size="sm">
                <X />
              </Icon>
            </Button>
          ))}
        </Row>
      )}
      <Retention
        websiteId={websiteId}
        startDate={startDate}
        endDate={endDate}
        unit={unit}
        startEvent={startEvent || undefined}
        returnEvent={returnEvents.join(',') || undefined}
      />
    </Column>
  );
}
