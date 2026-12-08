/// <reference types="vite/client" />

/** Set by vite.config.ts from the mode: "anvil" (default) or "sepolia". */
declare const __NETWORK__: 'anvil' | 'sepolia'
/** EURD_CONTRACT_ADDRESS_<NETWORK> from the root .env. */
declare const __EURD_ADDRESS__: `0x${string}`

interface ImportMetaEnv {
  /** core-api base URL; defaults to http://localhost:8080/api */
  readonly VITE_API_URL?: string
}
