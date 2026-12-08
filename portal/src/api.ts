/**
 * Client for core-api. The types follow core-api/src/main/resources/api-definition.yml:
 * change that file first, then these types (contract-first).
 */
import { API_URL } from './config'

export type WalletStatus = 'PENDING' | 'VERIFIED'

export interface Wallet {
  walletAddress: string
  status: WalletStatus
  verifiedAt?: string | null
}

export interface WalletChallenge {
  message: string
  nonce: string
  issuedAt: string
  expiresAt: string
}

export type MintOrderStatus =
  | 'CREATED'
  | 'PAID'
  | 'REJECTED'
  | 'EXPIRED'
  | 'APPROVED'
  | 'SUBMITTED'
  | 'COMPLETED'
  | 'FAILED'

/** How each status reads to the client (the code stays in the tooltip). */
export const MINT_STATUS_LABEL: Record<MintOrderStatus, string> = {
  CREATED: 'Awaiting transfer',
  PAID: 'Euros received',
  APPROVED: 'Approved',
  SUBMITTED: 'Minting',
  COMPLETED: 'Delivered',
  FAILED: 'Failed',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired',
}

/** States an order never leaves: polling stops there. */
export const FINAL_MINT_STATUSES: readonly MintOrderStatus[] = ['COMPLETED', 'FAILED', 'REJECTED', 'EXPIRED']

export interface StatusTransition {
  fromStatus?: string | null
  toStatus: string
  cause: string
  at: string
}

export interface MintOrder {
  id: string
  walletAddress: string
  amountCents: number
  status: MintOrderStatus
  sepaReference: string
  issuerIban: string
  txHash?: string | null
  failureReason?: string | null
  createdAt: string
  expiresAt: string
}

export interface MintOrderDetail extends MintOrder {
  history: StatusTransition[]
}

export interface BankTransfer {
  id: string
  direction: string
  reference: string
  amountCents: number
  outcome: string
  orderId?: string | null
  createdAt: string
}

/** Problem Details (RFC 9457) with core-api's business code. */
export interface Problem {
  title: string
  status: number
  detail?: string
  code: string
  errors?: { field: string; message: string }[]
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Problem | null,
  ) {
    super(problem ? [problem.title, problem.detail].filter(Boolean).join(': ') : `core-api answered ${status}`)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    })
  } catch {
    throw new Error(`core-api is not reachable at ${API_URL}`)
  }
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as Problem | null
    throw new ApiError(response.status, problem)
  }
  return (await response.json()) as T
}

const post = <T>(path: string, body: unknown, headers?: Record<string, string>) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body), headers })

/** The wallet's verification status, or null if core-api has never seen it. */
export async function getWallet(address: string): Promise<Wallet | null> {
  try {
    return await request<Wallet>(`/wallets/${address}`)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      return null
    }
    throw e
  }
}

export const requestChallenge = (walletAddress: string) =>
  post<WalletChallenge>('/wallets/challenge', { walletAddress })

export const verifyWallet = (walletAddress: string, nonce: string, signature: string) =>
  post<Wallet>('/wallets/verify', { walletAddress, nonce, signature })

/** Same idempotencyKey → same order (a retried click doesn't create a second one). */
export const createMintOrder = (walletAddress: string, amountCents: number, idempotencyKey: string) =>
  post<MintOrder>('/mint-orders', { walletAddress, amountCents }, { 'Idempotency-Key': idempotencyKey })

export const getMintOrder = (id: string) => request<MintOrderDetail>(`/mint-orders/${id}`)

/** The simulated bank receives the client's SEPA transfer (demo only). */
export const simulateIncomingTransfer = (reference: string, amountCents: number) =>
  post<BankTransfer>('/bank-sim/incoming-transfers', { reference, amountCents })
