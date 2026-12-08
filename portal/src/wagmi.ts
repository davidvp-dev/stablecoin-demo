import { createConfig, http } from 'wagmi'
import { anvil, sepolia } from 'wagmi/chains'

// Anvil (31337) for local development, Sepolia for the demo (RF-UI-02). The build
// targets one of them (config.ts); both are listed so the wallet can switch.
// Contract reads use viem's default public RPC for each chain, never RPC_URL_SEPOLIA:
// that URL may carry an API key, and everything here ends up in the browser.
export const config = createConfig({
  chains: [anvil, sepolia],
  transports: {
    [anvil.id]: http(),
    [sepolia.id]: http(),
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof config
  }
}
