import { Box, Column, Row, Text, Tooltip, TooltipTrigger } from '@umami/react-zen';
import { addDays, format, startOfWeek, subWeeks } from 'date-fns';
import { Fragment, useEffect, useRef } from 'react';
import { useLocale, useMessages } from '@/components/hooks';
import { formatLongNumber } from '@/lib/format';

const WEEKS = 53;
const CELL = 12;
const GAP = 3;

/** Gmoon: one square per day of the last year, brighter on days with more events. */
export function UserActivityHeatmap({ days }: { days: { date: string; events: number }[] }) {
  const { t, labels } = useMessages();
  const { dateLocale } = useLocale();
  const counts = new Map(days.map(day => [day.date, day.events]));
  const max = Math.max(1, ...days.map(day => day.events));
  const scrollRef = useRef<HTMLDivElement>(null);
  const today = new Date();

  // Open on the latest weeks when the year does not fit.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, []);
  const start = startOfWeek(subWeeks(today, WEEKS - 1), { weekStartsOn: 1 });

  const weeks = Array.from({ length: WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(start, week * 7 + day)),
  );

  return (
    <div ref={scrollRef} style={{ overflowX: 'auto', paddingBottom: 4 }}>
      <Row gap="2" style={{ width: 'max-content' }}>
        <Column gap="1" style={{ paddingTop: 20, rowGap: GAP }}>
          {weeks[0].map(date => (
            <Text
              key={date.getDay()}
              size="xs"
              color="muted"
              style={{ height: CELL, lineHeight: `${CELL}px` }}
            >
              {format(date, 'EEE', { locale: dateLocale })}
            </Text>
          ))}
        </Column>
        <Column>
          <Row style={{ height: 20, columnGap: GAP }}>
            {weeks.map((week, i) => {
              const isNewMonth = i > 0 && week[0].getMonth() !== weeks[i - 1][0].getMonth();
              return (
                <Box key={week[0].toISOString()} style={{ width: CELL, overflow: 'visible' }}>
                  {isNewMonth && i < WEEKS - 2 && (
                    <Text size="xs" color="muted" wrap="nowrap">
                      {format(week[0], 'MMM', { locale: dateLocale })}
                    </Text>
                  )}
                </Box>
              );
            })}
          </Row>
          <Row style={{ columnGap: GAP }}>
            {weeks.map(week => (
              <Column key={week[0].toISOString()} style={{ rowGap: GAP }}>
                {week.map(date => {
                  const key = format(date, 'yyyy-MM-dd');
                  const count = counts.get(key) ?? 0;
                  const cell = (
                    <Box
                      backgroundColor="surface-raised"
                      borderRadius="sm"
                      style={{
                        width: CELL,
                        height: CELL,
                        visibility: date > today ? 'hidden' : undefined,
                      }}
                    >
                      {count > 0 && (
                        <Box
                          backgroundColor="primary"
                          borderRadius="sm"
                          style={{ width: CELL, height: CELL, opacity: 0.3 + 0.7 * (count / max) }}
                        />
                      )}
                    </Box>
                  );

                  if (!count) {
                    return <Fragment key={key}>{cell}</Fragment>;
                  }

                  return (
                    <TooltipTrigger key={key} delay={0}>
                      {cell}
                      <Tooltip placement="top" className="bg-transparent p-0">
                        <Box
                          padding
                          borderRadius="md"
                          style={{ backgroundColor: 'rgba(0,0,0,0.8)', color: 'white' }}
                        >
                          <Text size="sm">
                            {`${format(date, 'PP', { locale: dateLocale })}: ${formatLongNumber(count)} ${t(labels.events).toLowerCase()}`}
                          </Text>
                        </Box>
                      </Tooltip>
                    </TooltipTrigger>
                  );
                })}
              </Column>
            ))}
          </Row>
        </Column>
      </Row>
    </div>
  );
}
