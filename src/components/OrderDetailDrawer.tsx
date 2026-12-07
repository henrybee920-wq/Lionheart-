import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { Check, Copy, ExternalLink, Truck, X } from 'lucide-react';
import {
  dispatchOrder,
  expireUnpaidOrder,
  fetchOrderStatusHistory,
  openOrderDispute,
  processWebhookEvent,
  resolveDisputeRefund,
  retryFailedPayment,
  verifyPinAndReleaseEscrow,
} from '../lib/escrowService';
import {
  EscrowOrder,
  formatMoney,
  formatOrderStatusLabel,
  formatProviderLabel,
  getCountryName,
  getStatusTextColor,
  OrderStatusHistoryEntry,
} from '../lib/escrowTypes';

interface OrderDetailDrawerProps {
  user: User;
  order: EscrowOrder;
  riderPin?: string;
  onClose: () => void;
  onOpenCheckout: (orderCode: string) => void;
  onOpenRiderVerify: () => void;
  onNotify: (message: string) => void;
}

export function OrderDetailDrawer({
  user,
  order,
  riderPin,
  onClose,
  onOpenCheckout,
  onOpenRiderVerify,
  onNotify,
}: OrderDetailDrawerProps) {
  const [history, setHistory] = useState<OrderStatusHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState(riderPin || '');
  const [disputeReason, setDisputeReason] = useState('');
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const entries = await fetchOrderStatusHistory(order.id);
      setHistory(entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load order audit log.');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [order.id, order.status]);

  useEffect(() => {
    if (riderPin && !pinInput) {
      setPinInput(riderPin);
    }
  }, [riderPin]);

  const handleCopyCode = async () => {
    const shareUrl = `${window.location.origin}/?code=${order.orderCode}`;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyPin = async () => {
    if (!riderPin) return;
    await navigator.clipboard.writeText(riderPin);
    setCopiedPin(true);
    setTimeout(() => setCopiedPin(false), 1800);
  };

  const runAction = async (fn: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onNotify(successMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const acceptedOffersLabel =
    order.acceptedPaymentMethods && order.acceptedPaymentMethods.length > 0
      ? order.acceptedPaymentMethods.map((m) => formatProviderLabel(m)).join(' · ')
      : 'MTN MoMo · Orange Money';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/35 flex justify-end">
      <div className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-medium text-slate-900">
                {order.orderCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>{getCountryName(order.countryCode)}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-medium ${getStatusTextColor(order.status)}`}>
                {formatOrderStatusLabel(order.status)}
              </span>
            </div>
            <h2 className="font-display text-base font-semibold text-slate-900 truncate mt-0.5">
              {order.itemTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Rider Verification Code Spotlight */}
          {order.deliveryPinHash && (
            <div className="p-4 rounded-xl bg-slate-900 text-white space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-300">
                  Rider Verification Code (Delivery PIN)
                </span>
                {riderPin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyPin()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-800 border border-slate-700 rounded-md hover:bg-slate-700 cursor-pointer"
                    >
                      {copiedPin ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      {copiedPin ? 'Copied' : 'Copy'}
                    </button>
                    {order.status === 'IN_TRANSIT' && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenRiderVerify();
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-slate-900 bg-emerald-400 rounded-md hover:bg-emerald-300 cursor-pointer"
                      >
                        Rider Terminal
                      </button>
                    )}
                  </div>
                )}
              </div>
              {riderPin ? (
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-mono text-2xl font-bold tracking-[0.25em] text-emerald-300 tabular-nums">
                    {riderPin}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    SHA-256 salted hash verified
                  </span>
                </div>
              ) : (
                <p className="text-xs text-slate-300">
                  Hashed with SHA-256 on checkout. Ask the buyer for the 4-digit code shown during payment.
                </p>
              )}
            </div>
          )}

          {/* Share Link Strip */}
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Social & Web Payment Link</p>
              <p className="font-mono text-xs text-slate-800 truncate mt-0.5">
                ?code={order.orderCode}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Link'}
              </button>
              {order.status === 'CREATED' && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCheckout(order.orderCode);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Checkout
                </button>
              )}
            </div>
          </div>

          {/* Financial Breakdown */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-3">
              Monetary Breakdown ({order.currency})
            </h3>
            <div className="space-y-2 text-sm border-b border-slate-200 pb-4">
              <div className="flex justify-between text-slate-600">
                <span>Item Principal</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatMoney(order.itemAmountMinor, order.currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery Fee</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatMoney(order.deliveryFeeMinor, order.currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Platform Escrow Fee</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatMoney(order.platformFeeMinor, order.currency)}
                </span>
              </div>
              <div className="flex justify-between font-semibold text-slate-900 pt-2 border-t border-slate-100">
                <span>Total Buyer Pays</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(order.totalBuyerPaysMinor, order.currency)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Net Seller Payout</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(order.sellerPayoutMinor, order.currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Counterparty & Payment Offers */}
          <div className="space-y-3 pb-4 border-b border-slate-200 text-xs">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-slate-500">Seller</p>
                <p className="font-medium text-slate-900 mt-1">{order.sellerBusinessName}</p>
              </div>
              <div>
                <p className="text-slate-500">Buyer</p>
                <p className="font-medium text-slate-900 mt-1">
                  {order.buyerName || 'Awaiting buyer checkout'}
                </p>
                {order.buyerPhoneE164 && (
                  <p className="font-mono text-slate-500 mt-0.5">
                    {order.buyerPhoneE164} ·{' '}
                    {order.buyerMomoProvider ? formatProviderLabel(order.buyerMomoProvider) : ''}
                  </p>
                )}
              </div>
            </div>
            <div>
              <p className="text-slate-500">Enabled Payment Offers</p>
              <p className="text-slate-800 mt-1 leading-relaxed">{acceptedOffersLabel}</p>
            </div>
          </div>

          {order.disputeReason && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <p className="font-semibold mb-1">Active Dispute Reason</p>
              <p>{order.disputeReason}</p>
            </div>
          )}

          {/* Lifecycle Controls */}
          <div className="space-y-3 pb-4 border-b border-slate-200">
            <h3 className="text-xs font-semibold text-slate-900">
              Escrow State Actions
            </h3>

            {order.status === 'CREATED' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCheckout(order.orderCode);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Launch Buyer Checkout
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(() => expireUnpaidOrder(user, order), `Order ${order.orderCode} expired.`)
                  }
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Expire Link
                </button>
              </div>
            )}

            {order.status === 'PAYMENT_PENDING' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(async () => {
                      await processWebhookEvent(user, order, 'COLLECTION_SUCCEEDED');
                    }, `Collection confirmed — funds locked in escrow for ${order.orderCode}.`)
                  }
                  className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Confirm Collection (Webhook)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(async () => {
                      await processWebhookEvent(user, order, 'COLLECTION_FAILED');
                    }, `Collection marked failed for ${order.orderCode}.`)
                  }
                  className="px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 rounded-lg hover:bg-red-50 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Simulate Collection Failure
                </button>
              </div>
            )}

            {order.status === 'PAYMENT_FAILED' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () => retryFailedPayment(user, order, order.buyerMomoProvider || 'MTN_MOMO'),
                    `Payment prompt re-sent for ${order.orderCode}.`
                  )
                }
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                Retry Payment Collection
              </button>
            )}

            {order.status === 'ESCROW_HELD' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => dispatchOrder(user, order),
                      `Order ${order.orderCode} dispatched (In Transit).`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  Dispatch to Courier
                </button>
                <button
                  type="button"
                  onClick={() => setShowDisputeForm((v) => !v)}
                  className="px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                >
                  Open Dispute
                </button>
              </div>
            )}

            {order.status === 'IN_TRANSIT' && (
              <div className="space-y-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAction(
                      () => verifyPinAndReleaseEscrow(user, order, pinInput, 'RIDER'),
                      `Delivery PIN verified — ${formatMoney(order.sellerPayoutMinor, order.currency)} released to seller payout queue.`
                    );
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="Enter 4-digit delivery PIN"
                    className="flex-1 px-3 py-2 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    required
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Verify PIN & Release
                  </button>
                </form>

                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    Auto-release:{' '}
                    {order.autoReleaseAt
                      ? order.autoReleaseAt.toDate().toLocaleString()
                      : '72h window'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowDisputeForm((v) => !v)}
                    className="text-red-700 hover:underline font-medium cursor-pointer"
                  >
                    Raise Dispute
                  </button>
                </div>
              </div>
            )}

            {showDisputeForm && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(async () => {
                    await openOrderDispute(user, order, disputeReason, 'BUYER');
                    setShowDisputeForm(false);
                    setDisputeReason('');
                  }, `Dispute opened for ${order.orderCode}. Funds frozen.`);
                }}
                className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
              >
                <textarea
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="Describe item mismatch, damage, or non-delivery..."
                  rows={2}
                  minLength={4}
                  maxLength={500}
                  required
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDisputeForm(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                  >
                    Freeze Escrow & File Dispute
                  </button>
                </div>
              </form>
            )}

            {order.status === 'DISPUTED' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () =>
                      resolveDisputeRefund(
                        user,
                        order,
                        'Seller approved full refund to buyer'
                      ),
                    `Full refund queued for ${order.orderCode}.`
                  )
                }
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                Issue Full Buyer Refund
              </button>
            )}

            {order.status === 'COMPLETED_RELEASED' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(async () => {
                    await processWebhookEvent(user, order, 'DISBURSEMENT_SETTLED');
                  }, `Disbursement settled for ${order.orderCode}.`)
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                Settle Pending Payout (Webhook)
              </button>
            )}

            {order.status === 'REFUNDED' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(async () => {
                    await processWebhookEvent(user, order, 'REFUND_SETTLED');
                  }, `Buyer refund settled for ${order.orderCode}.`)
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                Settle Pending Refund (Webhook)
              </button>
            )}
          </div>

          {/* Append-only Order Status History */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-3">
              Order State Audit Log
            </h3>
            {loadingHistory ? (
              <div className="space-y-2">
                <div className="h-10 bg-slate-100 rounded animate-pulse" />
                <div className="h-10 bg-slate-100 rounded animate-pulse" />
              </div>
            ) : history.length === 0 ? (
              <p className="text-xs text-slate-500">No state transitions recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {history.map((entry) => (
                  <div key={entry.id} className="px-3.5 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-slate-900">
                        {entry.fromStatus ? `${entry.fromStatus} → ` : ''}
                        {entry.toStatus}
                      </span>
                      <span className="text-slate-500">
                        {entry.actorType}
                        {entry.createdAt
                          ? ` · ${entry.createdAt.toDate().toLocaleTimeString()}`
                          : ''}
                      </span>
                    </div>
                    <p className="text-slate-600 mt-1">{entry.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
