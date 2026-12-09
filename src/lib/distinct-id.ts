const WALLET_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * Gmoon: a wallet address is one user whatever its letter case (a checksummed 0xAb.. and 0xab.. are one wallet), so
 * it is stored lowercased; any other distinct ID is kept as sent.
 */
export function normalizeDistinctId<T>(id: T): T {
  return (typeof id === 'string' && WALLET_ADDRESS.test(id) ? id.toLowerCase() : id) as T;
}
