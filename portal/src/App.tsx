import { useConnection } from 'wagmi'

import { Balance } from './components/Balance'
import { MintPanel } from './components/MintPanel'
import { WalletPanel } from './components/WalletPanel'
import { useWalletStatus, WalletVerification } from './components/WalletVerification'
import { TARGET_CHAIN } from './config'

function App() {
  const connection = useConnection()
  const ready = connection.status === 'connected' && connection.chainId === TARGET_CHAIN.id

  return (
    <main>
      <header>
        <h1>EURD</h1>
        <span className="muted">Euro stablecoin demo · {TARGET_CHAIN.name}</span>
      </header>

      <WalletPanel />
      {ready && connection.address && <Steps address={connection.address} />}
    </main>
  )
}

/** Verification, then mint once the wallet is VERIFIED. */
function Steps({ address }: { address: `0x${string}` }) {
  const wallet = useWalletStatus(address)
  return (
    <>
      <Balance address={address} />
      <WalletVerification address={address} />
      {wallet.data?.status === 'VERIFIED' && <MintPanel address={address} />}
    </>
  )
}

export default App
