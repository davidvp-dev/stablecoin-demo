import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSignMessage } from 'wagmi'

import { getWallet, requestChallenge, verifyWallet } from '../api'

/** core-api's verification status of the connected wallet. */
export function useWalletStatus(address: string) {
  return useQuery({ queryKey: ['wallet', address.toLowerCase()], queryFn: () => getWallet(address) })
}

/**
 * Proves the user owns the wallet (SIWE / EIP-191, CU-01): core-api issues a
 * one-time message, the wallet signs it with personal_sign, and core-api
 * recovers the signer from the signature. No transaction, no gas.
 */
export function WalletVerification({ address }: { address: string }) {
  const queryClient = useQueryClient()
  const wallet = useWalletStatus(address)
  const signMessage = useSignMessage()

  const verify = useMutation({
    mutationFn: async () => {
      const challenge = await requestChallenge(address)
      // The exact text from core-api: a single changed character changes the signature
      const signature = await signMessage.mutateAsync({ message: challenge.message })
      return verifyWallet(address, challenge.nonce, signature)
    },
    onSuccess: (verified) => queryClient.setQueryData(['wallet', address.toLowerCase()], verified),
  })

  return (
    <section className="card">
      <h2>2. Verify the wallet</h2>
      {wallet.isPending && <p className="muted">Checking…</p>}
      {wallet.error && <p className="error">{wallet.error.message}</p>}
      {wallet.data?.status === 'VERIFIED' ? (
        <p>
          <span className="badge ok">VERIFIED</span>{' '}
          <span className="muted">
            {wallet.data.verifiedAt && `since ${new Date(wallet.data.verifiedAt).toLocaleString()}`}
          </span>
        </p>
      ) : (
        !wallet.isPending && (
          <>
            <p className="muted">Sign a message to prove this wallet is yours. It costs no gas.</p>
            <button type="button" disabled={verify.isPending} onClick={() => verify.mutate()}>
              {verify.isPending ? 'Waiting for the signature…' : 'Sign in with Ethereum'}
            </button>
            {verify.error && <p className="error">{verify.error.message}</p>}
          </>
        )
      )}
    </section>
  )
}
