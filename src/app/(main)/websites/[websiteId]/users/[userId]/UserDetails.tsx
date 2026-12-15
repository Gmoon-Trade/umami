import { Column, Icon, Row, Text } from '@umami/react-zen';
import type { ReactNode } from 'react';
import { DateDistance } from '@/components/common/DateDistance';
import { Favicon } from '@/components/common/Favicon';
import { TypeIcon } from '@/components/common/TypeIcon';
import { useFormat, useMessages, useTimezone } from '@/components/hooks';
import {
  Clock,
  Earth,
  Laptop,
  Link2,
  Megaphone,
  MonitorSmartphone,
  Rocket,
  SlidersHorizontal,
  Tag,
} from '@/components/icons';
import { decodePunycodeDomain } from '@/lib/format';

/**
 * Gmoon: the left column of the wallet card, one row per property.
 * Sessions here are visits (a stretch of activity with no 30 minute break), as in product analytics.
 * Referrer and UTM are from the first visit. Activated is the wallet's earliest `activated` event.
 * Then the identify data, latest value of each key.
 */
export function UserDetails({ data }) {
  const { t, labels } = useMessages();
  const { formatValue } = useFormat();
  const { formatTimezoneDate } = useTimezone();

  return (
    <Column gap="4">
      <Detail icon={<MonitorSmartphone />} label={t(labels.sessions)}>
        {data.visits}
      </Detail>
      <Detail icon={<Clock />} label={t(labels.firstSeen)}>
        <DateDistance date={new Date(data.firstAt)} />
      </Detail>
      <Detail icon={<Clock />} label={t(labels.lastSeen)}>
        <DateDistance date={new Date(data.lastAt)} />
      </Detail>
      <Detail icon={<Earth />} label={t(labels.country)}>
        {data.country && (
          <TypeIcon type="country" value={data.country}>
            {formatValue(data.country, 'country')}
          </TypeIcon>
        )}
      </Detail>
      <Detail icon={<Laptop />} label={t(labels.device)}>
        {data.device && (
          <TypeIcon type="device" value={data.device}>
            {formatValue(data.device, 'device')}
          </TypeIcon>
        )}
      </Detail>
      <Detail icon={<Link2 />} label={t(labels.referrer)}>
        {data.referrerDomain && (
          <Row alignItems="center" gap="2" minWidth="0">
            <Favicon domain={data.referrerDomain} />
            <Text truncate>{decodePunycodeDomain(data.referrerDomain)}</Text>
          </Row>
        )}
      </Detail>
      <Detail icon={<Tag />} label={t(labels.utmSource)}>
        {data.utmSource}
      </Detail>
      <Detail icon={<Tag />} label={t(labels.utmMedium)}>
        {data.utmMedium}
      </Detail>
      <Detail icon={<Megaphone />} label={t(labels.utmCampaign)}>
        {data.utmCampaign}
      </Detail>
      <Detail icon={<Rocket />} label={t(labels.activated)}>
        {data.activatedAt && (
          <Text truncate>
            {[data.activationEvent, formatTimezoneDate(data.activatedAt, 'd MMM')]
              .filter(Boolean)
              .join(', ')}
          </Text>
        )}
      </Detail>
      {/* `activated: true` repeats the Activated row above. */}
      {data.properties
        .filter(({ key }) => key !== 'activated')
        .map(({ key, value }) => (
          <Detail key={key} icon={<SlidersHorizontal />} label={key}>
            {value && (
              <Text truncate title={value}>
                {value}
              </Text>
            )}
          </Detail>
        ))}
    </Column>
  );
}

function Detail({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <Row alignItems="center" justifyContent="space-between" gap="3" minHeight="28px">
      <Row alignItems="center" gap="2" style={{ flexShrink: 0 }}>
        <Icon size="sm" color="muted">
          {icon}
        </Icon>
        <Text color="muted">{label}</Text>
      </Row>
      <Row justifyContent="flex-end" minWidth="0">
        {children ?? <Text color="muted">-</Text>}
      </Row>
    </Row>
  );
}
