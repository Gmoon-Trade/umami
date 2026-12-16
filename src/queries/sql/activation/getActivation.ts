import { EVENT_TYPE } from '@/lib/constants';
import prisma from '@/lib/prisma';
import { firstTouchQuery } from '../overview/getOverviewStats';

/**
 * Gmoon: the Activation report. New users (first page view in the range) and how far they got within `windowDays`
 * of that first visit, in any visit: visit → connected a wallet → intent (entered an amount, opened coin creation)
 * → clicked Buy / Sell / Deposit / Create coin → activated (the `activated` event, once per wallet). A step counts
 * users who did it and every step before it, in any order within the window, so no step outgrows the one before.
 * A user is a wallet across its sessions, or an anonymous session. Postgres only, like the rest of the fork.
 */

export const ACTIVATION_WINDOWS = [1, 7, 14] as const;
export type ActivationWindow = (typeof ACTIVATION_WINDOWS)[number];

export const ACTIVATION_BREAKDOWNS = [
  'channel',
  'referrer',
  'utm',
  'referral',
  'device',
  'connectSource',
] as const;
export type ActivationBreakdown = (typeof ACTIVATION_BREAKDOWNS)[number];

/** Signs of intent: an amount typed into a trade or a deposit, the coin creation form opened. No wallet needed. */
const INTENT_EVENTS = [
  'buy_amount_entered',
  'sell_amount_entered',
  'vault_deposit_amount_entered',
  'coin_form_opened',
];

/** Clicks that start a key action; each needs a connected wallet and the intent before it. */
const CLICKED_EVENTS = [
  'buy_initialized',
  'sell_initialized',
  'vault_deposit_initialized',
  'coin_create_initialized',
];

export interface ActivationParams {
  websiteId: string;
  startDate: Date;
  endDate: Date;
  windowDays: ActivationWindow;
  timezone?: string;
}

export interface ActivationFunnel {
  newUsers: number;
  connected: number;
  intent: number;
  clicked: number;
  activated: number;
  /** Connected a wallet and showed no intent: came to look, or did not see what to do. */
  connectedNoIntent: number;
  /** Showed intent and never connected: lost on the wallet. */
  intentNoWallet: number;
  /** New users whose window has not passed yet: they may still activate. */
  inWindow: number;
}

const list = (values: string[]) => values.map(v => `'${v}'`).join(', ');

/**
 * Per new user: the first visit, when each step first happened (any time) and whether it fell within the window.
 * A click needs a connected wallet and an amount or a filled form, and activation needs the click: so a click or an
 * activation counts the steps before it too. A wallet that autoconnects sends no wallet_connected, and its owner
 * still reaches the end of the funnel.
 */
function usersQuery() {
  const { getUserKeySQL } = prisma;

  return `
    ev as (
      select
        ${getUserKeySQL('session')} as user_key,
        website_event.session_id,
        website_event.visit_id,
        website_event.event_id,
        website_event.event_type,
        website_event.event_name,
        website_event.created_at
      from website_event
      join session
        on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
      where website_event.website_id = {{websiteId::uuid}}
        and website_event.event_type != ${EVENT_TYPE.performance}
    ),
    -- The first visit is the user's earliest event of any kind, not only a page view: a wallet switched in the
    -- extension mid-page becomes a new user whose first events are custom ones (the page view stays with the
    -- previous wallet).
    firsts as (
      select distinct on (user_key) user_key, created_at as first_at, session_id, visit_id
      from ev
      order by user_key, created_at, event_id
    ),
    steps as (
      select
        f.user_key,
        f.first_at,
        f.session_id,
        f.visit_id,
        f.first_at + make_interval(days => {{windowDays::int}}) as deadline,
        min(e.created_at) filter (where e.event_name = 'wallet_connected') as connected_at,
        min(e.created_at) filter (where e.event_name in (${list(INTENT_EVENTS)})) as intent_at,
        min(e.created_at) filter (where e.event_name in (${list(CLICKED_EVENTS)})) as clicked_at,
        min(e.created_at) filter (where e.event_name = 'activated') as activated_at
      from firsts f
      left join ev e on e.user_key = f.user_key and e.event_type = ${EVENT_TYPE.customEvent}
      where f.first_at between {{startDate}} and {{endDate}}
      group by 1, 2, 3, 4, 5
    ),
    reached as (
      select *,
        coalesce(activated_at <= deadline, false) as is_activated,
        coalesce(activated_at <= deadline or clicked_at <= deadline, false) as is_clicked
      from steps
    ),
    users as (
      select *,
        is_clicked or coalesce(connected_at <= deadline, false) as has_wallet,
        is_clicked or coalesce(intent_at <= deadline, false) as has_intent,
        deadline > now() as in_window
      from reached
    )`;
}

