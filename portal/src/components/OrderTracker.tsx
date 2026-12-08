import { useMutation, useQueryClient } from '@tanstack/react-query'

import { type MintOrderDetail, simulateIncomingTransfer } from '../api'
import { txUrl } from '../config'
import { isFinal } from '../hooks'
import { formatCents } from '../money'
import { CopyButton } from './CopyButton'
import { SettlementRail } from './SettlementRail'

const HEADLINE: Record<MintOrderDetail['status'], string> = {
  CREATED: 'Waiting for your transfer',
  PAID: 'Euros received',
  APPROVED: 'Approved, minting shortly',
  SUBMITTED: 'Minting on Ethereum',
  COMPLETED: 'EURD delivered',
  FAILED: 'Minting failed',
  REJECTED: 'Transfer rejected',
  EXPIRED: 'Order expired',
}

/** The selected order on the settlement rail, with what the user has to do next. */
export function OrderTracker({ order }: { order: MintOrderDetail }) {
  const queryClient = useQueryClient()
  const transfer = useMutation({
    mutationFn: () => simulateIncomingTransfer(order.sepaReference, order.amountCents),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mint-order', order.id] }),
  })
  const link = order.txHash ? txUrl(order.txHash) : null

  return (
    <section className="tracker" aria-live="polite">
      <div className="tracker-head">
        <div>
          <h2>
            {HEADLINE[order.status]}
            {!isFinal(order) && <span className="pulse live" aria-label="updating" />}
          </h2>
          <p className="muted small">
            Order of {formatCents(order.amountCents)}, created {new Date(order.createdAt).toLocaleString()}
          </p>
        </div>
      </div>

      <SettlementRail status={order.status} />

      {order.status === 'CREATED' && (
        <div className="next-step">
          <div className="payment">
            <h3>Send a SEPA transfer</h3>
            <dl>
              <dt>Amount</dt>
              <dd className="figure">{formatCents(order.amountCents)}</dd>
              <dt>IBAN</dt>
              <dd>
                <code>{order.issuerIban}</code> <CopyButton value={order.issuerIban} label="Copy IBAN" />
              </dd>
              <dt>Reference</dt>
              <dd>
                <code>{order.sepaReference}</code> <CopyButton value={order.sepaReference} label="Copy reference" />
              </dd>
              <dt>Pay before</dt>
              <dd>{new Date(order.expiresAt).toLocaleString()}</dd>
            </dl>
          </div>
          <div className="simulator">
            <p>
              <strong>Demo bank.</strong> There's no real bank behind this demo: this sends the transfer above as if
              your bank had.
            </p>
            <button type="button" disabled={transfer.isPending} onClick={() => transfer.mutate()}>
              {transfer.isPending ? 'Sending transfer…' : `Send ${formatCents(order.amountCents)} from demo bank`}
            </button>
            {transfer.error && <p className="error small">{transfer.error.message}</p>}
          </div>
        </div>
      )}

      {(order.failureReason || order.txHash) && (
        <dl className="outcome">
          {order.failureReason && (
            <>
              <dt>Reason</dt>
              <dd className="error">{order.failureReason}</dd>
            </>
          )}
          {order.txHash && (
            <>
              <dt>Transaction</dt>
              <dd>
                {link ? (
                  <a href={link} target="_blank" rel="noreferrer">
                    <code>{order.txHash}</code>
                  </a>
                ) : (
                  <code>{order.txHash}</code>
                )}
              </dd>
            </>
          )}
        </dl>
      )}

      <details className="history">
        <summary>Status history</summary>
        <ol>
          {order.history.map((t, i) => (
            <li key={i}>
              <time>{new Date(t.at).toLocaleTimeString()}</time>
              <span>
                {t.fromStatus ? `${t.fromStatus} to ` : ''}
                <strong>{t.toStatus}</strong>
              </span>
              <span className="muted">{t.cause}</span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}
