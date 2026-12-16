import { EVENT_TYPE } from '@/lib/constants';
import prisma from '@/lib/prisma';

/**
 * Gmoon: the Transaction failures report. An attempt is one click on an action button (`*_initialized`); its outcome
 * is what followed in the same session before the next click on that action (an hour at most): confirmed, failed
 * (rejected in the wallet, an error, or unknown) or nothing (abandoned: the tab was closed). Ref codes have no click
 * event, so each of their outcomes is an attempt of its own. Postgres only, like the rest of the fork.
 */

export const TX_ACTIONS = [
  'buy',
  'sell',
  'deposit',
  'withdraw',
  'claim',
  'create',
  'refUse',
  'refSet',
] as const;
export type TxAction = (typeof TX_ACTIONS)[number];

/** The actions whose wallet requests are tracked step by step (the "Where it breaks" block). */
export const TX_STEP_ACTIONS: TxAction[] = ['buy', 'sell', 'deposit', 'create'];

type Kind = 'init' | 'step' | 'final' | 'ok' | 'fail';

/** Every event of the report: its action and its kind. `final` is the request of the action itself. */
const EVENTS: [string, TxAction, Kind][] = [
  ['buy_initialized', 'buy', 'init'],
  ['buy_tx_step_approve', 'buy', 'step'],
  ['buy_tx_step_permit', 'buy', 'step'],
  ['buy_tx_step_swap', 'buy', 'final'],
  ['buy_tx_confirmed', 'buy', 'ok'],
  ['buy_tx_failed', 'buy', 'fail'],
  ['sell_initialized', 'sell', 'init'],
  ['sell_tx_step_approve', 'sell', 'step'],
  ['sell_tx_step_permit', 'sell', 'step'],
  ['sell_tx_step_swap', 'sell', 'final'],
  ['sell_tx_confirmed', 'sell', 'ok'],
  ['sell_tx_failed', 'sell', 'fail'],
  ['vault_deposit_initialized', 'deposit', 'init'],
  ['vault_deposit_tx_step_approve', 'deposit', 'step'],
  ['vault_deposit_tx_step_deposit', 'deposit', 'final'],
  ['vault_deposit_tx_confirmed', 'deposit', 'ok'],
  ['vault_deposit_tx_failed', 'deposit', 'fail'],
  ['vault_withdraw_initialized', 'withdraw', 'init'],
  ['vault_withdraw_tx_step_withdraw', 'withdraw', 'final'],
  ['vault_withdraw_tx_step_claim', 'withdraw', 'step'],
  ['vault_withdraw_tx_confirmed', 'withdraw', 'ok'],
  ['vault_withdraw_tx_failed', 'withdraw', 'fail'],
  ['claim_initialized', 'claim', 'init'],
  ['claim_tx_confirmed', 'claim', 'ok'],
  ['claim_tx_failed', 'claim', 'fail'],
  ['coin_create_initialized', 'create', 'init'],
  ['coin_create_tx_step_approve', 'create', 'step'],
  ['coin_create_tx_step_create', 'create', 'final'],
  ['coin_create_tx_confirmed', 'create', 'ok'],
  ['coin_create_tx_failed', 'create', 'fail'],
  ['referral_code_used_tx_confirmed', 'refUse', 'ok'],
  ['referral_code_used_tx_failed', 'refUse', 'fail'],
  ['referral_code_set_tx_confirmed', 'refSet', 'ok'],
  ['referral_code_set_tx_failed', 'refSet', 'fail'],
];

const NAMES = EVENTS.map(([name, action, kind]) => `('${name}', '${action}', '${kind}')`).join(
  ', ',
);

/** Failure reasons that are not ours: the person said no in the wallet, or the outcome is not known. */
const OUTCOME_SQL = `
  case
    when a.ok then 'ok'
    when a.fail_id is null then 'abandoned'
    when f.reason = 'rejected' then 'rejected'
    when f.reason = 'unknown' then 'unknown'
    else 'error'
  end`;

export interface TxParams {
  websiteId: string;
  startDate: Date;
  endDate: Date;
}

export interface TxCounts {
  tries: number;
  ok: number;
  rejected: number;
  error: number;
  unknown: number;
  abandoned: number;
}

