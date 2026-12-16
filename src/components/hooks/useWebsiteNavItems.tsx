import { Activity, Eye, Rocket, TriangleAlert, Wallet } from '@/components/icons';
import { Funnel, Lightning, Magnet, Path } from '@/components/svg';
import { useMessages } from './useMessages';
import { useNavigation } from './useNavigation';

export function useWebsiteNavItems(websiteId: string) {
  const { t, labels } = useMessages();
  const { pathname, renderUrl } = useNavigation();
  const resetParams = {
    search: undefined,
    page: undefined,
  };

  const renderPath = (path: string) =>
    renderUrl(`/websites/${websiteId}${path}`, {
      ...resetParams,
      event: undefined,
      compare: undefined,
      view: undefined,
      unit: undefined,
      excludeBounce: undefined,
    });

  // Gmoon: only what the team uses, Formo style. Compare, Breakdown, Goals, Replays, Heatmaps, Segments, Cohorts, UTM,
  // Revenue, Attribution, Realtime, Performance and Errors are out of the menu: the overview panels and the sections
  // below answer their questions with wallets and first-touch sources. The pages still open by their links.
  const items = [
    {
      label: t(labels.traffic),
      items: [
        {
          id: 'overview',
          label: t(labels.overview),
          icon: <Eye />,
          path: renderPath(''),
        },
        {
          id: 'events',
          label: t(labels.events),
          icon: <Lightning />,
          path: renderPath('/events'),
        },
      ],
    },
    {
      label: t(labels.audience),
      items: [
        // Users are wallets, each with every session on every device. No Sessions item: its sessions are
        // device + IP + month, so one person is many rows.
        {
          id: 'users',
          label: t(labels.users),
          icon: <Wallet />,
          path: renderPath('/users'),
        },
        // Gmoon: DAU / WAU / MAU of wallets, new vs returning, by source and country.
        {
          id: 'activeWallets',
          label: t(labels.activeWallets),
          icon: <Activity />,
          path: renderPath('/active-wallets'),
        },
      ],
    },
    {
      label: t(labels.behavior),
      items: [
        // Gmoon: new visitors from the first visit to the first key action, with the window and the reasons.
        {
          id: 'activation',
          label: t(labels.activation),
          icon: <Rocket />,
          path: renderPath('/activation'),
        },
        // Gmoon: what happens after a click on an action button: outcomes, where it breaks, reasons.
        {
          id: 'transactions',
          label: t(labels.txFailures),
          icon: <TriangleAlert />,
          path: renderPath('/transactions'),
        },
        {
          id: 'funnel',
          label: t(labels.funnels),
          icon: <Funnel />,
          path: renderPath('/funnels'),
        },
        {
          id: 'retention',
          label: t(labels.retention),
          icon: <Magnet />,
          path: renderPath('/retention'),
        },
        {
          id: 'journeys',
          label: t(labels.journeys),
          icon: <Path />,
          path: renderPath('/journeys'),
        },
      ],
    },
  ];

  const selectedKey = items
    .flatMap(e => e.items)
    .find(
      ({ path }) =>
        path &&
        (pathname.endsWith(path.split('?')[0]) ||
          (path.split('?')[0].endsWith('/errors') && pathname.includes('/errors/'))),
    )?.id;

  return { items, selectedKey, renderPath };
}
