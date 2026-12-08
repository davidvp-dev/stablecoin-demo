import { useQueries, useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { ApiError, FINAL_MINT_STATUSES, getMintOrder, getWallet, type MintOrderDetail } from './api'
import { NETWORK, ORDER_POLL_MS } from './config'

/** core-api's verification status of a wallet (null: never seen). */
export function useWalletStatus(address: string) {
  return useQuery({ queryKey: ['wallet', address.toLowerCase()], queryFn: () => getWallet(address) })
}

/**
 * The ids of the mint orders created from this browser, newest first, per network
 * and wallet. A stand-in until core-api's GET /orders exists (V1 Day 6): then the
 * list comes from the server and works across devices.
 */
export function useOrderIds(address: string) {
  const key = `eurd.orders.${NETWORK}.${address.toLowerCase()}`
  const [ids, setIds] = useState<string[]>(() => readIds(key))

  useEffect(() => setIds(readIds(key)), [key])

  const add = useCallback(
    (id: string) =>
      setIds((previous) => {
        const next = [id, ...previous.filter((x) => x !== id)].slice(0, 25)
        try {
          localStorage.setItem(key, JSON.stringify(next))
        } catch {
          // private window or storage blocked: the list lives until the page reloads
        }
        return next
      }),
    [key],
  )
  return { ids, add }
}

function readIds(key: string): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(stored) ? stored.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

export const isFinal = (order: MintOrderDetail | undefined) =>
  order !== undefined && FINAL_MINT_STATUSES.includes(order.status)

/**
 * The orders, each polled every 2 s until it reaches a final state. Orders core-api
 * no longer knows (404, e.g. after the databases were wiped) are left out.
 */
export function useMintOrders(ids: string[]) {
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['mint-order', id],
      queryFn: () => getMintOrder(id),
      refetchInterval: (query: { state: { data?: MintOrderDetail } }) =>
        isFinal(query.state.data) ? false : ORDER_POLL_MS,
      retry: (failures: number, error: Error) => !(error instanceof ApiError && error.status === 404) && failures < 3,
    })),
  })
  return results
    .map((result, i) => ({ id: ids[i], ...result }))
    .filter((r) => !(r.error instanceof ApiError && r.error.status === 404))
}
