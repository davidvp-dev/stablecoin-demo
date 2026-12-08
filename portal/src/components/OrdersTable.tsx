import { MINT_STATUS_LABEL, type MintOrderDetail } from '../api'
import { txUrl } from '../config'
import { formatCents } from '../money'
import { shortAddress } from './TopBar'

interface Row {
  id: string
  data?: MintOrderDetail
  isPending: boolean
}

export function OrdersTable({
  rows,
  selectedId,
  onSelect,
}: {
  rows: Row[]
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  return (
    <section className="orders">
      <h2 className="section-title">Your orders</h2>
      {rows.length === 0 ? (
        <p className="empty">No orders yet. Your first purchase will show up here with its status.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col" className="num">
                  Amount
                </th>
                <th scope="col">Status</th>
                <th scope="col">Transaction</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ id, data }) => {
                const link = data?.txHash ? txUrl(data.txHash) : null
                return (
                  <tr
                    key={id}
                    className={id === selectedId ? 'selected' : undefined}
                    onClick={() => onSelect(id)}
                    tabIndex={0}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(id)}
                    aria-selected={id === selectedId}
                  >
                    <td>{data ? new Date(data.createdAt).toLocaleString() : '…'}</td>
                    <td className="num">{data ? formatCents(data.amountCents) : ''}</td>
                    <td>
                      {data && (
                        <span className={`status status-${data.status.toLowerCase()}`} title={data.status}>
                          {MINT_STATUS_LABEL[data.status]}
                        </span>
                      )}
                    </td>
                    <td>
                      {data?.txHash ? (
                        link ? (
                          <a href={link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                            <code>{shortAddress(data.txHash)}</code>
                          </a>
                        ) : (
                          <code>{shortAddress(data.txHash)}</code>
                        )
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Orders created from this browser.</p>
    </section>
  )
}
