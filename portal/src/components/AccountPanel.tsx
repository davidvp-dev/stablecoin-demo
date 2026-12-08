import { useMutation, useQueryClient } from '@tanstack/react-query'
import { erc20Abi } from 'viem'
import { useReadContract, useSignMessage } from 'wagmi'

import { requestChallenge, verifyWallet } from '../api'
import { EURD_ADDRESS, TARGET_CHAIN } from '../config'
import { useWalletStatus } from '../hooks'
import { formatEurdAmount } from '../money'

/** Balance read from the contract, and whether core-api knows this wallet is the user's. */
export function AccountPanel({ address }: { address: `0x${string}` }) {
  const balance = useReadContract({
    abi: erc20Abi,
    address: EURD_ADDRESS,
    functionName: 'balanceOf',
    args: [address],
    // Read on the build's network even if the wallet is elsewhere
    chainId: TARGET_CHAIN.id,
  })

  return (
    <section className="account">
      <h2 className="section-title">Balance</h2>
      <p className="balance">
        <span className="balance-figure">
          {balance.data !== undefined ? formatEurdAmount(balance.data) : balance.isPending ? '—' : '—'}
        </span>
        <span className="balance-unit">EURD</span>
      </p>
      {balance.error ? (
        <p className="error small">
          Can't read the balance: {balance.error.message.split('\n')[0]} Check that the contract is deployed on{' '}
          {TARGET_CHAIN.name}.
        </p>
      ) : (
        <p className="muted small">1 EURD = 1 €, redeemable at the issuer. Read from the contract on {TARGET_CHAIN.name}.</p>
      )}

      <Verification address={address} />
    </section>
  )
}

/**
 * SIWE (EIP-191): core-api issues a one-time message, the wallet signs it with
 * personal_sign, and core-api recovers the signer. No transaction, no gas.
 */
function Verification({ address }: { address: string }) {
  const queryClient = useQueryClient()
  const wallet = useWalletStatus(address)
  const signMessage = useSignMessage()
  const verify = useMutation({
    mutationFn: async () => {
      const challenge = await requestChallenge(address)
      // Sign core-api's exact text: one changed character changes the signature
      const signature = await signMessage.mutateAsync({ message: challenge.message })
      return verifyWallet(address, challenge.nonce, signature)
    },
    onSuccess: (verified) => queryClient.setQueryData(['wallet', address.toLowerCase()], verified),
  })

  if (wallet.isPending) {
    return <div className="verification muted">Checking wallet…</div>
  }
  // A status already known stays shown even if a later refresh fails
  if (wallet.data === undefined && wallet.error) {
    return <div className="verification error">{wallet.error.message}</div>
  }
  if (wallet.data?.status === 'VERIFIED') {
    return (
      <div className="verification verification-ok">
        <span className="tick" aria-hidden="true" />
        <span>
          Wallet verified
          {wallet.data.verifiedAt && (
            <span className="muted"> on {new Date(wallet.data.verifiedAt).toLocaleDateString()}</span>
          )}
        </span>
      </div>
    )
  }
  return (
    <div className="verification verification-todo">
      <p>
        <strong>Verify this wallet to start buying.</strong> You'll sign a message to prove it's yours. It doesn't
        cost gas.
      </p>
      <button type="button" className="primary" disabled={verify.isPending} onClick={() => verify.mutate()}>
        {verify.isPending ? 'Sign the message in your wallet' : 'Verify wallet'}
      </button>
      {verify.error && <p className="error small">{verify.error.message.split('\n')[0]}</p>}
    </div>
  )
}
