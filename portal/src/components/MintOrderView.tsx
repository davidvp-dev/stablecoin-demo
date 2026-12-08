import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { FINAL_MINT_STATUSES, getMintOrder, simulateIncomingTransfer } from '../api'
import { ORDER_POLL_MS, txUrl } from '../config'
import { formatCents } from '../money'

const STATUS_HELP: Record<string, string> = {
  CREATED: 'Waiting for your bank transfer.',
  PAID: 'Transfer received.',
  APPROVED: 'Approved: the tokens are about to be minted.',
  SUBMITTED: 'Mint transaction sent, waiting for confirmations.',
  COMPLETED: 'Done: the EURD are in your wallet.',
  FAILED: 'The mint failed. The issuer will refund the transfer.',
  REJECTED: 'The transfer did not match the order and will be refunded.',
  EXPIRED: 'No transfer arrived in time.',
}

/** One mint order, polled every 2 s until it reaches a final state (CU-04). */
export function MintOrderView({ orderId }: { orderId: string }) {
  const queryClient = useQueryClient()
  const order = useQuery({
    queryKey: ['mint-order', orderId],
    queryFn: () => getMintOrder(orderId),
    refetchInterval: (query) =>
      query.state.data && FINAL_MINT_STATUSES.includes(query.state.data.status) ? false : ORDER_POLL_MS,
  })

  const transfer = useMutation({
    mutationFn: () => simulateIncomingTransfer(order.data!.sepaReference, order.data!.amountCents),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mint-order', orderId] }),
  })

  // The balance comes from the contract: read it again once the mint is done
  const status = order.data?.status
  useEffect(() => {
    if (status === 'COMPLETED') {
      queryClient.invalidateQueries({ queryKey: ['readContract'] })
    }
  }, [status, queryClient])

  if (order.isPending) {
    return <p className="muted">Loading order…</p>
  }
  if (order.error) {
    return <p className="error">{order.error.message}</p>
  }

  const o = order.data
  const link = o.txHash ? txUrl(o.txHash) : null
  return (
    <div className="order">
      <p>
        <span className={`badge ${o.status.toLowerCase()}`}>{o.status}</span> {STATUS_HELP[o.status]}
        {!FINAL_MINT_STATUSES.includes(o.status) && <span className="spinner" aria-label="updating" />}
      </p>

      <dl>
        <dt>Amount</dt>
        <dd>{formatCents(o.amountCents)}</dd>
        <dt>Pay to IBAN</dt>
        <dd>
          <code>{o.issuerIban}</code>
        </dd>
        <dt>SEPA reference</dt>
        <dd>
          <code>{o.sepaReference}</code>
        </dd>
        <dt>Pay before</dt>
        <dd>{new Date(o.expiresAt).toLocaleString()}</dd>
        {o.txHash && (
          <>
            <dt>Transaction</dt>
            <dd>
              {link ? (
                <a href={link} target="_blank" rel="noreferrer">
                  <code>{o.txHash}</code>
                </a>
              ) : (
                <code>{o.txHash}</code>
              )}
            </dd>
          </>
        )}
        {o.failureReason && (
          <>
            <dt>Reason</dt>
            <dd className="error">{o.failureReason}</dd>
          </>
        )}
      </dl>

      {o.status === 'CREATED' && (
        <div className="simulator">
          <p className="muted small">
            Demo only: there is no real bank. This button plays the role of your bank sending the SEPA transfer with
            the reference above.
          </p>
          <button type="button" disabled={transfer.isPending} onClick={() => transfer.mutate()}>
            {transfer.isPending ? 'Sending…' : `Simulate bank transfer of ${formatCents(o.amountCents)}`}
          </button>
          {transfer.error && <p className="error">{transfer.error.message}</p>}
        </div>
      )}

      <details>
        <summary>History</summary>
        <ol className="history">
          {o.history.map((t, i) => (
            <li key={i}>
              {t.fromStatus ?? '—'} → <strong>{t.toStatus}</strong> <span className="muted">({t.cause})</span>{' '}
              <span className="muted small">{new Date(t.at).toLocaleTimeString()}</span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  )
}
