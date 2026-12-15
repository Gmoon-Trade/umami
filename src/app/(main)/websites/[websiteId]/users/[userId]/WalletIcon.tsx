import { Box, Icon, Tooltip, TooltipTrigger } from '@umami/react-zen';
import { Wallet } from '@/components/icons';

/** Logos in public/images/wallet, taken from the wallet modal of the Gmoon front (ConnectKit). */
const LOGOS: Record<string, string> = {
  argent: 'argent.svg',
  brave: 'brave.svg',
  browser: 'injected.svg',
  coinbase: 'coinbase.svg',
  cryptocom: 'cryptocom.svg',
  frame: 'frame.svg',
  imtoken: 'imtoken.svg',
  injected: 'injected.svg',
  ledger: 'ledger.svg',
  ledgerlive: 'ledger.svg',
  metamask: 'metamask.svg',
  phantom: 'phantom.png',
  rabby: 'rabby.svg',
  rainbow: 'rainbow.svg',
  robinhood: 'robinhood.png',
  safe: 'safe.svg',
  talisman: 'talisman.svg',
  tokenpocket: 'tokenpocket.svg',
  trust: 'trust.svg',
  walletconnect: 'walletconnect.svg',
  zerion: 'zerion.svg',
};

/** "Rabby Wallet" and "Rabby" are the same logo: lower case, letters and digits, without the word "wallet". */
function logoOf(name: string) {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return LOGOS[key] ?? LOGOS[key.replace(/wallet$/, '')] ?? null;
}

/**
 * Gmoon: the logo of a wallet app by the name the front sends in the `wallet` event param (MetaMask, Rabby Wallet...),
 * with the name on hover (`tooltip={false}` where the name is already shown). An unknown wallet gets a plain wallet
 * icon.
 */
export function WalletIcon({ name, tooltip = true }: { name: string; tooltip?: boolean }) {
  const logo = logoOf(name);
  const icon = (
    <Box style={{ display: 'flex' }}>
      {logo ? (
        <img
          src={`${process.env.basePath || ''}/images/wallet/${logo}`}
          alt={name}
          width={16}
          height={16}
          style={{ borderRadius: 4 }}
        />
      ) : (
        <Icon size="sm">
          <Wallet />
        </Icon>
      )}
    </Box>
  );

  if (!tooltip) return icon;

  return (
    <TooltipTrigger delay={0}>
      {icon}
      <Tooltip placement="top">{name}</Tooltip>
    </TooltipTrigger>
  );
}
