import { anvil, sepolia } from 'wagmi/chains'

/** The network this build talks to (see vite.config.ts). */
export const NETWORK = __NETWORK__
export const TARGET_CHAIN = NETWORK === 'sepolia' ? sepolia : anvil
export const EURD_ADDRESS = __EURD_ADDRESS__
/** EURD has 6 decimals: 1 cent = 10,000 units (docs/events.md). */
export const EURD_DECIMALS = 6

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080/api'

/** Etherscan link for a transaction, or null on Anvil (no explorer). */
export function txUrl(txHash: string): string | null {
  return NETWORK === 'sepolia' ? `https://sepolia.etherscan.io/tx/${txHash}` : null
}

/** How often an order in progress is polled (RF-UI: every 2 s). */
export const ORDER_POLL_MS = 2000