/**
 * One row per attempt in the range: the action, who and on what device, the wallet and dollars of the click,
 * whether the wallet showed a request, whether it got to the action's own request, and the outcome.
 */
function attemptsQuery() {
  const { getUserKeySQL } = prisma;

  return `
    names (event_name, action, kind) as (values ${NAMES}),
    x as (
      select
        website_event.event_id,
        website_event.session_id,
        website_event.created_at,
        ${getUserKeySQL('session')} as user_key,
        session.device,
        n.action,
        n.kind
      from website_event
      join session
        on session.session_id = website_event.session_id
        and session.website_id = website_event.website_id
      join names n on n.event_name = website_event.event_name
      where website_event.website_id = {{websiteId::uuid}}
        and website_event.event_type = ${EVENT_TYPE.customEvent}
        and website_event.created_at between {{startDate}} and {{endDate}}::timestamptz + interval '1 hour'
    ),
    inits as (
      select x.*,
        lead(x.created_at) over (partition by x.session_id, x.action order by x.created_at, x.event_id) as next_at
      from x
      where x.kind = 'init'
    ),
    attempts_raw as (
      select i.event_id, i.action, i.created_at, i.user_key, i.device,
        coalesce(bool_or(o.kind in ('step', 'final', 'ok')), false) as shown,
        coalesce(bool_or(o.kind in ('final', 'ok')), false) as final,
        coalesce(bool_or(o.kind = 'ok'), false) as ok,
        (array_agg(o.event_id order by o.created_at, o.event_id) filter (where o.kind = 'fail'))[1] as fail_id
      from inits i
      left join x o
        on o.session_id = i.session_id
        and o.action = i.action
        and o.kind != 'init'
        and o.created_at >= i.created_at
        and o.created_at < least(coalesce(i.next_at, 'infinity'::timestamptz), i.created_at + interval '1 hour')
      where i.created_at between {{startDate}} and {{endDate}}
      group by 1, 2, 3, 4, 5
      union all
      select x.event_id, x.action, x.created_at, x.user_key, x.device,
        true, true, x.kind = 'ok', case when x.kind = 'fail' then x.event_id end
      from x
      where x.action in ('refUse', 'refSet')
        and x.kind in ('ok', 'fail')
        and x.created_at between {{startDate}} and {{endDate}}
    ),
    attempts as (
      select a.*, ${OUTCOME_SQL} as outcome, w.string_value as wallet
      from attempts_raw a
      left join lateral (
        select max(string_value) filter (where data_key = 'reason') as reason
        from event_data
        where website_event_id = a.fail_id
      ) f on true
      left join lateral (
        select string_value
        from event_data
        where website_event_id in (a.event_id, a.fail_id)
          and data_key = 'wallet'
          and coalesce(string_value, '') != ''
        limit 1
      ) w on true
    )`;
}

const COUNT_COLUMNS = `
  count(*) as tries,
  count(*) filter (where outcome = 'ok') as ok,
  count(*) filter (where outcome = 'rejected') as rejected,
  count(*) filter (where outcome = 'error') as error,
  count(*) filter (where outcome = 'unknown') as unknown,
  count(*) filter (where outcome = 'abandoned') as abandoned`;

const toCounts = (row: any): TxCounts => ({
  tries: Number(row?.tries ?? 0),
  ok: Number(row?.ok ?? 0),
  rejected: Number(row?.rejected ?? 0),
  error: Number(row?.error ?? 0),
  unknown: Number(row?.unknown ?? 0),
  abandoned: Number(row?.abandoned ?? 0),
});

function run(sql: string, params: TxParams, name: string) {
  return prisma.rawQuery(sql, { ...params }, name);
}

/** Outcomes per action, every action listed (zeros too), in TX_ACTIONS order. */
export async function getTxByAction(params: TxParams) {
  const rows = await run(
    `with ${attemptsQuery()} select action, ${COUNT_COLUMNS} from attempts group by 1`,
    params,
    'getTxByAction',
  );

  return TX_ACTIONS.map(action => ({
    action,
    ...toCounts(rows.find((r: any) => r.action === action)),
  }));
}

/**
 * Where attempts stop, per action with wallet steps: clicked → the wallet showed a request → got to the action's
 * own request (swap, deposit, create) → confirmed. Each step counts the ones after it too.
 */
