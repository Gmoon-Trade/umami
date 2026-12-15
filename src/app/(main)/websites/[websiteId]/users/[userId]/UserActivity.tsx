import {
  Box,
  Button,
  Column,
  Dialog,
  DialogTrigger,
  Icon,
  Popover,
  Row,
  Text,
} from '@umami/react-zen';
import { isToday } from 'date-fns';
import { useState } from 'react';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { TypeIcon } from '@/components/common/TypeIcon';
import { useMessages, useTimezone, useUserActivityQuery } from '@/components/hooks';
import { ChevronDown, ChevronUp, Eye, FileText } from '@/components/icons';
import { DateFilter } from '@/components/input/DateFilter';
import { EventData } from '@/components/metrics/EventData';
import { Lightning } from '@/components/svg';
import { parseDateRange } from '@/lib/date';
import { WalletIcon } from './WalletIcon';

interface ActivityItem {
  eventId: string;
  createdAt: string;
  urlPath: string;
  eventName: string;
  sessionId: string;
  visitId: string;
  hostname: string;
  hasData: boolean;
  /** The wallet app the event was made with (the `wallet` param), if it says. */
  wallet: string | null;
}

/** Gmoon: the user's events from every session, one card per day, newest first. */
export function UserActivity({
  websiteId,
  userId,
  firstAt,
  lastAt,
  sessions,
}: {
  websiteId: string;
  userId: string;
  firstAt: string;
  lastAt: string;
  sessions: { id: string; country: string; device: string; browser: string }[];
}) {
  const { formatTimezoneDate } = useTimezone();
  const [dateValue, setDateValue] = useState('all');
  const range =
    dateValue === 'all'
      ? { startDate: new Date(firstAt), endDate: new Date(lastAt) }
      : parseDateRange(dateValue);
  const { data, isLoading, error } = useUserActivityQuery(
    websiteId,
    userId,
    range?.startDate,
    range?.endDate,
  );
  const sessionById = new Map(sessions.map(session => [session.id, session]));

  const days: { key: string; items: ActivityItem[] }[] = [];
  for (const item of (data ?? []) as ActivityItem[]) {
    const key = formatTimezoneDate(item.createdAt, 'yyyy-MM-dd');
    if (days[days.length - 1]?.key !== key) {
      days.push({ key, items: [] });
    }
    days[days.length - 1].items.push(item);
  }

  return (
    <Column gap="4">
      <Row>
        <DateFilter value={dateValue} onChange={setDateValue} showAllTime renderDate />
      </Row>
      <LoadingPanel data={data} isLoading={isLoading} error={error}>
        <Column gap="3">
          {days.map(({ key, items }) => (
            <DayCard key={key} websiteId={websiteId} items={items} sessionById={sessionById} />
          ))}
        </Column>
      </LoadingPanel>
    </Column>
  );
}

type SessionInfo = { id: string; country: string; device: string; browser: string };

/** Device icons of these sessions and the wallets of these events, each once. */
function Badges({
  sessions,
  items,
  types,
}: {
  sessions: SessionInfo[];
  items: ActivityItem[];
  types: ('country' | 'device' | 'browser')[];
}) {
  const icons = [...new Set(sessions.flatMap(s => types.map(type => `${type}:${s[type]}`)))]
    .map(value => value.split(':') as [string, string])
    .filter(([, value]) => value && value !== 'null');
  const wallets = [...new Set(items.map(item => item.wallet).filter(Boolean))];

  return (
    <Row alignItems="center" gap="2">
      {icons.map(([type, value]) => (
        <TypeIcon key={`${type}:${value}`} type={type as any} value={value} />
      ))}
      {wallets.map(wallet => (
        <WalletIcon key={wallet} name={wallet} />
      ))}
    </Row>
  );
}

/** "3 events · 1 view": events and views are counted apart, as in the users list and the wallet card. */
function useCounts() {
  const { t, labels } = useMessages();
  const count = (n: number, one: string, many: string) =>
    `${n} ${t(n === 1 ? one : many).toLowerCase()}`;

  return (items: ActivityItem[]) => {
    const events = items.filter(item => item.eventName).length;
    return `${count(events, labels.event, labels.events)} · ${count(items.length - events, labels.view, labels.views)}`;
  };
}

/**
 * One day, split into sessions: a session is one visit (no 30 minute break), as the Sessions row of the card counts.
 * Two visits from different devices, or from one device hours apart, are two sessions.
 */
