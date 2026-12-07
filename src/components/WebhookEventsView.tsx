import { useState } from 'react';
import { User } from 'firebase/auth';
import { Repeat, Webhook } from 'lucide-react';
import { processWebhookEvent } from '../lib/escrowService';
import {
  EscrowOrder,
  formatMoney,
  formatProviderLabel,
  WebhookEvent,
  WebhookEventType,
} from '../lib/escrowTypes';

interface WebhookEventsViewProps {
  user: User;
  events: WebhookEvent[];
  orders: EscrowOrder[];
  onNotify: (msg: string) => void;
}

export function WebhookEventsView({
  user,
  events,
  orders,
  onNotify,
}: WebhookEventsViewProps) {
  const [selectedOrderId, setSelectedOrderId] = useState(orders[0]?.id || '');
  const [eventType, setEventType] = useState<WebhookEventType>('COLLECTION_SUCCEEDED');
  const [customEventId, setCustomEventId] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(
    null
  );

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const order = orders.find((o) => o.id === selectedOrderId);
    if (!order) {
      setBanner({ kind: 'err', text: 'Select an order first.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const res = await processWebhookEvent(
        user,
        order,
        eventType,
        customEventId.trim() || undefined
      );
      setBanner({
        kind: res.duplicate ? 'warn' : 'ok',
        text: res.message,
      });
      onNotify(res.message);
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Webhook dispatch failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReplay = async (evt: WebhookEvent) => {
    const order = orders.find((o) => o.id === evt.orderId);
    if (!order) {
      setBanner({ kind: 'err', text: 'Order record unavailable for replay test.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const res = await processWebhookEvent(
        user,
        order,
        evt.eventType,
        evt.providerEventId
      );
      setBanner({
        kind: res.duplicate ? 'warn' : 'ok',
        text: res.message,
      });
      onNotify(res.message);
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Replay failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">
          Webhook Gateway & Idempotency Audit
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Every callback across Mobile Money, Bank Transfer, USSD, and Card rails is keyed by (provider, providerEventId).
        </p>
      </div>

      {/* Dispatch Simulator */}
      <form
        onSubmit={handleDispatch}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <h3 className="font-display text-sm font-semibold text-slate-900">
          Simulate Provider Webhook Callback
        </h3>

        {banner && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              banner.kind === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : banner.kind === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {banner.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Target Order
            </label>
            <select
              value={selectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {orders.length === 0 ? (
                <option value="">No orders available</option>
              ) : (
                orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderCode} · {o.status} ({formatMoney(o.totalBuyerPaysMinor, o.currency)})
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Event Type
            </label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as WebhookEventType)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="COLLECTION_SUCCEEDED">COLLECTION_SUCCEEDED</option>
              <option value="COLLECTION_FAILED">COLLECTION_FAILED</option>
              <option value="DISBURSEMENT_SETTLED">DISBURSEMENT_SETTLED</option>
              <option value="REFUND_SETTLED">REFUND_SETTLED</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Provider Event ID (optional)
            </label>
            <input
              type="text"
              value={customEventId}
              onChange={(e) => setCustomEventId(e.target.value)}
              placeholder="Auto-generated if blank"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy || orders.length === 0}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {busy ? 'Processing...' : 'Deliver Webhook'}
          </button>
        </div>
      </form>

      {/* Event Table */}
      {events.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Webhook className="w-7 h-7 text-slate-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            No webhook events logged yet
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            Webhook callbacks appear here once collection or disbursement notifications arrive.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4">Event ID</th>
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Event Type</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Idempotency Test</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {events.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      {formatProviderLabel(evt.provider)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-900">
                      {evt.providerEventId}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">
                      {evt.orderCode}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">
                      {evt.eventType}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(evt.payload.amountMinor, evt.payload.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReplay(evt)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <Repeat className="w-3 h-3" />
                        Replay Event
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
