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
export const DONATION_XPUB = '';
export const SILENT_PAYMENT_ADDRESS = '';