function DayCard({
  websiteId,
  items,
  sessionById,
}: {
  websiteId: string;
  items: ActivityItem[];
  sessionById: Map<string, SessionInfo>;
}) {
  const { t, labels } = useMessages();
  const { formatTimezoneDate } = useTimezone();
  const counts = useCounts();
  const [isOpen, setIsOpen] = useState(true);
  const date = items[0].createdAt;
  const title = `${isToday(new Date(date)) ? `${t(labels.today)} · ` : ''}${formatTimezoneDate(date, 'PPP')}`;
  const sessionsOf = (list: ActivityItem[]) =>
    [...new Set(list.map(item => item.sessionId))].map(id => sessionById.get(id)).filter(Boolean);

  // Items come newest first; a visit keeps the place of its latest event.
  const visits = new Map<string, ActivityItem[]>();
  for (const item of items) {
    const key = item.visitId ?? item.sessionId;
    visits.set(key, [...(visits.get(key) ?? []), item]);
  }

  return (
    <Box border borderRadius="lg" paddingX="4" paddingY="3">
      <Row
        alignItems="center"
        justifyContent="space-between"
        gap="3"
        style={{ cursor: 'pointer' }}
        onClick={() => setIsOpen(!isOpen)}
      >
        <Row alignItems="center" gap="3" minWidth="0">
          <Text weight="bold" wrap="nowrap">
            {title}
          </Text>
          <Badges
            sessions={sessionsOf(items)}
            items={items}
            types={['country', 'device', 'browser']}
          />
        </Row>
        <Row alignItems="center" gap="2">
          <Text color="muted" wrap="nowrap">
            {counts(items)}
          </Text>
          <Icon size="sm">{isOpen ? <ChevronUp /> : <ChevronDown />}</Icon>
        </Row>
      </Row>
      {isOpen && (
        <Column marginTop="3" gap="3">
          {[...visits].map(([key, visit]) => (
            <Column key={key}>
              <Row
                alignItems="center"
                justifyContent="space-between"
                gap="3"
                height="36px"
                paddingX="3"
                borderRadius="md"
                backgroundColor="surface-raised"
              >
                <Row alignItems="center" gap="3" minWidth="0">
                  <Text size="sm" weight="bold" wrap="nowrap">
                    {`${t(labels.session)} · ${formatTimezoneDate(visit[visit.length - 1].createdAt, 'p')} - ${formatTimezoneDate(visit[0].createdAt, 'p')}`}
                  </Text>
                  <Badges
                    sessions={sessionsOf(visit)}
                    items={visit}
                    types={['device', 'browser']}
                  />
                </Row>
                <Text size="sm" color="muted" wrap="nowrap">
                  {counts(visit)}
                </Text>
              </Row>
              {visit.map(item => (
                <EventRow key={item.eventId} websiteId={websiteId} item={item} />
              ))}
            </Column>
          ))}
        </Column>
      )}
    </Box>
  );
}

function EventRow({ websiteId, item }: { websiteId: string; item: ActivityItem }) {
  const { formatTimezoneDate } = useTimezone();
  const { eventId, createdAt, urlPath, eventName, hostname, hasData } = item;

  return (
    <Row
      alignItems="center"
      justifyContent="space-between"
      gap="3"
      height="40px"
      paddingX="3"
      style={{ borderBottom: '1px solid var(--zen-border)' }}
    >
      <Row alignItems="center" gap="2" minWidth="0">
        <Icon size="sm">{eventName ? <Lightning /> : <Eye />}</Icon>
        <Text truncate title={eventName || urlPath}>
          {eventName || (
            <a href={`//${hostname}${urlPath}`} target="_blank" rel="noreferrer noopener">
              {urlPath}
            </a>
          )}
        </Text>
        {hasData && <PropertiesButton websiteId={websiteId} eventId={eventId} />}
      </Row>
      <Text color="muted" wrap="nowrap">
        {formatTimezoneDate(createdAt, 'p')}
      </Text>
    </Row>
  );
}

function PropertiesButton(props: { websiteId: string; eventId: string }) {
  return (
    <DialogTrigger>
      <Button variant="quiet">
        <Icon size="sm">
          <FileText />
        </Icon>
      </Button>
      <Popover side="right" sideOffset={8}>
        <Dialog>
          <EventData {...props} />
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
