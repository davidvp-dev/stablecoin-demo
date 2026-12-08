import { useConnection, useSwitchChain } from 'wagmi'

import { TARGET_CHAIN } from '../config'

export function WrongNetwork() {
  const connection = useConnection()
  const switchChain = useSwitchChain()
  return (
    <section className="notice">
      <h1>Switch to {TARGET_CHAIN.name}</h1>
      <p>
        Your wallet is on chain {connection.chainId}. This portal reads balances and receives EURD on{' '}
        {TARGET_CHAIN.name} (chain {TARGET_CHAIN.id}).
      </p>
      <button
        type="button"
        className="primary"
        disabled={switchChain.isPending}
        onClick={() => switchChain.mutate({ chainId: TARGET_CHAIN.id })}
      >
        {switchChain.isPending ? 'Confirm in your wallet' : `Switch to ${TARGET_CHAIN.name}`}
      </button>
      {switchChain.error && <p className="error">{switchChain.error.message.split('\n')[0]}</p>}
    </section>
  )
}
