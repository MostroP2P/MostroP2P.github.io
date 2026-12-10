/**
 * On-chain donations. Both values are public by design.
 *
 * DONATION_XPUB: account xpub/zpub (m/84'/0'/0') of a wallet used ONLY for
 * donations. Anyone can derive every address from it and see what it received.
 * Leave empty to show the email text instead of the on-chain option.
 *
 * SILENT_PAYMENT_ADDRESS: static sp1… address for donors who want privacy.
 * Leave empty to hide that option.
 */
export const DONATION_XPUB =
  'xpub6BiZ4S7j1eQGDDqr392dpuB9ZkGetbgvj8ARfJRhoDs619xrc78mhC4MRmrHbiryD2EzgbK2eDr1LcpKtw8k1ugkbJU6y8RzBYmdY8bPSgR';
export const SILENT_PAYMENT_ADDRESS =
  'sp1qqwp9x4307kzczqdx697ccmudch074eycj2eztl7n3tqk9jnpdsv0sq7863u60p0vrghd6e4xdlm6suwwdqun0wnxuvaxc6eg3lrmj2w3rvzuymvp';
