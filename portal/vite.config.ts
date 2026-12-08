import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// `npm run dev` targets Anvil, `npm run dev:sepolia` (vite --mode sepolia) targets Sepolia.
export default defineConfig(({ mode }) => {
  const network = mode === 'sepolia' ? 'sepolia' : 'anvil'

  // The contract address comes from the root .env, the same variable the backends
  // use. loadEnv reads the whole file here, in Node, but only the two values in
  // `define` reach the browser bundle: the private keys never do.
  const env = loadEnv(mode, '..', '')
  const variable = `EURD_CONTRACT_ADDRESS_${network.toUpperCase()}`
  const address = env[variable]
  if (!/^0x[0-9a-fA-F]{40}$/.test(address ?? '')) {
    throw new Error(`${variable} in the root .env is not an address`)
  }

  return {
    plugins: [react()],
    define: {
      __NETWORK__: JSON.stringify(network),
      __EURD_ADDRESS__: JSON.stringify(address),
    },
    // core-api's CORS origin and SIWE domain are localhost:5173: never move to another port
    server: { port: 5173, strictPort: true },
  }
})