const FUNNEL_COLUMNS = `
  count(*) as "newUsers",
  count(*) filter (where has_wallet) as "connected",
  count(*) filter (where has_wallet and has_intent) as "intent",
  count(*) filter (where is_clicked) as "clicked",
  count(*) filter (where is_activated) as "activated",
  count(*) filter (where has_wallet and not has_intent) as "connectedNoIntent",
  count(*) filter (where has_intent and not has_wallet) as "intentNoWallet",
  count(*) filter (where in_window) as "inWindow"`;

function toFunnel(row: any): ActivationFunnel {
  return {
    newUsers: Number(row?.newUsers ?? 0),
    connected: Number(row?.connected ?? 0),
    intent: Number(row?.intent ?? 0),
    clicked: Number(row?.clicked ?? 0),
    activated: Number(row?.activated ?? 0),
    connectedNoIntent: Number(row?.connectedNoIntent ?? 0),
    intentNoWallet: Number(row?.intentNoWallet ?? 0),
    inWindow: Number(row?.inWindow ?? 0),
  };
}

function run(sql: string, params: ActivationParams, name: string) {
  return prisma.rawQuery(sql, { ...params }, name);
}

export async function getActivationFunnel(params: ActivationParams): Promise<ActivationFunnel> {
  const [row] = await run(
    `with ${usersQuery()} select ${FUNNEL_COLUMNS} from users`,
    params,
    'getActivationFunnel',
  );

  return toFunnel(row);
}

/**
 * The funnel per first-touch source, per device of the first visit, or per where the user first connected a
 * wallet (connect_source: header, trade, onboarding...; empty for users who never connected). Largest groups first.
 */
export async function getActivationBySource(
  params: ActivationParams,
  breakdown: ActivationBreakdown,
): Promise<(ActivationFunnel & { group: string })[]> {
  const groups =
    breakdown === 'device'
      ? `select users.user_key, session.device as value
         from users join session on session.session_id = users.session_id`
      : breakdown === 'connectSource'
        ? `select e.user_key, (array_agg(d.string_value order by e.created_at, e.event_id))[1] as value
           from ev e
           join event_data d on d.website_event_id = e.event_id and d.data_key = 'connect_source'
           where e.event_name = 'wallet_connected'
           group by 1`
        : firstTouchQuery(breakdown, prisma.getUserKeySQL);
  const fallback = breakdown === 'channel' ? `'direct'` : `''`;

  const rows = await run(
    `
    with ${usersQuery()}, groups as (${groups})
    select coalesce(g.value, ${fallback}) as "group", ${FUNNEL_COLUMNS}
    from users
    left join groups g on g.user_key = users.user_key
    group by 1
    order by 2 desc, 1
    limit 20
    `,
    params,
    'getActivationBySource',
  );

  return rows.map((row: any) => ({ group: row.group ?? '', ...toFunnel(row) }));
}

