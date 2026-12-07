import { useState } from 'react';
import { User } from 'firebase/auth';
import { Check, Copy, KeyRound, Truck } from 'lucide-react';
import { dispatchOrder, verifyPinAndReleaseEscrow } from '../lib/escrowService';
import { EscrowOrder, formatMoney, formatProviderLabel } from '../lib/escrowTypes';

interface RiderVerifyViewProps {
  user: User;
  orders: EscrowOrder[];
  generatedPins: Record<string, string>;
  onNotify: (msg: string) => void;
}

export function RiderVerifyView({
  user,
  orders,
  generatedPins,
  onNotify,
}: RiderVerifyViewProps) {
  const transitOrders = orders.filter((o) => o.status === 'IN_TRANSIT');
  const heldOrders = orders.filter((o) => o.status === 'ESCROW_HELD');
  const pendingOrders = orders.filter((o) => o.status === 'PAYMENT_PENDING');

  const [pinByOrderId, setPinByOrderId] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorByOrderId, setErrorByOrderId] = useState<Record<string, string>>({});

  const handleVerify = async (order: EscrowOrder) => {
    const pin = pinByOrderId[order.id] || '';
    setBusyId(order.id);
    setErrorByOrderId((prev) => ({ ...prev, [order.id]: '' }));
    try {
      await verifyPinAndReleaseEscrow(user, order, pin, 'RIDER');
      setPinByOrderId((prev) => ({ ...prev, [order.id]: '' }));
      onNotify(
        `PIN verified for ${order.orderCode}. Seller payout (${formatMoney(order.sellerPayoutMinor, order.currency)}) queued.`
      );
    } catch (err) {
      setErrorByOrderId((prev) => ({
        ...prev,
        [order.id]: err instanceof Error ? err.message : 'PIN verification failed.',
      }));
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickDispatch = async (order: EscrowOrder) => {
    setBusyId(order.id);
    try {
      await dispatchOrder(user, order);
      onNotify(`Order ${order.orderCode} dispatched and ready for Rider PIN verification.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to dispatch order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyPin = async (orderId: string, pin: string) => {
    await navigator.clipboard.writeText(pin);
    setCopiedId(orderId);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const activeSessionCodes = orders
    .filter((o) => Boolean(generatedPins[o.id]))
    .map((o) => ({ order: o, pin: generatedPins[o.id] }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">
          Rider Delivery PIN Verification
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Find your generated Rider Verification Codes below, dispatch paid orders, and verify the 4-digit code to release escrow funds.
        </p>
      </div>

      {/* Prominent Session Rider Verification Codes Directory */}
      {activeSessionCodes.length > 0 && (
        <div className="bg-slate-900 text-white rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <KeyRound className="w-4 h-4 text-emerald-400" />
              <span>Generated Rider Verification Codes (Current Session)</span>
            </div>
            <span className="text-xs text-slate-400">
              {activeSessionCodes.length} active {activeSessionCodes.length === 1 ? 'code' : 'codes'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeSessionCodes.map(({ order, pin }) => (
              <div
                key={order.id}
                className="bg-slate-800/80 border border-slate-700 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs text-slate-300 truncate">
                    {order.orderCode} · {order.status}
                  </p>
                  <p className="font-mono text-lg font-bold tracking-[0.2em] text-emerald-300 tabular-nums mt-0.5">
                    {pin}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyPin(order.id, pin)}
                    aria-label={`Copy code for ${order.orderCode}`}
                    className="p-2 text-slate-300 hover:text-white bg-slate-700/70 rounded-md cursor-pointer"
                  >
                    {copiedId === order.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  {order.status === 'IN_TRANSIT' && (
                    <button
                      type="button"
                      onClick={() =>
                        setPinByOrderId((prev) => ({ ...prev, [order.id]: pin }))
                      }
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-emerald-400 rounded-md hover:bg-emerald-300 cursor-pointer whitespace-nowrap"
                    >
                      Use Code
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ready to Verify: IN_TRANSIT Orders */}
      {transitOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Truck className="w-7 h-7 text-slate-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            No deliveries currently in transit
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {heldOrders.length > 0
              ? 'Dispatch one of the Escrow Held orders below to verify its Rider Verification Code.'
              : pendingOrders.length > 0
              ? 'Confirm a Payment Pending order on the Orders tab, then dispatch it for delivery.'
              : 'Complete a Buyer Checkout payment first to generate a Rider Verification Code and dispatch an order.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {transitOrders.map((order) => {
            const knownPin = generatedPins[order.id];
            return (
              <div
                key={order.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-medium text-slate-900">
                        {order.orderCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {order.buyerMomoProvider ? formatProviderLabel(order.buyerMomoProvider) : 'Escrow'}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900 mt-1">
                      {order.itemTitle}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Buyer: {order.buyerName || 'Verified Buyer'} · {order.buyerPhoneE164 || ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-slate-500">Seller Payout</p>
                    <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {formatMoney(order.sellerPayoutMinor, order.currency)}
                    </p>
                  </div>
                </div>

                {knownPin && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs">
                    <span className="text-emerald-900">
                      Buyer code: <strong className="font-mono tracking-wider">{knownPin}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPinByOrderId((prev) => ({ ...prev, [order.id]: knownPin }))
                      }
                      className="font-medium text-emerald-800 hover:underline cursor-pointer"
                    >
                      Auto-fill
                    </button>
                  </div>
                )}

                {errorByOrderId[order.id] && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {errorByOrderId[order.id]}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleVerify(order);
                  }}
                  className="flex items-center gap-2.5 pt-2 border-t border-slate-100"
                >
                  <div className="relative flex-1">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinByOrderId[order.id] || ''}
                      onChange={(e) =>
                        setPinByOrderId((prev) => ({
                          ...prev,
                          [order.id]: e.target.value,
                        }))
                      }
                      placeholder="4-digit buyer PIN"
                      required
                      className="w-full pl-9 pr-3 py-2 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyId === order.id}
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {busyId === order.id ? 'Verifying...' : 'Release Escrow'}
                  </button>
                </form>
              </div>
            );
          })}
        </div>
      )}

      {/* Held Orders Ready to Dispatch right from Rider screen */}
      {heldOrders.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Escrow Held — Ready to Dispatch ({heldOrders.length})
          </h3>
          <div className="divide-y divide-slate-200">
            {heldOrders.map((order) => (
              <div
                key={order.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-slate-900">
                    {order.orderCode}
                  </span>
                  <span className="text-slate-400 mx-2">·</span>
                  <span className="text-slate-800">{order.itemTitle}</span>
                  {generatedPins[order.id] && (
                    <>
                      <span className="text-slate-400 mx-2">·</span>
                      <span className="text-emerald-700 font-mono">
                        Code: {generatedPins[order.id]}
                      </span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busyId === order.id}
                  onClick={() => void handleQuickDispatch(order)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>{busyId === order.id ? 'Dispatching...' : 'Dispatch to Rider'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
