import { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { BookOpen } from 'lucide-react';
import { processWebhookEvent } from '../lib/escrowService';
import {
  AfricanCurrency,
  EscrowOrder,
  formatMoney,
  LedgerEntry,
  LedgerEntryType,
} from '../lib/escrowTypes';

interface FinancialLedgerViewProps {
  user: User;
  entries: LedgerEntry[];
  orders: EscrowOrder[];
  onNotify: (msg: string) => void;
}

export function FinancialLedgerView({
  user,
  entries,
  orders,
  onNotify,
}: FinancialLedgerViewProps) {
  const [typeFilter, setTypeFilter] = useState<'ALL' | LedgerEntryType>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | AfricanCurrency>('ALL');
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeCurrencies = useMemo(() => {
    const set = new Set<AfricanCurrency>();
    for (const e of entries) set.add(e.currency);
    return Array.from(set);
  }, [entries]);

  const kpiCurrency: AfricanCurrency =
    currencyFilter !== 'ALL'
      ? currencyFilter
      : activeCurrencies[0] || 'XAF';

  const filtered = entries.filter((e) => {
    if (typeFilter !== 'ALL' && e.entryType !== typeFilter) return false;
    if (currencyFilter !== 'ALL' && e.currency !== currencyFilter) return false;
    return true;
  });

  const sumBy = (type: LedgerEntryType, status?: 'PENDING' | 'SETTLED') =>
    entries
      .filter(
        (e) =>
          e.currency === kpiCurrency &&
          e.entryType === type &&
          (!status || e.status === status)
      )
      .reduce((acc, e) => acc + e.amountMinor, 0);

  const handleSettle = async (entry: LedgerEntry) => {
    const order = orders.find((o) => o.id === entry.orderId);
    if (!order) {
      setError('Matching order record not found.');
      return;
    }
    setSettlingId(entry.id);
    setError(null);
    try {
      const eventType =
        entry.entryType === 'BUYER_REFUND' ? 'REFUND_SETTLED' : 'DISBURSEMENT_SETTLED';
      await processWebhookEvent(user, order, eventType);
      onNotify(`Ledger entry ${entry.id} settled via provider disbursement webhook.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Settlement failed.');
    } finally {
      setSettlingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Append-Only Multi-Currency Ledger
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Immutable double-check ledger tracking escrow holds, platform fees, payouts, and refunds across African currencies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCurrencies.length > 1 && (
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value as 'ALL' | AfricanCurrency)}
              className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none"
            >
              <option value="ALL">All Currencies</option>
              {activeCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'ESCROW_HOLD', 'SELLER_PAYOUT', 'PLATFORM_FEE', 'BUYER_REFUND'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTypeFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    typeFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'ALL' ? 'All Entries' : tab.replace('_', ' ')}
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* KPI Strip scoped strictly to single currency for accurate accounting */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Escrow Collected ({kpiCurrency})</p>
          <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
            {formatMoney(sumBy('ESCROW_HOLD', 'SETTLED'), kpiCurrency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Settled Payouts ({kpiCurrency})</p>
          <p className="font-mono text-lg font-semibold text-emerald-700 tabular-nums mt-1">
            {formatMoney(sumBy('SELLER_PAYOUT', 'SETTLED'), kpiCurrency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Pending Payout Queue ({kpiCurrency})</p>
          <p className="font-mono text-lg font-semibold text-amber-700 tabular-nums mt-1">
            {formatMoney(sumBy('SELLER_PAYOUT', 'PENDING'), kpiCurrency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Platform Fees ({kpiCurrency})</p>
          <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-1">
            {formatMoney(sumBy('PLATFORM_FEE'), kpiCurrency)}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <BookOpen className="w-7 h-7 text-slate-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            No ledger entries recorded
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            Ledger postings appear automatically once a payment collection, release, or refund runs.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Entry Type</th>
                  <th className="py-3 px-4">Provider Reference</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-900">
                      {entry.orderCode}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">
                      {entry.entryType}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                      {entry.providerReference}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 max-w-xs truncate">
                      {entry.notes}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      <span
                        className={
                          entry.status === 'SETTLED'
                            ? 'text-emerald-700'
                            : entry.status === 'PENDING'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }
                      >
                        {entry.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(entry.amountMinor, entry.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {entry.status === 'PENDING' ? (
                        <button
                          type="button"
                          disabled={settlingId === entry.id}
                          onClick={() => handleSettle(entry)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {settlingId === entry.id ? 'Settling...' : 'Settle'}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Final</span>
                      )}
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