/** New users and activations per week of the first visit; a week whose window still runs is not complete. */
export async function getActivationWeeks(params: ActivationParams) {
  // getDateSQL has no week format. The timezone is a validated IANA name (timezoneParam).
  const tz = (params.timezone || 'UTC').replace(/'/g, '');
  const week = `to_char(date_trunc('week', first_at at time zone '${tz}'), 'YYYY-MM-DD')`;
  const rows = await run(
    `
    with ${usersQuery()}
    select ${week} as week, ${FUNNEL_COLUMNS}
    from users
    group by 1
    order by 1
    `,
    params,
    'getActivationWeeks',
  );

  return rows.map((row: any) => ({ week: row.week, ...toFunnel(row) }));
}

/**
 * How long new users take to activate, whatever the window: so the window itself can be checked. Buckets by time
 * from the first visit, medians from the first visit and from the wallet connection, and page visits before.
 */
export async function getActivationSpeed(params: ActivationParams) {
  const [row] = await run(
    `
    with ${usersQuery()},
    act as (
      select u.*,
        extract(epoch from u.activated_at - u.first_at) as from_first,
        extract(epoch from u.activated_at - u.connected_at) as from_connect,
        (
          select count(distinct e.visit_id)
          from ev e
          where e.user_key = u.user_key
            and e.created_at <= u.activated_at
        ) as visits,
        exists (
          select 1 from ev e
          where e.user_key = u.user_key
            and e.event_name = 'activated'
            and e.session_id = u.session_id
            and e.visit_id = u.visit_id
        ) as first_visit
      from users u
      where u.activated_at is not null
    )
    select
      count(*) filter (where first_visit) as "firstVisit",
      count(*) filter (where not first_visit and from_first < 86400) as "sameDay",
      count(*) filter (where not first_visit and from_first >= 86400 and from_first < 4 * 86400) as "days1to3",
      count(*) filter (where not first_visit and from_first >= 4 * 86400 and from_first < 8 * 86400) as "days4to7",
      count(*) filter (where not first_visit and from_first >= 8 * 86400) as "later",
      percentile_cont(0.5) within group (order by from_first) as "medianFromFirst",
      percentile_cont(0.5) within group (order by from_connect)
        filter (where from_connect >= 0) as "medianFromConnect",
      percentile_cont(0.5) within group (order by visits) as "medianVisits"
    from act
    `,
    params,
    'getActivationSpeed',
  );

  const num = (v: any) => (v === null || v === undefined ? null : Number(v));

  return {
    firstVisit: Number(row?.firstVisit ?? 0),
    sameDay: Number(row?.sameDay ?? 0),
    days1to3: Number(row?.days1to3 ?? 0),
    days4to7: Number(row?.days4to7 ?? 0),
    later: Number(row?.later ?? 0),
    medianFromFirst: num(row?.medianFromFirst),
    medianFromConnect: num(row?.medianFromConnect),
    medianVisits: num(row?.medianVisits),
  };
}

/**
 * Why new users did not connect. Users who opened the modal and never connected in the window, by the screen of
 * their last close; plus failed connections (wallet and reason) and refused network switches among all new users.
 */
export async function getActivationReasons(params: ActivationParams) {
  const rows = await run(
    `
    with ${usersQuery()},
    custom as (
      select e.user_key, e.event_name, e.created_at, e.event_id, d.data_key, d.string_value
      from ev e
      join users u on u.user_key = e.user_key and e.created_at <= u.deadline
      join event_data d on d.website_event_id = e.event_id
      where e.event_name in ('wallet_connect_modal_closed', 'wallet_connection_failed', 'network_switched')
    ),
    closed as (
      select distinct on (c.user_key) c.user_key, c.string_value as screen
      from custom c
      join users u on u.user_key = c.user_key and not u.has_wallet
      where c.event_name = 'wallet_connect_modal_closed' and c.data_key = 'screen'
      order by c.user_key, c.created_at desc, c.event_id desc
    ),
    failed as (
      select w.user_key, w.string_value as wallet, r.string_value as reason
      from custom w
      join custom r on r.event_id = w.event_id and r.data_key = 'reason'
      where w.event_name = 'wallet_connection_failed' and w.data_key = 'wallet'
    ),
    network as (
      select user_key, string_value as result
      from custom
      where event_name = 'network_switched' and data_key = 'result' and string_value != 'success'
    )
    select 'closed' as kind, screen as key, '' as detail, count(*) as users from closed group by 2
    union all
    select 'failed', wallet, reason, count(distinct user_key) from failed group by 2, 3
    union all
    select 'network', result, '', count(distinct user_key) from network group by 2
    order by 4 desc
    `,
    params,
    'getActivationReasons',
  );

  return rows.map((row: any) => ({
    kind: row.kind as 'closed' | 'failed' | 'network',
    key: row.key ?? '',
    detail: row.detail ?? '',
    users: Number(row.users ?? 0),
  }));
}

/** What new users activated with (the activated event's activation_event), within the window. */
export async function getActivationKinds(params: ActivationParams) {
  const rows = await run(
    `
    with ${usersQuery()}
    select d.string_value as kind, count(distinct u.user_key) as users
    from users u
    join ev e on e.user_key = u.user_key and e.event_name = 'activated' and e.created_at <= u.deadline
    join event_data d on d.website_event_id = e.event_id and d.data_key = 'activation_event'
    group by 1
    order by 2 desc
    `,
    params,
    'getActivationKinds',
  );

  return rows.map((row: any) => ({ kind: row.kind ?? '', users: Number(row.users ?? 0) }));
}
