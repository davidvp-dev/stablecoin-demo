import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useConnection } from 'wagmi'

import { AccountPanel } from './components/AccountPanel'
import { BuyPanel } from './components/BuyPanel'
import { ConnectScreen } from './components/ConnectScreen'
import { OrdersTable } from './components/OrdersTable'
import { OrderTracker } from './components/OrderTracker'
import { TopBar } from './components/TopBar'
import { WrongNetwork } from './components/WrongNetwork'
import { TARGET_CHAIN } from './config'
import { useMintOrders, useOrderIds } from './hooks'

function App() {
  const connection = useConnection()
  const connected = connection.status === 'connected' && connection.address

  return (
    <>
      <TopBar />
      <main className="page">
        {!connected ? (
          <ConnectScreen />
        ) : connection.chainId !== TARGET_CHAIN.id ? (
          <WrongNetwork />
        ) : (
          <Dashboard key={connection.address} address={connection.address!} />
        )}
      </main>
    </>
  )
}

function Dashboard({ address }: { address: `0x${string}` }) {
  const queryClient = useQueryClient()
  const { ids, add } = useOrderIds(address)
  const orders = useMintOrders(ids)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = orders.find((o) => o.id === (selectedId ?? orders[0]?.id))?.data

  // The balance comes from the contract: read it again whenever an order completes
  const completed = orders.filter((o) => o.data?.status === 'COMPLETED').length
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ['readContract'] })
  }, [completed, queryClient])

  return (
    <div className="dashboard">
      <AccountPanel address={address} />
      <BuyPanel
        address={address}
        onCreated={(id) => {
          add(id)
          setSelectedId(id)
        }}
      />
      {selected && <OrderTracker order={selected} />}
      <OrdersTable rows={orders} selectedId={selected?.id ?? null} onSelect={setSelectedId} />
    </div>
  )
}

export default App
