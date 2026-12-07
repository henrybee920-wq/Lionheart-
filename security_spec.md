# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Identity & Role Integrity**: Users cannot self-assign `isAdmin`, `role`, or `isVerified` privileges. Admin checks verify `request.auth.token.email_verified == true` and either the bootstrapped admin email or `/admins/{uid}` existence.
2. **PII Isolation**: Seller phone numbers (`phoneE164`) and Mobile Money payout numbers (`momoAccountNumber`) reside exclusively in `/sellers/{sellerId}` (owner + admin read only). Public storefront discovery uses `/seller_storefronts/{sellerId}` with zero PII. Order documents containing `buyerPhoneE164` and `buyerName` are readable only by `sellerOwnerUid`, `buyerUid`, or `isAdmin()`.
3. **Monetary Integrity**: Every order enforces `totalBuyerPaysMinor == itemAmountMinor + deliveryFeeMinor + platformFeeMinor`, `itemAmountMinor > 0`, `deliveryFeeMinor >= 0`, `platformFeeMinor >= 0`, `sellerPayoutMinor >= 0`, and `currency == 'XAF'`.
4. **Finite State Machine & Terminal Locking**: Orders progress strictly along valid transitions (`CREATED -> PAYMENT_PENDING -> ESCROW_HELD -> IN_TRANSIT -> COMPLETED_RELEASED`, or `DISPUTED -> REFUNDED | COMPLETED_RELEASED`). Once an order reaches `COMPLETED_RELEASED`, `REFUNDED`, or `EXPIRED`, all subsequent non-admin writes are rejected.
5. **Immutable Append-Only Ledger & Audit Logs**: `ledger_entries` and `orders/{orderId}/status_history` and `webhook_events` forbid `delete` permanently. `ledger_entries` forbids mutating `amountMinor`, `entryType`, `orderId`, `sellerId`, or `currency`.
6. **Atomic Batch Consistency**: Order state mutations must be accompanied atomically (`existsAfter`) by an `orders/{orderId}/status_history/{historyId}` audit document.
7. **Temporal Integrity & Path Hardening**: All `createdAt` and `updatedAt` timestamps must equal `request.time`. All document IDs are strictly validated against `^[a-zA-Z0-9_\-]+$` and bounded to `<= 128` characters.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection on User Profile**: `{ "uid": "attacker", "email": "a@b.com", "displayName": "A", "isAdmin": true, "createdAt": "<now>", "updatedAt": "<now>" }` -> Rejected by `keys().hasOnly(...)` on `/users/{userId}`.
2. **Unverified Email Spoof**: Signed-in token with `email: "henrybee920@gmail.com"` and `email_verified: false` attempting admin write -> Rejected by `request.auth.token.email_verified == true`.
3. **PII Leak (Non-Owner Read on Seller)**: User B calling `get(/sellers/sellerA)` -> Rejected because `existing().ownerUid != request.auth.uid`.
4. **Blanket List Scraping on Orders**: User B running `getDocs(collection(db, 'orders'))` without scoping to `sellerOwnerUid` or `buyerUid` -> Rejected by `allow list` resource evaluation.
5. **Monetary Arithmetic Tampering**: Creating an order with `itemAmountMinor: 25000, deliveryFeeMinor: 1500, platformFeeMinor: 500, totalBuyerPaysMinor: 100` -> Rejected by `totalBuyerPaysMinor == itemAmountMinor + deliveryFeeMinor + platformFeeMinor`.
6. **Self-Verified Seller Fraud**: Creating a seller with `isVerified: true` as non-admin -> Rejected because non-admin creates must have `isVerified == false`.
7. **State Shortcutting (Skip Payment)**: Updating an order directly from `CREATED` to `COMPLETED_RELEASED` -> Rejected by action-based transition rules.
8. **Terminal State Replay**: Updating an order whose `status` is already `COMPLETED_RELEASED` back to `IN_TRANSIT` -> Rejected by terminal state locking.
9. **PIN Hash Tampering During Release**: Rider/Seller updating `IN_TRANSIT -> COMPLETED_RELEASED` while overwriting `deliveryPinHash` -> Rejected because `deliveryPinHash == existing().deliveryPinHash`.
10. **Ledger Amount Mutation**: Updating an existing `ledger_entries/{id}` to inflate `amountMinor` from `25000` to `9999999` -> Rejected because only `status`, `providerReference`, `settledAt` may change on `PENDING` entries.
11. **Ledger Deletion Attempt**: Deleting a `ledger_entries/{id}` or `status_history/{id}` record -> Rejected by `allow delete: if false`.
12. **Path Variable Poisoning**: Writing to `/orders/AAAA...(1500 chars)` or `/orders/bad$id` -> Rejected by `isValidId(orderId)`.
