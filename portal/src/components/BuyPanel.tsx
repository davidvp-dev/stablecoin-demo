import { useMutation } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { createMintOrder } from '../api'
import { useWalletStatus } from '../hooks'
import { formatCents, parseEurosToCents } from '../money'

const MIN_CENTS = 100 // 1 €
const MAX_CENTS = 1_000_000 // 10.000 € (api-definition.yml, CreateMintOrderRequest)

/** CU-02: ask for EURD; the order gives the IBAN and reference to pay. */
export function BuyPanel({ address, onCreated }: { address: string; onCreated: (id: string) => void }) {
  const wallet = useWalletStatus(address)
  const verified = wallet.data?.status === 'VERIFIED'
  const [amount, setAmount] = useState('')
  // One key per order the user means to create: a double click or a retry after a
  // network error sends the same key, and core-api returns the same order
  const idempotencyKey = useRef(crypto.randomUUID())

  const cents = parseEurosToCents(amount)
  const problem =
    amount.trim() === ''
      ? null
      : cents === null
        ? 'Enter an amount like 250 or 12,50.'
        : cents < MIN_CENTS || cents > MAX_CENTS
          ? `Choose between ${formatCents(MIN_CENTS)} and ${formatCents(MAX_CENTS)}.`
          : null

  const create = useMutation({
    mutationFn: () => createMintOrder(address, cents!, idempotencyKey.current),
    onSuccess: (order) => {
      onCreated(order.id)
      setAmount('')
      idempotencyKey.current = crypto.randomUUID() // the next order is a new one
    },
  })

  return (
    <section className="buy">
      <h2 className="section-title">Buy EURD</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate()
        }}
      >
        <label className="amount-field">
          <span className="field-label">You pay</span>
          <span className="amount-input">
            <input
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={amount}
              disabled={!verified}
              aria-invalid={problem !== null}
              onChange={(e) => {
                setAmount(e.target.value)
                idempotencyKey.current = crypto.randomUUID() // another amount is another order
              }}
            />
            <span className="amount-currency">€</span>
          </span>
        </label>
        <p className="receive">
          You receive <strong>{cents !== null && !problem ? formatCents(cents).replace('€', '').trim() : '0,00'} EURD</strong>
        </p>
        {problem && <p className="error small">{problem}</p>}
        <button
          type="submit"
          className="primary wide"
          disabled={!verified || cents === null || problem !== null || create.isPending}
        >
          {create.isPending ? 'Creating order…' : 'Create order'}
        </button>
        <p className="muted small">
          {verified
            ? 'From 1 € to 10.000 €. You pay by SEPA transfer with the reference shown on the order.'
            : 'Verify your wallet first.'}
        </p>
        {create.error && <p className="error small">{create.error.message}</p>}
      </form>
    </section>
  )
}
