import { describe, expect, test, vi } from 'vitest';
import {
  addressTxCount,
  bip21,
  createAddressDeriver,
  findUnusedAddress,
  isSilentPaymentAddress,
} from '../src/utils/onchainDonation';

// BIP84 test vectors (mnemonic "abandon abandon ... about", account m/84'/0'/0')
const ZPUB = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const XPUB = 'xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V';
const FIRST = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu';
const SECOND = 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g';

describe('createAddressDeriver', () => {
  test('derives the BIP84 receive addresses from a zpub', () => {
    const derive = createAddressDeriver(ZPUB);

    expect(derive(0)).toBe(FIRST);
    expect(derive(1)).toBe(SECOND);
  });

  test('derives the same native segwit addresses from the equivalent xpub', () => {
    expect(createAddressDeriver(XPUB)(0)).toBe(FIRST);
  });

  test.each([
    ['garbage', 'not-a-key'],
    ['a private key', 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi'],
    ['a testnet key', 'vpub5SLqN2bLY4WeYjmdWx9pmrBBHLGLnDk9LBhFgP3GCaR1G7h3BxBx9WCD3KdfA6kUqMthXHnT3dsTTyEKfzqYDHGKZbdfcrAsk3TbMu1wnjD'],
  ])('rejects %s', (_, key) => {
    expect(() => createAddressDeriver(key)).toThrow();
  });
});

describe('addressTxCount', () => {
  test('adds confirmed and mempool transactions from the mempool.space API', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ chain_stats: { tx_count: 1 }, mempool_stats: { tx_count: 2 } })),
    );

    await expect(addressTxCount(FIRST, fetchImpl)).resolves.toBe(3);
    expect(fetchImpl).toHaveBeenCalledWith(`https://mempool.space/api/address/${FIRST}`, expect.anything());
  });

  test('throws on an HTTP error or a malformed answer', async () => {
    const failing = vi.fn<typeof fetch>().mockResolvedValue(new Response('busy', { status: 429 }));
    const malformed = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ chain_stats: {} })));

    await expect(addressTxCount(FIRST, failing)).rejects.toThrow();
    await expect(addressTxCount(FIRST, malformed)).rejects.toThrow();
  });
});

describe('findUnusedAddress', () => {
  const usedBelow = (n: number) => async (address: string) => (Number(address.slice(1)) < n ? 1 : 0);

  test('returns index 0 when nothing was ever received', async () => {
    await expect(findUnusedAddress({ derive: i => `a${i}`, txCount: usedBelow(0) })).resolves.toEqual({
      index: 0,
      address: 'a0',
    });
  });

  test.each([1, 2, 3, 28, 100, 1000])('finds the first free address after %d used ones', async used => {
    const result = await findUnusedAddress({ derive: i => `a${i}`, txCount: usedBelow(used) });

    expect(result).toEqual({ index: used, address: `a${used}` });
  });

  test('needs only a logarithmic number of lookups (mempool.space rate limits)', async () => {
    const txCount = vi.fn(usedBelow(1000));

    await findUnusedAddress({ derive: i => `a${i}`, txCount });

    expect(txCount.mock.calls.length).toBeLessThanOrEqual(25);
  });

  test('never returns an address with history, even with gaps in the used range', async () => {
    const used = new Set([0, 1, 2, 3, 5, 6, 7, 8, 9, 10]);
    const txCount = async (address: string) => (used.has(Number(address.slice(1))) ? 1 : 0);

    const { index } = await findUnusedAddress({ derive: i => `a${i}`, txCount });

    expect(used.has(index)).toBe(false);
    expect(index === 0 || used.has(index - 1)).toBe(true);
  });

  test('checks the last allowed index before giving up (first free beyond the last power of two)', async () => {
    await expect(findUnusedAddress({ derive: i => `a${i}`, txCount: usedBelow(9), maxScan: 10 })).resolves.toEqual({
      index: 9,
      address: 'a9',
    });
  });

  test('never looks up an index at or beyond the limit', async () => {
    const txCount = vi.fn(usedBelow(1_000_000));

    await expect(findUnusedAddress({ derive: i => `a${i}`, txCount, maxScan: 10 })).rejects.toThrow();
    const indexes = txCount.mock.calls.map(([address]) => Number(address.slice(1)));
    expect(Math.max(...indexes)).toBeLessThan(10);
  });

  test.each([1, 2, 3])('handles a tiny limit of %d', async maxScan => {
    await expect(
      findUnusedAddress({ derive: i => `a${i}`, txCount: usedBelow(maxScan - 1), maxScan }),
    ).resolves.toMatchObject({ index: maxScan - 1 });
    await expect(findUnusedAddress({ derive: i => `a${i}`, txCount: usedBelow(maxScan), maxScan })).rejects.toThrow();
  });

  test('gives up when every address up to the limit was used', async () => {
    await expect(findUnusedAddress({ derive: i => `a${i}`, txCount: async () => 1, maxScan: 10 })).rejects.toThrow();
  });

  test('propagates API failures instead of guessing an address', async () => {
    await expect(
      findUnusedAddress({ derive: i => `a${i}`, txCount: async () => Promise.reject(new Error('down')) }),
    ).rejects.toThrow('down');
  });
});

describe('bip21', () => {
  test('builds a bitcoin: URI for the address', () => {
    expect(bip21(FIRST)).toBe(`bitcoin:${FIRST}`);
  });
});

describe('isSilentPaymentAddress', () => {
  test('accepts a mainnet sp1 address shape', () => {
    expect(isSilentPaymentAddress(`sp1q${'q'.repeat(112)}`)).toBe(true);
  });

  test.each(['', 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'tsp1qqqq', 'sp1q<script>'])('rejects %s', value => {
    expect(isSilentPaymentAddress(value)).toBe(false);
  });
});
