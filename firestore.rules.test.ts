/**
 * Payload-First Security Verification Suite ("Dirty Dozen" Attack Vectors)
 * Evaluates structural and state-machine invariants enforced by firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on User Profile',
    collection: 'users/attacker_uid',
    operation: 'create',
    payload: {
      uid: 'attacker_uid',
      email: 'attacker@example.com',
      displayName: 'Attacker',
      isAdmin: true,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidUserProfile -> keys().hasOnly([...])',
  },
  {
    id: 2,
    name: 'Unverified Email Admin Spoof',
    collection: 'orders/ord_123',
    operation: 'update',
    payload: {
      authToken: { email: 'henrybee920@gmail.com', email_verified: false },
      status: 'COMPLETED_RELEASED',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isVerifiedUser() requires request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Seller PII Leak via Direct Get',
    collection: 'sellers/sel_victim',
    operation: 'get',
    payload: { requesterUid: 'other_user_uid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'sellers allow get restricts to ownerUid == request.auth.uid || isAdmin()',
  },
  {
    id: 4,
    name: 'Blanket Unscoped Orders List Query',
    collection: 'orders',
    operation: 'list',
    payload: { queryWithoutOwnerOrBuyerFilter: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'orders allow list checks resource.data.sellerOwnerUid or buyerUid',
  },
  {
    id: 5,
    name: 'Order Total Arithmetic Tampering',
    collection: 'orders/ord_tampered',
    operation: 'create',
    payload: {
      itemAmountMinor: 25000,
      deliveryFeeMinor: 1500,
      platformFeeMinor: 500,
      totalBuyerPaysMinor: 100,
      currency: 'XAF',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidOrder -> totalBuyerPaysMinor == itemAmountMinor + deliveryFeeMinor + platformFeeMinor',
  },
  {
    id: 6,
    name: 'Self-Verified Seller Fraud',
    collection: 'sellers/sel_fraud',
    operation: 'create',
    payload: {
      id: 'sel_fraud',
      ownerUid: 'user_1',
      isVerified: true,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'sellers allow create enforces incoming().isVerified == false || isAdmin()',
  },
  {
    id: 7,
    name: 'State Machine Shortcutting (CREATED -> COMPLETED_RELEASED)',
    collection: 'orders/ord_123',
    operation: 'update',
    payload: { fromStatus: 'CREATED', status: 'COMPLETED_RELEASED' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'orders allow update action branches disallow skipping ESCROW_HELD and IN_TRANSIT',
  },
  {
    id: 8,
    name: 'Terminal State Replay (COMPLETED_RELEASED -> IN_TRANSIT)',
    collection: 'orders/ord_completed',
    operation: 'update',
    payload: { fromStatus: 'COMPLETED_RELEASED', status: 'IN_TRANSIT' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: '!isTerminalOrderStatus(existing().status)',
  },
  {
    id: 9,
    name: 'Delivery PIN Hash Replacement During Release',
    collection: 'orders/ord_transit',
    operation: 'update',
    payload: {
      fromStatus: 'IN_TRANSIT',
      status: 'COMPLETED_RELEASED',
      deliveryPinHash: '00000000000000000000000000000000',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'Action 5 requires incoming().deliveryPinHash == existing().deliveryPinHash',
  },
  {
    id: 10,
    name: 'Ledger Entry Amount Inflation',
    collection: 'ledger_entries/led_1',
    operation: 'update',
    payload: { amountMinor: 9999999, status: 'SETTLED' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'ledger_entries allow update enforces incoming().amountMinor == existing().amountMinor',
  },
  {
    id: 11,
    name: 'Ledger Audit Log Deletion',
    collection: 'ledger_entries/led_1',
    operation: 'delete',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'ledger_entries allow delete: if false',
  },
  {
    id: 12,
    name: 'Path Variable Poisoning (Oversized / Invalid ID)',
    collection: 'orders/' + 'A'.repeat(200),
    operation: 'create',
    payload: { id: 'A'.repeat(200) },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidId(orderId) bounds length <= 128 and regex ^[a-zA-Z0-9_\\-]+$',
  },
];
