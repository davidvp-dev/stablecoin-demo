import { useConnection, useDisconnect } from 'wagmi'

import { TARGET_CHAIN } from '../config'
import { CopyButton } from './CopyButton'

export const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`

export function TopBar() {
  const connection = useConnection()
  const disconnect = useDisconnect()
  const connected = connection.status === 'connected' && connection.address
  const wrongChain = connected && connection.chainId !== TARGET_CHAIN.id

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          €
        </span>
        <span className="brand-name">EURD</span>
      </div>

      <div className="topbar-right">
        <span className={`network ${wrongChain ? 'network-wrong' : ''}`}>
          <span className="network-dot" aria-hidden="true" />
          {TARGET_CHAIN.name}
        </span>
        {connected && (
          <div className="wallet-chip">
            {connection.connector?.icon && <img src={connection.connector.icon} alt="" width={18} height={18} />}
            <code title={connection.address}>{shortAddress(connection.address!)}</code>
            <CopyButton value={connection.address!} label="Copy address" />
            <button type="button" className="quiet" onClick={() => disconnect.mutate()}>
              Disconnect
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
