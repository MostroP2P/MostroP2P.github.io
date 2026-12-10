// On-chain donations without a server: addresses are derived in the browser
// from the published donation xpub/zpub, and the first one that has never
// received a transaction (confirmed or in the mempool) is shown.
import { HDKey } from '@scure/bip32';
import { p2wpkh } from '@scure/btc-signer';

const MEMPOOL_API = 'https://mempool.space/api';
const RECEIVE_BRANCH = 0;
// Version bytes: xpub (BIP32) and zpub (BIP84, native segwit)
const VERSIONS: Record<string, { private: number; public: number }> = {
  xpub: { private: 0x0488ade4, public: 0x0488b21e },
  zpub: { private: 0x04b2430c, public: 0x04b24746 },
};
const DEFAULT_MAX_SCAN = 100_000;
const SP_ADDRESS_PATTERN = /^sp1q[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{100,120}$/;

/** Returns a function giving the native segwit (bc1q) receive address at an index. */
export function createAddressDeriver(extendedPublicKey: string): (index: number) => string {
  const versions = VERSIONS[extendedPublicKey.slice(0, 4)];
  if (!versions) throw new Error('Expected a mainnet xpub or zpub');
  const account = HDKey.fromExtendedKey(extendedPublicKey, versions);
  if (account.privateKey) throw new Error('Never publish a private key');
  const receive = account.deriveChild(RECEIVE_BRANCH);

  return index => {
    const { publicKey } = receive.deriveChild(index);
    const { address } = p2wpkh(publicKey!);
    if (!address) throw new Error('Could not derive an address');
    return address;
  };
}

type TxStats = { tx_count?: unknown };

/** Confirmed plus unconfirmed transactions of an address, from mempool.space. */
export async function addressTxCount(address: string, fetchImpl: typeof fetch = fetch): Promise<number> {
  const response = await fetchImpl(`${MEMPOOL_API}/address/${address}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`mempool.space answered HTTP ${response.status}`);
  const body = (await response.json()) as { chain_stats?: TxStats; mempool_stats?: TxStats };
  const confirmed = body.chain_stats?.tx_count;
  const unconfirmed = body.mempool_stats?.tx_count;
  if (!Number.isSafeInteger(confirmed) || !Number.isSafeInteger(unconfirmed)) {
    throw new Error('Unexpected answer from mempool.space');
  }
  return (confirmed as number) + (unconfirmed as number);
}

export interface FindUnusedOptions {
  derive: (index: number) => string;
  txCount: (address: string) => Promise<number>;
  maxScan?: number;
}

/**
 * Returns an address that never received anything, right after a used one
 * (or index 0). Because the page always hands out the first free address,
 * used addresses form a prefix, so the boundary is found by doubling then
 * bisecting: ~2·log2(n) lookups instead of n, which keeps mempool.space
 * rate limits out of reach. Any lookup failure aborts: no address is guessed.
 */
export async function findUnusedAddress({
  derive,
  txCount,
  maxScan = DEFAULT_MAX_SCAN,
}: FindUnusedOptions): Promise<{ index: number; address: string }> {
  const isUsed = async (index: number) => (await txCount(derive(index))) > 0;
  const result = (index: number) => ({ index, address: derive(index) });

  const exhausted = () => new Error(`No unused address in the first ${maxScan}`);
  if (!(await isUsed(0))) return result(0);
  // Invariant: `used` has history, `free` has none; every probe stays below maxScan
  let used = 0;
  let free = 1;
  for (;;) {
    // Past the last power of two, probe the last allowed index before giving up
    const probe = Math.min(free, maxScan - 1);
    if (probe <= used) throw exhausted();
    if (!(await isUsed(probe))) {
      free = probe;
      break;
    }
    used = probe;
    free = probe * 2;
  }
  while (free - used > 1) {
    const mid = Math.floor((used + free) / 2);
    if (await isUsed(mid)) used = mid;
    else free = mid;
  }
  return result(free);
}

export function bip21(address: string): string {
  return `bitcoin:${address}`;
}

/** Shape check for the (constant) Silent Payments address shown on the page. */
export function isSilentPaymentAddress(value: string): boolean {
  return SP_ADDRESS_PATTERN.test(value);
}
