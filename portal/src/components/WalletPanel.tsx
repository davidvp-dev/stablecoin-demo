import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from 'wagmi'

import { TARGET_CHAIN } from '../config'

/** Connect the browser wallet and make sure it is on the network of this build. */
export function WalletPanel() {
  const connection = useConnection()
  const connect = useConnect()
  const connectors = useConnectors()
  const disconnect = useDisconnect()
  const switchChain = useSwitchChain()

  if (connection.status !== 'connected') {
    return (
      <section className="card">
        <h2>1. Connect your wallet</h2>
        {connectors.length === 0 && <p className="muted">No browser wallet found. Install MetaMask or similar.</p>}
        <div className="row">
          {connectors.map((connector) => (
            <button key={connector.uid} type="button" onClick={() => connect.mutate({ connector })}>
              {connector.name}
            </button>
          ))}
        </div>
        {connect.error && <p className="error">{connect.error.message}</p>}
      </section>
    )
  }

  const wrongChain = connection.chainId !== TARGET_CHAIN.id
  return (
    <section className="card">
      <h2>1. Wallet</h2>
      <p>
        <code>{connection.address}</code>{' '}
        <button type="button" className="link" onClick={() => disconnect.mutate()}>
          Disconnect
        </button>
      </p>
      {wrongChain ? (
        <>
          <p className="error">
            The wallet is on chain {connection.chainId}; this portal works on {TARGET_CHAIN.name} ({TARGET_CHAIN.id}).
          </p>
          <button type="button" onClick={() => switchChain.mutate({ chainId: TARGET_CHAIN.id })}>
            Switch to {TARGET_CHAIN.name}
          </button>
          {switchChain.error && <p className="error">{switchChain.error.message}</p>}
        </>
      ) : (
        <p className="muted">Network: {TARGET_CHAIN.name}</p>
      )}
    </section>
  )
}
