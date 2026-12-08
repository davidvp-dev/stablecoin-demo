import { useConnect, useConnectors } from 'wagmi'

import { TARGET_CHAIN } from '../config'
import { SettlementRail } from './SettlementRail'

/** The wallets the demo is tested with, shown even when not installed. */
const KNOWN_WALLETS = [
  { name: 'Rabby', rdns: 'io.rabby', url: 'https://rabby.io' },
  { name: 'MetaMask', rdns: 'io.metamask', url: 'https://metamask.io/download' },
]

export function ConnectScreen() {
  const connect = useConnect()
  // EIP-6963: each installed wallet announces itself with its name, icon and rdns
  const connectors = useConnectors()
  const detected = connectors.filter((c) => c.id !== 'injected' || connectors.length === 1)
  const missing = KNOWN_WALLETS.filter((w) => !connectors.some((c) => c.rdns === w.rdns || c.name === w.name))

  return (
    <section className="connect">
      <div className="connect-intro">
        <h1>Euros, settled on Ethereum.</h1>
        <p className="lead">
          Buy EURD with a SEPA transfer. Each token is backed by one euro held at the issuer's bank, and lands in
          your own wallet.
        </p>
        <SettlementRail />
      </div>

      <div className="connect-wallets">
        <h2>Connect a wallet</h2>
        <p className="muted">Works on {TARGET_CHAIN.name}. Connecting doesn't move any funds.</p>
        <ul className="wallet-list">
          {detected.map((connector) => (
            <li key={connector.uid}>
              <button
                type="button"
                className="wallet-option"
                disabled={connect.isPending}
                onClick={() => connect.mutate({ connector })}
              >
                {connector.icon ? (
                  <img src={connector.icon} alt="" width={28} height={28} />
                ) : (
                  <span className="wallet-fallback" aria-hidden="true" />
                )}
                <span className="wallet-name">{connector.name}</span>
                <span className="wallet-state">
                  {connect.isPending && connect.variables?.connector === connector ? 'Check your wallet' : 'Detected'}
                </span>
              </button>
            </li>
          ))}
          {missing.map((wallet) => (
            <li key={wallet.rdns}>
              <a className="wallet-option wallet-missing" href={wallet.url} target="_blank" rel="noreferrer">
                <span className="wallet-fallback" aria-hidden="true" />
                <span className="wallet-name">{wallet.name}</span>
                <span className="wallet-state">Install</span>
              </a>
            </li>
          ))}
        </ul>
        {connect.error && <p className="error">{connect.error.message.split('\n')[0]}</p>}
      </div>
    </section>
  )
}
