import { useMutation } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import { createMintOrder } from '../api'
import { formatCents, parseEurosToCents } from '../money'
import { MintOrderView } from './MintOrderView'

const MIN_CENTS = 100 // 1 €
const MAX_CENTS = 1_000_000 // 10.000 € (api-definition.yml, CreateMintOrderRequest)

/** CU-02: the user asks for EURD and gets the IBAN and SEPA reference to pay. */
export function MintPanel({ address }: { address: string }) {
  const [amount, setAmount] = useState('')
  const [orderId, setOrderId] = useState<string | null>(null)
  // One key per order the user means to create: a double click or a retry after a
  // network error sends the same key, and core-api returns the same order.
  const idempotencyKey = useRef(crypto.randomUUID())

  const cents = parseEurosToCents(amount)
  const amountProblem =
    amount.trim() === ''
      ? null
      : cents === null
        ? 'Use a number with up to two decimals, e.g. 250 or 12,50'
        : cents < MIN_CENTS || cents > MAX_CENTS
          ? `Between ${formatCents(MIN_CENTS)} and ${formatCents(MAX_CENTS)}`
          : null

  const create = useMutation({
    mutationFn: () => createMintOrder(address, cents!, idempotencyKey.current),
    onSuccess: (order) => {
      setOrderId(order.id)
      idempotencyKey.current = crypto.randomUUID() // the next order is a new one
    },
  })

  return (
    <section className="card">
      <h2>3. Buy EURD</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate()
        }}
      >
        <label>
          Amount in euros{' '}
          <input
            inputMode="decimal"
            placeholder="250,00"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value)
              idempotencyKey.current = crypto.randomUUID() // another amount is another order
            }}
          />
        </label>
        <button type="submit" disabled={cents === null || amountProblem !== null || create.isPending}>
          {create.isPending ? 'Creating…' : 'Create order'}
        </button>
      </form>
      {amountProblem && <p className="error">{amountProblem}</p>}
      {cents !== null && !amountProblem && <p className="muted">You will receive {formatCents(cents)} in EURD, 1:1.</p>}
      {create.error && <p className="error">{create.error.message}</p>}

      {orderId && <MintOrderView orderId={orderId} />}
    </section>
  )
}
