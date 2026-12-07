import { useState } from 'react';
import { User } from 'firebase/auth';
import { Check, Plus, Store } from 'lucide-react';
import { createSellerProfile } from '../lib/escrowService';
import {
  AFRICAN_CURRENCIES,
  AFRICAN_MARKETS,
  AfricanCurrency,
  formatProviderLabel,
  getCountryName,
  PAYMENT_OFFERS,
  PaymentMethod,
  SellerProfile,
} from '../lib/escrowTypes';

interface SellerProfilesViewProps {
  user: User;
  sellers: SellerProfile[];
  onNotify: (msg: string) => void;
}

export function SellerProfilesView({
  user,
  sellers,
  onNotify,
}: SellerProfilesViewProps) {
  const defaultMarket = AFRICAN_MARKETS[0]; // Nigeria
  const [showForm, setShowForm] = useState(sellers.length === 0);
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [countryCode, setCountryCode] = useState(defaultMarket.countryCode);
  const [defaultCurrency, setDefaultCurrency] = useState<AfricanCurrency>(
    defaultMarket.defaultCurrency
  );
  const [phoneE164, setPhoneE164] = useState(defaultMarket.dialCode);
  const [momoProvider, setMomoProvider] = useState<PaymentMethod>(
    defaultMarket.recommendedOffers[0]
  );
  const [acceptedPaymentMethods, setAcceptedPaymentMethods] = useState<PaymentMethod[]>(
    defaultMarket.recommendedOffers
  );
  const [momoAccountNumber, setMomoAccountNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleMarketChange = (newCountryCode: string) => {
    setCountryCode(newCountryCode);
    const market = AFRICAN_MARKETS.find((m) => m.countryCode === newCountryCode);
    if (market) {
      setDefaultCurrency(market.defaultCurrency);
      setPhoneE164(market.dialCode);
      setMomoProvider(market.recommendedOffers[0]);
      setAcceptedPaymentMethods(market.recommendedOffers);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await createSellerProfile(user, {
        fullName,
        businessName,
        countryCode,
        defaultCurrency,
        phoneE164,
        momoProvider,
        acceptedPaymentMethods,
        momoAccountNumber,
      });
      setFullName('');
      setBusinessName('');
      setMomoAccountNumber('');
      setShowForm(false);
      onNotify(`Seller storefront "${businessName.trim()}" registered (${countryCode} · ${defaultCurrency}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register seller.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Seller Profiles & Payment Offers
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Configure pan-African vendor payout accounts, settlement currencies, and accepted buyer payment rails.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {showForm ? 'Close Form' : 'Register Seller'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <h3 className="font-display text-base font-semibold text-slate-900">
            Register Pan-African Vendor Account
          </h3>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Legal Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Chidi Okafor"
                minLength={2}
                maxLength={100}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Business / Storefront Name
              </label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g., Lagos Gadget Hub Ltd"
                minLength={2}
                maxLength={120}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Market / Country
              </label>
              <select
                value={countryCode}
                onChange={(e) => handleMarketChange(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {AFRICAN_MARKETS.map((m) => (
                  <option key={m.countryCode} value={m.countryCode}>
                    {m.countryName} ({m.defaultCurrency})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Default Settlement Currency
              </label>
              <select
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value as AfricanCurrency)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {Object.values(AFRICAN_CURRENCIES).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Contact Phone (E.164)
              </label>
              <input
                type="tel"
                value={phoneE164}
                onChange={(e) => setPhoneE164(e.target.value)}
                placeholder="+2348035551122"
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Primary Seller Payout Rail
              </label>
              <select
                value={momoProvider}
                onChange={(e) => {
                  const next = e.target.value as PaymentMethod;
                  setMomoProvider(next);
                  if (!acceptedPaymentMethods.includes(next)) {
                    setAcceptedPaymentMethods((prev) => [...prev, next]);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {PAYMENT_OFFERS.map((offer) => (
                  <option key={offer.id} value={offer.id}>
                    {offer.label} ({offer.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Payout Wallet / Bank Account Number
              </label>
              <input
                type="text"
                value={momoAccountNumber}
                onChange={(e) => setMomoAccountNumber(e.target.value)}
                placeholder="Wallet MSISDN or NUBAN / Bank Account"
                minLength={6}
                maxLength={32}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200">
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Accepted Buyer Payment Offers ({acceptedPaymentMethods.length} enabled)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {PAYMENT_OFFERS.map((offer) => {
                const selected = acceptedPaymentMethods.includes(offer.id);
                return (
                  <button
                    key={offer.id}
                    type="button"
                    onClick={() => toggleOffer(offer.id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-left text-xs rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{offer.label}</p>
                      <p
                        className={`truncate ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {offer.regions}
                      </p>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save Seller Profile'}
            </button>
          </div>
        </form>
      )}

      {sellers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Store className="w-7 h-7 text-slate-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            No seller storefronts yet
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Register a vendor profile across Nigeria, Kenya, Ghana, Côte d&apos;Ivoire, Senegal, Cameroon, or South Africa to enable multi-rail checkout links.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Business Name</th>
                  <th className="py-3 px-4">Country / Currency</th>
                  <th className="py-3 px-4">Primary Payout</th>
                  <th className="py-3 px-4">Enabled Offers</th>
                  <th className="py-3 px-4">Account</th>
                  <th className="py-3 px-4 text-right">KYB Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {sellers.map((seller) => {
                  const offersCount = seller.acceptedPaymentMethods?.length || 1;
                  return (
                    <tr key={seller.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{seller.businessName}</p>
                        <p className="text-xs text-slate-500">{seller.fullName}</p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <span>{getCountryName(seller.countryCode)}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono font-medium">
                          {seller.defaultCurrency || 'XAF'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {formatProviderLabel(seller.momoProvider)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {offersCount} payment {offersCount === 1 ? 'rail' : 'rails'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums">
                        {seller.momoAccountNumber}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-medium">
                        <span className={seller.isVerified ? 'text-emerald-700' : 'text-amber-700'}>
                          {seller.isVerified ? 'Verified' : 'Standard Tier'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
