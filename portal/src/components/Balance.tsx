import { erc20Abi } from 'viem'
import { useReadContract } from 'wagmi'

import { EURD_ADDRESS, TARGET_CHAIN } from '../config'
import { formatEurd } from '../money'

/**
 * EURD balance read straight from the contract (balanceOf), not from core-api:
 * the chain is the source of truth for holdings. It is refreshed when a mint
 * completes (see MintOrderView).
 */
export function Balance({ address }: { address: `0x${string}` }) {
  const balance = useReadContract({
    abi: erc20Abi,
    address: EURD_ADDRESS,
    functionName: 'balanceOf',
    args: [address],
    // Read on the build's network even if the wallet is on another one
    chainId: TARGET_CHAIN.id,
  })

  return (
    <section className="card balance">
      <span className="muted">EURD balance</span>
      <strong>
        {balance.data !== undefined ? formatEurd(balance.data) : balance.isPending ? '…' : '—'}
      </strong>
      {balance.error && <span className="error">{balance.error.message.split('\n')[0]}</span>}
      <span className="muted small">
        <code>{EURD_ADDRESS}</code>
      </span>
    </section>
  )
}
