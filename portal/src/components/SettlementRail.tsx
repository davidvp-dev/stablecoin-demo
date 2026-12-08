import type { MintOrderStatus } from '../api'

/**
 * The path of a purchase, from the client's bank to their wallet. The same five
 * stations explain the product before connecting and track a live order after.
 */
export const STATIONS = [
  { label: 'Bank transfer', side: 'bank' },
  { label: 'Euros received', side: 'bank' },
  { label: 'Approved', side: 'bank' },
  { label: 'Minting', side: 'chain' },
  { label: 'In your wallet', side: 'chain' },
] as const

/** Where each order status sits on the rail, and whether it stopped there. */
const POSITION: Record<MintOrderStatus, { at: number; outcome: 'running' | 'done' | 'stopped' }> = {
  CREATED: { at: 0, outcome: 'running' },
  EXPIRED: { at: 0, outcome: 'stopped' },
  PAID: { at: 1, outcome: 'running' },
  REJECTED: { at: 1, outcome: 'stopped' },
  APPROVED: { at: 2, outcome: 'running' },
  SUBMITTED: { at: 3, outcome: 'running' },
  FAILED: { at: 3, outcome: 'stopped' },
  COMPLETED: { at: 4, outcome: 'done' },
}

export function SettlementRail({ status }: { status?: MintOrderStatus }) {
  const position = status ? POSITION[status] : null
  const at = position?.at ?? -1
  const outcome = position?.outcome ?? 'idle'
  // Filled up to the current station; a stopped order keeps the line up to where it stopped
  const progress = at <= 0 ? 0 : at / (STATIONS.length - 1)

  return (
    <div className={`rail rail-${outcome}`} style={{ '--progress': progress } as React.CSSProperties}>
      <div className="rail-sides" aria-hidden="true">
        <span>Your bank</span>
        <span>Ethereum</span>
      </div>
      <ol className="rail-track">
        {STATIONS.map((station, i) => {
          const state =
            i < at || (i === at && outcome === 'done')
              ? 'passed'
              : i === at
                ? outcome === 'stopped'
                  ? 'stopped'
                  : 'current'
                : 'ahead'
          return (
            <li key={station.label} className={`station station-${state} station-${station.side}`}>
              <span className="station-dot" />
              <span className="station-label">{station.label}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
