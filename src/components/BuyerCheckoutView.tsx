import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  KeyRound,
  Landmark,
  Search,
  Share2,
  Smartphone,
} from 'lucide-react';
import {
  initiateBuyerPayment,
  lookupPaymentLinkByCode,
  processWebhookEvent,
} from '../lib/escrowService';
import {
  DEFAULT_PAYMENT_OFFERS,
  EscrowOrder,
  formatMoney,
  formatOrderStatusLabel,
  formatProviderLabel,
  getCountryName,
  PAYMENT_OFFER_MAP,
  PaymentLink,
  PaymentMethod,
} from '../lib/escrowTypes';

interface BuyerCheckoutViewProps {
  user: User;
  openPaymentLinks: PaymentLink[];
  orders: EscrowOrder[];
  initialOrderCode: string;
  generatedPins: Record<string, string>;
  onPinGenerated: (orderId: string, pin: string) => void;
  onGoToOrders: () => void;
  onGoToRiderVerify: () => void;
  onNotify: (msg: string) => void;
}

export function BuyerCheckoutView({
  user,
  openPaymentLinks,
  orders,
  initialOrderCode,
  generatedPins,
  onPinGenerated,
  onGoToOrders,
  onGoToRiderVerify,
  onNotify,
}: BuyerCheckoutViewProps) {
  const [searchCode, setSearchCode] = useState(initialOrderCode || '');
  const [activeLink, setActiveLink] = useState<PaymentLink | null>(null);
  const [buyerName, setBuyerName] = useState(user.displayName || '');
  const [buyerPhoneE164, setBuyerPhoneE164] = useState('+2348035559988');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('MTN_MOMO');
  const [issuedPin, setIssuedPin] = useState<{
    orderId: string;
    orderCode: string;
    pin: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSocial, setCopiedSocial] = useState<string | null>(null);
  const [copiedPin, setCopiedPin] = useState(false);

  const availableOffers: PaymentMethod[] =
    activeLink?.acceptedPaymentMethods && activeLink.acceptedPaymentMethods.length > 0
      ? activeLink.acceptedPaymentMethods
      : DEFAULT_PAYMENT_OFFERS;

  useEffect(() => {
    if (activeLink) {
      const offers =
        activeLink.acceptedPaymentMethods && activeLink.acceptedPaymentMethods.length > 0
          ? activeLink.acceptedPaymentMethods
          : DEFAULT_PAYMENT_OFFERS;
      if (!offers.includes(selectedMethod)) {
        setSelectedMethod(offers[0]);
      }
      const savedPin = generatedPins[activeLink.orderId];
      if (savedPin) {
        setIssuedPin({
          orderId: activeLink.orderId,
          orderCode: activeLink.orderCode,
          pin: savedPin,
        });
      }
    }
  }, [activeLink, generatedPins]);

  useEffect(() => {
    if (initialOrderCode) {
      setSearchCode(initialOrderCode);
      void handleLookup(initialOrderCode);
    } else if (!activeLink && openPaymentLinks.length > 0) {
      setActiveLink(openPaymentLinks[0]);
      setSearchCode(openPaymentLinks[0].orderCode);
    }
  }, [initialOrderCode, openPaymentLinks.length]);

  const handleLookup = async (codeToSearch?: string) => {
    const target = (codeToSearch ?? searchCode).trim().toUpperCase();
    if (!target) return;
    setBusy(true);
    setError(null);
    setIssuedPin(null);
    try {
      const link = await lookupPaymentLinkByCode(target);
      if (!link) {
        setError(`No payment link found for code "${target}".`);
        setActiveLink(null);
      } else {
        setActiveLink(link);
        const saved = generatedPins[link.orderId];
        if (saved) {
          setIssuedPin({ orderId: link.orderId, orderCode: link.orderCode, pin: saved });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLink) return;
    setBusy(true);
    setError(null);
    try {
      const { plaintextPin } = await initiateBuyerPayment(
        user,
        {
          orderId: activeLink.orderId,
          orderCode: activeLink.orderCode,
          status: activeLink.status,
        },
        {
          buyerName,
          buyerPhoneE164,
          buyerMomoProvider: selectedMethod,
        }
      );
      onPinGenerated(activeLink.orderId, plaintextPin);
      setIssuedPin({
        orderId: activeLink.orderId,
        orderCode: activeLink.orderCode,
        pin: plaintextPin,
      });
      const refreshed = await lookupPaymentLinkByCode(activeLink.orderCode);
      if (refreshed) setActiveLink(refreshed);
      onNotify(
        `Rider verification code ${plaintextPin} generated for ${activeLink.orderCode}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCollectionWebhook = async () => {
    if (!activeLink) return;
    const matchingOrder = orders.find((o) => o.id === activeLink.orderId);
    if (!matchingOrder) {
      setError('Order record is still syncing; try again in a moment.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await processWebhookEvent(user, matchingOrder, 'COLLECTION_SUCCEEDED');
      const refreshed = await lookupPaymentLinkByCode(activeLink.orderCode);
      if (refreshed) setActiveLink(refreshed);
      onNotify(`Payment confirmed! Funds locked in escrow for ${activeLink.orderCode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Webhook confirmation failed.');
    } finally {
      setBusy(false);
    }
  };

  const copyPinCode = async (pin: string) => {
    await navigator.clipboard.writeText(pin);
    setCopiedPin(true);
    setTimeout(() => setCopiedPin(false), 1800);
  };

  const copyShareSnippet = async (channel: 'whatsapp' | 'social' | 'link') => {
    if (!activeLink) return;
    const checkoutUrl = `${window.location.origin}/?code=${activeLink.orderCode}`;
    const totalStr = formatMoney(activeLink.totalBuyerPaysMinor, activeLink.currency);
    const offerNames = availableOffers.map((m) => formatProviderLabel(m)).join(', ');

    const text =
      channel === 'whatsapp'
        ? `Pay securely with Escrow (${totalStr}) for "${activeLink.itemTitle}" via ${offerNames}: ${checkoutUrl}`
        : channel === 'social'
        ? `Order ${activeLink.itemTitle} (${totalStr}) — Protected Escrow Checkout (${offerNames}): ${checkoutUrl}`
        : checkoutUrl;

    await navigator.clipboard.writeText(text);
    setCopiedSocial(channel);
    setTimeout(() => setCopiedSocial(null), 1800);
  };

  const selectedOfferInfo = PAYMENT_OFFER_MAP[selectedMethod];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-900">
          Multi-Rail Buyer Escrow Checkout
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Buyers pick from all enabled payment offers—Mobile Money, Instant Bank Transfer, USSD, or Card—and receive their Rider Verification Code.
        </p>
      </div>

      {/* Payment Link Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLookup();
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value.toUpperCase())}
              placeholder="Enter order code (e.g., ESC-8X4K2P)"
              className="w-full pl-9 pr-3 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            Load Payment Link
          </button>
        </form>

        {openPaymentLinks.length > 0 && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Available open links:</span>
            {openPaymentLinks.slice(0, 6).map((link) => (
              <button
                key={link.orderCode}
                type="button"
                onClick={() => {
                  setSearchCode(link.orderCode);
                  setActiveLink(link);
                  setError(null);
                  const saved = generatedPins[link.orderId];
                  setIssuedPin(
                    saved
                      ? { orderId: link.orderId, orderCode: link.orderCode, pin: saved }
                      : null
                  );
                }}
                className={`px-2.5 py-1 rounded-md font-mono transition-colors cursor-pointer ${
                  activeLink?.orderCode === link.orderCode
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {link.orderCode} ({link.currency})
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {issuedPin && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
              <KeyRound className="w-4 h-4" />
              <span>Generated Rider Verification Code</span>
            </div>
            <button
              type="button"
              onClick={() => void copyPinCode(issuedPin.pin)}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100 cursor-pointer"
            >
              {copiedPin ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPin ? 'Copied Code' : 'Copy Code'}
            </button>
          </div>
          <p className="text-xs text-emerald-900 leading-relaxed">
            This 4-digit code is saved in your session Rider Verification Codes list and hashed with SHA-256 in the database. Give it to the courier on delivery to release escrow funds.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div>
              <span className="text-xs text-emerald-700 block">
                Order {issuedPin.orderCode}
              </span>
              <span className="font-mono text-3xl font-bold tracking-[0.25em] text-emerald-950 tabular-nums">
                {issuedPin.pin}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeLink?.status === 'PAYMENT_PENDING' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmCollectionWebhook}
                  className="px-4 py-2.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {busy ? 'Settling...' : `Approve ${formatProviderLabel(selectedMethod)} & Lock Escrow`}
                </button>
              )}
              {activeLink?.status === 'ESCROW_HELD' && (
                <button
                  type="button"
                  onClick={onGoToOrders}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <span>Go to Orders to Dispatch</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              {activeLink?.status === 'IN_TRANSIT' && (
                <button
                  type="button"
                  onClick={onGoToRiderVerify}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <span>Open Rider PIN Verify</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {activeLink ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Order Summary & Social Share Kit */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-medium text-slate-900">
                    {activeLink.orderCode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{getCountryName(activeLink.countryCode)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatOrderStatusLabel(activeLink.status)}</span>
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900 mt-1">
                  {activeLink.itemTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Seller: {activeLink.sellerBusinessName} · {availableOffers.length} payment offers available
                </p>
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-2.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Item Amount</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatMoney(activeLink.itemAmountMinor, activeLink.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Delivery Fee</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatMoney(activeLink.deliveryFeeMinor, activeLink.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Escrow Protection Fee</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatMoney(activeLink.platformFeeMinor, activeLink.currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-3 border-t border-slate-200 font-semibold text-slate-900">
                  <span>Total Due</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(activeLink.totalBuyerPaysMinor, activeLink.currency)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Share2 className="w-3.5 h-3.5 text-slate-600" />
                <span>Social Commerce Share Links</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Paste this checkout link in WhatsApp Business, Facebook Messenger, Instagram DMs, or your TikTok bio.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyShareSnippet('whatsapp')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {copiedSocial === 'whatsapp' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                  {copiedSocial === 'whatsapp' ? 'Copied WhatsApp Text' : 'WhatsApp Offer'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyShareSnippet('social')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {copiedSocial === 'social' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                  {copiedSocial === 'social' ? 'Copied DM Caption' : 'Facebook / TikTok DM'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyShareSnippet('link')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {copiedSocial === 'link' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                  {copiedSocial === 'link' ? 'Copied URL' : 'Copy URL'}
                </button>
              </div>
            </div>
          </div>

          {/* Multi-Offer Payment Form */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            {activeLink.status === 'CREATED' ? (
              <form onSubmit={handlePaySubmit} className="space-y-5">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <span className="font-display font-semibold text-base text-slate-900">
                    Choose Your Payment Offer
                  </span>
                  <span className="text-xs text-slate-500">
                    {availableOffers.length} accepted rails
                  </span>
                </div>

                {/* Payment Offers Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {availableOffers.map((methodId) => {
                    const info = PAYMENT_OFFER_MAP[methodId];
                    if (!info) return null;
                    const active = selectedMethod === methodId;
                    const Icon =
                      info.category === 'Card'
                        ? CreditCard
                        : info.category === 'Bank & USSD'
                        ? Landmark
                        : Smartphone;

                    return (
                      <button
                        key={methodId}
                        type="button"
                        onClick={() => setSelectedMethod(methodId)}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-xs truncate">
                            {info.label}
                          </span>
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active ? 'text-emerald-300' : 'text-slate-400'
                            }`}
                          />
                        </div>
                        <p
                          className={`text-[11px] mt-1 truncate ${
                            active ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {info.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {selectedOfferInfo && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    <span className="font-medium text-slate-900">
                      {selectedOfferInfo.label}:
                    </span>{' '}
                    {selectedOfferInfo.actionHint}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Buyer Full Name
                    </label>
                    <input
                      type="text"
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      minLength={2}
                      maxLength={100}
                      required
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Mobile / SMS PIN Number (E.164)
                    </label>
                    <input
                      type="tel"
                      value={buyerPhoneE164}
                      onChange={(e) => setBuyerPhoneE164(e.target.value)}
                      placeholder="+2348035559988"
                      required
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>

                <div className="pt-3 flex items-center justify-between gap-4">
                  <span className="text-xs text-slate-500">
                    Generates your 4-digit Rider Verification Code immediately.
                  </span>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {busy
                      ? 'Initiating...'
                      : `Pay ${formatMoney(activeLink.totalBuyerPaysMinor, activeLink.currency)}`}
                  </button>
                </div>
              </form>
            ) : (
              <div className="py-6 space-y-3">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>Checkout status: {formatOrderStatusLabel(activeLink.status)}</span>
                </div>
                <p className="text-sm text-slate-600">
                  {activeLink.status === 'PAYMENT_PENDING'
                    ? 'Awaiting buyer authorization or gateway webhook confirmation.'
                    : 'This payment link has already been authorized.'}
                </p>
                {activeLink.status === 'PAYMENT_PENDING' && !issuedPin && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleConfirmCollectionWebhook}
                    className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    Simulate Collection Succeeded Webhook
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Enter an order code above or select an open payment link to preview multi-offer checkout.
        </div>
      )}
    </div>
  );
}
