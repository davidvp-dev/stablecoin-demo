# portal

The client web app of the EURD demo: React + Vite + wagmi/viem. It talks to core-api over REST and reads the EURD contract directly; it never talks to chain-service.

## Run

```bash
npm install
npm run dev            # against Anvil   (backends started without profile)
npm run dev:sepolia    # against Sepolia (backends started with the "sepolia" profile)
npm test               # unit tests (vitest)
```

Open http://localhost:5173. The port is fixed (`strictPort`): core-api's CORS origin and the SIWE domain are `localhost:5173`.

- **Network:** the Vite mode picks it (`vite.config.ts`). The contract address is read from the root `.env` (`EURD_CONTRACT_ADDRESS_ANVIL` / `_SEPOLIA`), the same variable the backends use. Only that address reaches the browser bundle, never the keys in `.env`.
- **core-api URL:** `http://localhost:8080/api`, or `VITE_API_URL` in `portal/.env.local`.
- **Wallet:** any browser wallet (MetaMask...). For Anvil, add the network `http://localhost:8545`, chain id 31337, and import an Anvil test account.

## What it does (V1 Day 4, mint)

1. Connect the wallet and switch it to the build's network.
2. Verify it (SIWE, EIP-191): core-api's challenge → `personal_sign` → `POST /wallets/verify`. No gas.
3. Create a mint order (amount in euros → integer cents, `Idempotency-Key` per order) and show the IBAN and SEPA reference.
4. "Simulate bank transfer": calls core-api's bank simulator with that reference and amount (demo only).
5. Poll the order every 2 s until a final state (`COMPLETED`, `FAILED`, `REJECTED`, `EXPIRED`), with the history and the transaction link.
6. Show the EURD balance read from the contract (`balanceOf`), refreshed when the mint completes.

## Code

| File | What |
|---|---|
| `src/config.ts` | Network, contract address, core-api URL |
| `src/api.ts` | core-api client and types, following `core-api/src/main/resources/api-definition.yml` |
| `src/money.ts` | Euros text → cents, and display of cents and token units (no floats for amounts) |
| `src/hooks.ts` | Wallet status, the order list (kept in `localStorage` per network and wallet until `GET /orders` exists, Day 6) and its polling |
| `src/components/` | `TopBar` (network, wallet chip), `ConnectScreen` (Rabby, MetaMask and any EIP-6963 wallet), `WrongNetwork`, `AccountPanel` (balance, verification), `BuyPanel`, `OrderTracker` and `SettlementRail` (the order from bank to Ethereum), `OrdersTable` |