export async function getTxSteps(params: TxParams) {
  const rows = await run(
    `with ${attemptsQuery()}
    select action,
      count(*) as clicked,
      count(*) filter (where shown) as shown,
      count(*) filter (where final) as final,
      count(*) filter (where outcome = 'ok') as confirmed
    from attempts
    where action in (${TX_STEP_ACTIONS.map(a => `'${a}'`).join(', ')})
    group by 1`,
    params,
    'getTxSteps',
  );

  return TX_STEP_ACTIONS.map(action => {
    const row = rows.find((r: any) => r.action === action);
    return {
      action,
      clicked: Number(row?.clicked ?? 0),
      shown: Number(row?.shown ?? 0),
      final: Number(row?.final ?? 0),
      confirmed: Number(row?.confirmed ?? 0),
    };
  });
}

/** Outcomes by the wallet app of the attempt, or by the device. */
export async function getTxBy(params: TxParams, by: 'wallet' | 'device') {
  const column = by === 'wallet' ? `coalesce(wallet, '')` : `coalesce(device, '')`;
  const rows = await run(
    `with ${attemptsQuery()} select ${column} as "group", ${COUNT_COLUMNS} from attempts group by 1 order by 2 desc`,
    params,
    `getTxBy${by}`,
  );

  return rows.map((row: any) => ({ group: row.group ?? '', ...toCounts(row) }));
}

/** Failures in the range by reason and error code; refusals by the wallet request they happened on. */
export async function getTxReasons(params: TxParams) {
  const rows = await run(
    `with ${attemptsQuery()},
    failed as (
      select x.event_id, x.user_key, x.created_at,
        max(d.string_value) filter (where d.data_key = 'reason') as reason,
        max(d.string_value) filter (where d.data_key = 'error') as error,
        max(d.string_value) filter (where d.data_key = 'step') as step
      from x
      left join event_data d on d.website_event_id = x.event_id
      where x.kind = 'fail' and x.created_at between {{startDate}} and {{endDate}}
      group by 1, 2, 3
    )
    select coalesce(reason, '') as reason,
      case when reason in ('rejected', 'unknown') then '' else coalesce(error, '') end as error,
      case when reason = 'rejected' then coalesce(step, '') else '' end as step,
      count(*) as times,
      count(distinct user_key) as users,
      max(created_at) as "lastAt"
    from failed
    group by 1, 2, 3
    order by 4 desc, 6 desc
    limit 50`,
    params,
    'getTxReasons',
  );

  return rows.map((row: any) => ({
    reason: row.reason ?? '',
    error: row.error ?? '',
    step: row.step ?? '',
    times: Number(row.times ?? 0),
    users: Number(row.users ?? 0),
    lastAt: row.lastAt,
  }));
}

/** The latest failures, one by one: who, what, on which request, why, the wallet and the dollars. */
export async function getTxFeed(params: TxParams, limit = 50) {
  const rows = await run(
    `with ${attemptsQuery()}
    select x.event_id as id, x.created_at as "createdAt", x.user_key as "userKey", x.action, x.device,
      max(d.string_value) filter (where d.data_key = 'reason') as reason,
      max(d.string_value) filter (where d.data_key = 'error') as error,
      max(d.string_value) filter (where d.data_key = 'step') as step,
      max(d.string_value) filter (where d.data_key = 'wallet') as wallet,
      max(d.number_value) filter (where d.data_key = 'amount_usd') as "amountUsd"
    from x
    left join event_data d on d.website_event_id = x.event_id
    where x.kind = 'fail' and x.created_at between {{startDate}} and {{endDate}}
    group by 1, 2, 3, 4, 5
    order by 2 desc
    limit ${Math.max(1, Math.min(200, Math.floor(limit)))}`,
    params,
    'getTxFeed',
  );

  return rows.map((row: any) => ({
    id: row.id,
    createdAt: row.createdAt,
    userKey: row.userKey,
    action: row.action as TxAction,
    device: row.device ?? '',
    reason: row.reason ?? '',
    error: row.error ?? '',
    step: row.step ?? '',
    wallet: row.wallet ?? '',
    amountUsd: row.amountUsd === null || row.amountUsd === undefined ? null : Number(row.amountUsd),
  }));
}
