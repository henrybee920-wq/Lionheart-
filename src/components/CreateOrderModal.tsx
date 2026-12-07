import { useState } from 'react';
import { User } from 'firebase/auth';
import { Check, X } from 'lucide-react';
import { createEscrowOrder } from '../lib/escrowService';
import {
  AFRICAN_CURRENCIES,
  AfricanCurrency,
  DEFAULT_PAYMENT_OFFERS,
  formatMoney,
  formatProviderLabel,
  getCurrencyConfig,
  majorToMinor,
  PAYMENT_OFFERS,
  PaymentMethod,
  SellerProfile,
} from '../lib/escrowTypes';

interface CreateOrderModalProps {
  user: User;
  sellers: SellerProfile[];
  onClose: () => void;
  onCreated: (orderCode: string) => void;
}

export function CreateOrderModal({
  user,
  sellers,
  onClose,
  onCreated,
}: CreateOrderModalProps) {
  const initialSeller = sellers[0];
  const [sellerId, setSellerId] = useState(initialSeller?.id || '');
  const [currency, setCurrency] = useState<AfricanCurrency>(
    initialSeller?.defaultCurrency || 'XAF'
  );
  const [itemTitle, setItemTitle] = useState('');
  const [itemAmount, setItemAmount] = useState('45000');
  const [deliveryFee, setDeliveryFee] = useState('1500');
  const [platformFee, setPlatformFee] = useState('1000');
  const [acceptedPaymentMethods, setAcceptedPaymentMethods] = useState<PaymentMethod[]>(
    initialSeller?.acceptedPaymentMethods || DEFAULT_PAYMENT_OFFERS
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSellerChange = (newId: string) => {
    setSellerId(newId);
    const nextSeller = sellers.find((s) => s.id === newId);
    if (nextSeller) {
      if (nextSeller.defaultCurrency) setCurrency(nextSeller.defaultCurrency);
      if (nextSeller.acceptedPaymentMethods?.length) {
        setAcceptedPaymentMethods(nextSeller.acceptedPaymentMethods);
      }
    }
  };

  const toggleOffer = (method: PaymentMethod) => {
    setAcceptedPaymentMethods((prev) => {
      if (prev.includes(method)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== method);
      }
      return [...prev, method];
    });
  };

  const itemMinor = Math.max(0, majorToMinor(Number(itemAmount) || 0, currency));
  const deliveryMinor = Math.max(0, majorToMinor(Number(deliveryFee) || 0, currency));
  const platformMinor = Math.max(0, majorToMinor(Number(platformFee) || 0, currency));
  const totalBuyerPaysMinor = itemMinor + deliveryMinor + platformMinor;
  const sellerPayoutMinor = itemMinor + deliveryMinor;
  const currencyCfg = getCurrencyConfig(currency);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedSeller = sellers.find((s) => s.id === sellerId);
    if (!selectedSeller) {
      setError('Please select a seller profile first.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { orderCode } = await createEscrowOrder(user, selectedSeller, {
        itemTitle,
        currency,
        itemAmountMinor: itemMinor,
        deliveryFeeMinor: deliveryMinor,
        platformFeeMinor: platformMinor,
        acceptedPaymentMethods,
      });
      onCreated(orderCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create escrow order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Create Pan-African Escrow Order Link
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose currency and buyer payment offers for social or web checkout
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Seller Storefront
              </label>
              <select
                value={sellerId}
                onChange={(e) => handleSellerChange(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              >
                {sellers.map((seller) => (
                  <option key={seller.id} value={seller.id}>
                    {seller.businessName} · {formatProviderLabel(seller.momoProvider)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Order Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as AfricanCurrency)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {Object.values(AFRICAN_CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Item Description
            </label>
            <input
              type="text"
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="e.g., Samsung Galaxy A55 5G (128GB)"
              minLength={2}
              maxLength={160}
              required
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Item Price ({currency})
              </label>
              <input
                type="number"
                min={currencyCfg.decimals === 2 ? '0.01' : '1'}
                step={currencyCfg.decimals === 2 ? '0.01' : '1'}
                value={itemAmount}
                onChange={(e) => setItemAmount(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Delivery Fee ({currency})
              </label>
              <input
                type="number"
                min={0}
                step={currencyCfg.decimals === 2 ? '0.01' : '1'}
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Escrow Fee ({currency})
              </label>
              <input
                type="number"
                min={0}
                step={currencyCfg.decimals === 2 ? '0.01' : '1'}
                value={platformFee}
                onChange={(e) => setPlatformFee(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Payment Offers Shown to Buyer ({acceptedPaymentMethods.length} active)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {PAYMENT_OFFERS.map((offer) => {
                const selected = acceptedPaymentMethods.includes(offer.id);
                return (
                  <button
                    key={offer.id}
                    type="button"
                    onClick={() => toggleOffer(offer.id)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{offer.label}</span>
                    {selected && <Check className="w-3 h-3 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2 text-sm">
            <div className="flex items-center justify-between text-slate-600">
              <span>Seller Payout (on PIN release)</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatMoney(sellerPayoutMinor, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-900 font-semibold">
              <span>Total Buyer Pays</span>
              <span className="font-mono tabular-nums">
                {formatMoney(totalBuyerPaysMinor, currency)}
              </span>
            </div>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || itemMinor <= 0}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Order Link'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
