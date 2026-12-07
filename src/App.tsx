import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowRight,
  BookOpen,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Sparkles,
  Store,
  Webhook,
  X,
} from 'lucide-react';
import { BuyerCheckoutView } from './components/BuyerCheckoutView';
import { CreateOrderModal } from './components/CreateOrderModal';
import { FinancialLedgerView } from './components/FinancialLedgerView';
import { OrderDetailDrawer } from './components/OrderDetailDrawer';
import { RiderVerifyView } from './components/RiderVerifyView';
import { SellerProfilesView } from './components/SellerProfilesView';
import { SignInScreen } from './components/SignInScreen';
import { WebhookEventsView } from './components/WebhookEventsView';
import {
  dispatchOrder,
  processWebhookEvent,
  seedSandboxWorkspace,
  syncUserProfile,
} from './lib/escrowService';
import {
  AfricanCurrency,
  EscrowOrder,
  formatMoney,
  formatOrderStatusLabel,
  formatProviderLabel,
  getCountryName,
  getStatusTextColor,
  LedgerEntry,
  OrderStatus,
  PaymentLink,
  SellerProfile,
  WebhookEvent,
} from './lib/escrowTypes';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';

type NavTab =
  | 'orders'
  | 'sellers'
  | 'checkout'
  | 'rider'
  | 'ledger'
  | 'webhooks';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'orders', label: 'Orders & Escrow', icon: LayoutDashboard },
  { id: 'sellers', label: 'Seller Profiles', icon: Store },
  { id: 'checkout', label: 'Buyer Checkout', icon: CreditCard },
  { id: 'rider', label: 'Rider PIN Verify', icon: KeyRound },
  { id: 'ledger', label: 'Financial Ledger', icon: BookOpen },
  { id: 'webhooks', label: 'Webhook Gateway', icon: Webhook },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('orders');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [sellers, setSellers] = useState<SellerProfile[]>([]);
  const [sellerOrders, setSellerOrders] = useState<EscrowOrder[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<EscrowOrder[]>([]);
  const [openLinks, setOpenLinks] = useState<PaymentLink[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEvent[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | AfricanCurrency>('ALL');
  const [showCreateOrder, setShowCreateOrder] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [checkoutOrderCode, setCheckoutOrderCode] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [generatedPins, setGeneratedPins] = useState<Record<string, string>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
  };

  const handlePinGenerated = (orderId: string, pin: string) => {
    setGeneratedPins((prev) => ({ ...prev, [orderId]: pin }));
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Check URL ?code=ESC-XXXX on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code) {
      setCheckoutOrderCode(code.toUpperCase());
      setActiveTab('checkout');
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        void syncUserProfile(currentUser);
      } else {
        setSellers([]);
        setSellerOrders([]);
        setBuyerOrders([]);
        setOpenLinks([]);
        setLedgerEntries([]);
        setWebhookEvents([]);
      }
    });
    return unsub;
  }, []);

  // Scoped Firestore real-time subscriptions (strictly gated on authReady && uid)
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    setLoadingData(true);

    const unsubSellers = onSnapshot(
      query(collection(db, 'sellers'), where('ownerUid', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as SellerProfile)
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setSellers(list);
        setLoadingData(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'sellers')
    );

    const unsubSellerOrders = onSnapshot(
      query(collection(db, 'orders'), where('sellerOwnerUid', '==', uid), limit(50)),
      (snap) => {
        setSellerOrders(snap.docs.map((d) => d.data() as EscrowOrder));
        setLoadingData(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubBuyerOrders = onSnapshot(
      query(collection(db, 'orders'), where('buyerUid', '==', uid), limit(50)),
      (snap) => {
        setBuyerOrders(snap.docs.map((d) => d.data() as EscrowOrder));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubLinks = onSnapshot(
      query(collection(db, 'payment_links'), where('status', '==', 'CREATED'), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as PaymentLink)
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setOpenLinks(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'payment_links')
    );

    const unsubLedger = onSnapshot(
      query(collection(db, 'ledger_entries'), where('sellerOwnerUid', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as LedgerEntry)
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setLedgerEntries(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'ledger_entries')
    );

    const unsubWebhooks = onSnapshot(
      query(collection(db, 'webhook_events'), where('ownerUid', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as WebhookEvent)
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setWebhookEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'webhook_events')
    );

    return () => {
      unsubSellers();
      unsubSellerOrders();
      unsubBuyerOrders();
      unsubLinks();
      unsubLedger();
      unsubWebhooks();
    };
  }, [authReady, uid]);

  // Merge seller + buyer orders cleanly without duplicates
  const orders = useMemo(() => {
    const map = new Map<string, EscrowOrder>();
    for (const o of sellerOrders) map.set(o.id, o);
    for (const o of buyerOrders) map.set(o.id, o);
    return Array.from(map.values()).sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)
    );
  }, [sellerOrders, buyerOrders]);

  const activeCurrencies = useMemo(() => {
    const set = new Set<AfricanCurrency>();
    for (const o of orders) set.add(o.currency);
    return Array.from(set);
  }, [orders]);

  const kpiCurrency: AfricanCurrency =
    currencyFilter !== 'ALL' ? currencyFilter : activeCurrencies[0] || 'NGN';

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (currencyFilter !== 'ALL' && o.currency !== currencyFilter) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.itemTitle.toLowerCase().includes(q) ||
        o.sellerBusinessName.toLowerCase().includes(q) ||
        o.currency.toLowerCase().includes(q) ||
        (o.buyerName || '').toLowerCase().includes(q)
      );
    });
  }, [orders, searchQuery, statusFilter, currencyFilter]);

  const metrics = useMemo(() => {
    let escrowHeld = 0;
    let inTransit = 0;
    let released = 0;
    let disputedCount = 0;
    for (const o of orders) {
      if (o.status === 'DISPUTED' || o.status === 'PAYMENT_FAILED') disputedCount += 1;
      if (o.currency !== kpiCurrency) continue;
      if (o.status === 'ESCROW_HELD') escrowHeld += o.totalBuyerPaysMinor;
      if (o.status === 'IN_TRANSIT') inTransit += o.totalBuyerPaysMinor;
      if (o.status === 'COMPLETED_RELEASED') released += o.sellerPayoutMinor;
    }
    return { escrowHeld, inTransit, released, disputedCount };
  }, [orders, kpiCurrency]);

  const inTransitCount = useMemo(
    () => orders.filter((o) => o.status === 'IN_TRANSIT').length,
    [orders]
  );

  const handleSeedSandbox = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      const res = await seedSandboxWorkspace(user);
      setGeneratedPins((prev) => ({ ...prev, ...res.pins }));
      notify(
        `Pan-African sandbox loaded (NGN, KES, XOF: ${res.orderCodes.join(', ')}). Rider PINs saved in Rider PIN Verify (${res.transitPin} in transit).`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load sandbox data.');
    } finally {
      setSeeding(false);
    }
  };

  const handleInlineOrderAction = async (order: EscrowOrder) => {
    if (!user) return;
    if (order.status === 'CREATED') {
      setCheckoutOrderCode(order.orderCode);
      setActiveTab('checkout');
      return;
    }
    if (order.status === 'IN_TRANSIT') {
      setActiveTab('rider');
      return;
    }
    if (order.status === 'PAYMENT_PENDING') {
      setBusyOrderId(order.id);
      try {
        await processWebhookEvent(user, order, 'COLLECTION_SUCCEEDED');
        notify(`Payment confirmed! Funds locked in escrow for ${order.orderCode}.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to confirm collection.');
      } finally {
        setBusyOrderId(null);
      }
      return;
    }
    if (order.status === 'ESCROW_HELD') {
      setBusyOrderId(order.id);
      try {
        await dispatchOrder(user, order);
        notify(`Order ${order.orderCode} dispatched. Ready for Rider PIN verification.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to dispatch order.');
      } finally {
        setBusyOrderId(null);
      }
      return;
    }
    setSelectedOrderId(order.id);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Initializing console...
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  const currentTabLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CauriEscrow
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <p className="font-medium text-slate-900 truncate">
              {user.displayName || 'Escrow Operator'}
            </p>
            <p className="text-slate-500 truncate mt-0.5">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-900/40 flex">
          <div className="w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold text-slate-900">
                CauriEscrow
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close menu"
                className="p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span className="hidden sm:inline">Escrow Console</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">
                {currentTabLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {sellers.length === 0 && (
              <button
                type="button"
                disabled={seeding}
                onClick={() => void handleSeedSandbox()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{seeding ? 'Loading Sandbox...' : 'Load Africa Sandbox'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (sellers.length === 0) {
                  setActiveTab('sellers');
                  notify('Register a seller storefront first before creating an order link.');
                } else {
                  setShowCreateOrder(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Order Link</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 pb-20 lg:pb-6 max-w-7xl w-full mx-auto space-y-6">
          {/* Guided Workflow Quick-Jump Bar */}
          <nav
            aria-label="Escrow workflow steps"
            className="bg-white border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 overflow-x-auto"
          >
            {(
              [
                { id: 'sellers', step: 1, label: 'Sellers', count: sellers.length },
                { id: 'orders', step: 2, label: 'Orders', count: orders.length },
                {
                  id: 'checkout',
                  step: 3,
                  label: 'Buyer Checkout',
                  countText: `${openLinks.length} open`,
                },
                {
                  id: 'rider',
                  step: 4,
                  label: 'Rider PIN Verify',
                  countText: `${inTransitCount} in transit`,
                },
                { id: 'ledger', step: 5, label: 'Ledger', count: ledgerEntries.length },
                { id: 'webhooks', step: 6, label: 'Webhooks', count: webhookEvents.length },
              ] as {
                id: NavTab;
                step: number;
                label: string;
                count?: number;
                countText?: string;
              }[]
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {item.step}.
                  </span>
                  <span>{item.label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    ({item.countText ?? item.count ?? 0})
                  </span>
                </button>
              );
            })}
          </nav>

          {toast && (
            <div className="bg-slate-900 text-white px-4 py-3 rounded-lg flex items-center justify-between gap-4 text-xs">
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900">
                    Pan-African Escrow Orders & State Machine
                  </h1>
                  <p className="text-sm text-slate-500 mt-1">
                    Monitor collections across Mobile Money, Bank Transfers, USSD, and Cards across 10 African currencies.
                  </p>
                </div>
                {activeCurrencies.length > 1 && (
                  <select
                    value={currencyFilter}
                    onChange={(e) =>
                      setCurrencyFilter(e.target.value as 'ALL' | AfricanCurrency)
                    }
                    className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none"
                  >
                    <option value="ALL">All Currencies (KPI: {kpiCurrency})</option>
                    {activeCurrencies.map((c) => (
                      <option key={c} value={c}>
                        Filter: {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* 4-Column KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Escrow Held ({kpiCurrency})</p>
                  <p className="font-mono text-xl font-semibold text-teal-700 tabular-nums mt-1.5">
                    {formatMoney(metrics.escrowHeld, kpiCurrency)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">In Transit ({kpiCurrency})</p>
                  <p className="font-mono text-xl font-semibold text-amber-700 tabular-nums mt-1.5">
                    {formatMoney(metrics.inTransit, kpiCurrency)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Released Payouts ({kpiCurrency})</p>
                  <p className="font-mono text-xl font-semibold text-emerald-700 tabular-nums mt-1.5">
                    {formatMoney(metrics.released, kpiCurrency)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Disputed / Failed (All)</p>
                  <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-1.5">
                    {metrics.disputedCount}
                  </p>
                </div>
              </div>

              {/* Filters & Search Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="relative flex-1 min-w-[240px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search code, item, currency, seller..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      'ALL',
                      'CREATED',
                      'PAYMENT_PENDING',
                      'ESCROW_HELD',
                      'IN_TRANSIT',
                      'COMPLETED_RELEASED',
                      'DISPUTED',
                    ] as const
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        statusFilter === st
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st === 'ALL' ? 'All' : formatOrderStatusLabel(st)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Orders Table */}
              {loadingData ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                  <div className="h-10 bg-slate-100 rounded animate-pulse" />
                  <div className="h-10 bg-slate-100 rounded animate-pulse" />
                  <div className="h-10 bg-slate-100 rounded animate-pulse" />
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {orders.length === 0
                      ? 'No escrow orders created yet'
                      : 'No matching orders found'}
                  </h3>
                  <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
                    {orders.length === 0
                      ? 'Load Pan-African sandbox orders (Nigeria NGN, Kenya KES, West Africa XOF) or register your first seller storefront.'
                      : 'Adjust your search term or status filter to inspect other orders.'}
                  </p>
                  {orders.length === 0 && (
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        disabled={seeding}
                        onClick={() => void handleSeedSandbox()}
                        className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {seeding ? 'Loading Sandbox...' : 'Load Africa Sandbox'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('sellers')}
                        className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Register Seller Manually
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-3 px-4">Order Code</th>
                          <th className="py-3 px-4">Item</th>
                          <th className="py-3 px-4">Seller / Market</th>
                          <th className="py-3 px-4">Buyer / Rail</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Buyer Total</th>
                          <th className="py-3 px-4 text-right">Seller Payout</th>
                          <th className="py-3 px-4 text-right">Next Step</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {filteredOrders.map((order) => {
                          const inlinePin = generatedPins[order.id];
                          const showInlinePin =
                            Boolean(inlinePin) &&
                            (order.status === 'PAYMENT_PENDING' ||
                              order.status === 'ESCROW_HELD' ||
                              order.status === 'IN_TRANSIT');
                          const actionLabel =
                            order.status === 'CREATED'
                              ? 'Pay Link'
                              : order.status === 'PAYMENT_PENDING'
                              ? 'Confirm Paid'
                              : order.status === 'ESCROW_HELD'
                              ? 'Dispatch'
                              : order.status === 'IN_TRANSIT'
                              ? 'Verify PIN'
                              : 'Inspect';

                          return (
                            <tr
                              key={order.id}
                              onClick={() => setSelectedOrderId(order.id)}
                              className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                            >
                              <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                                {order.orderCode}
                              </td>
                              <td className="py-2.5 px-4 text-slate-900 max-w-xs truncate">
                                {order.itemTitle}
                              </td>
                              <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                                {order.sellerBusinessName} · {getCountryName(order.countryCode)}
                              </td>
                              <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                                {order.buyerName ? (
                                  <div>
                                    <span>
                                      {order.buyerName} ·{' '}
                                      {order.buyerMomoProvider
                                        ? formatProviderLabel(order.buyerMomoProvider)
                                        : ''}
                                    </span>
                                    {showInlinePin && (
                                      <p className="font-mono text-[11px] font-semibold text-emerald-700 tabular-nums mt-0.5">
                                        PIN: {inlinePin}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">
                                    {order.acceptedPaymentMethods?.length || 1} offers ready
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-xs font-medium whitespace-nowrap">
                                <span className={getStatusTextColor(order.status)}>
                                  {formatOrderStatusLabel(order.status)}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                                {formatMoney(order.totalBuyerPaysMinor, order.currency)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                {formatMoney(order.sellerPayoutMinor, order.currency)}
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  disabled={busyOrderId === order.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleInlineOrderAction(order);
                                  }}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50 ${
                                    order.status === 'IN_TRANSIT' ||
                                    order.status === 'PAYMENT_PENDING'
                                      ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                      : order.status === 'CREATED' ||
                                        order.status === 'ESCROW_HELD'
                                      ? 'bg-slate-900 text-white hover:bg-slate-800'
                                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                  }`}
                                >
                                  <span>
                                    {busyOrderId === order.id ? 'Working...' : actionLabel}
                                  </span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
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
          )}

          {activeTab === 'sellers' && (
            <SellerProfilesView user={user} sellers={sellers} onNotify={notify} />
          )}

          {activeTab === 'checkout' && (
            <BuyerCheckoutView
              user={user}
              openPaymentLinks={openLinks}
              orders={orders}
              initialOrderCode={checkoutOrderCode}
              generatedPins={generatedPins}
              onPinGenerated={handlePinGenerated}
              onGoToOrders={() => setActiveTab('orders')}
              onGoToRiderVerify={() => setActiveTab('rider')}
              onNotify={notify}
            />
          )}

          {activeTab === 'rider' && (
            <RiderVerifyView
              user={user}
              orders={orders}
              generatedPins={generatedPins}
              onNotify={notify}
            />
          )}

          {activeTab === 'ledger' && (
            <FinancialLedgerView
              user={user}
              entries={ledgerEntries}
              orders={orders}
              onNotify={notify}
            />
          )}

          {activeTab === 'webhooks' && (
            <WebhookEventsView
              user={user}
              events={webhookEvents}
              orders={orders}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white border-t border-slate-200 grid grid-cols-5"
      >
        {(
          [
            { id: 'orders', label: 'Orders', icon: LayoutDashboard },
            { id: 'sellers', label: 'Sellers', icon: Store },
            { id: 'checkout', label: 'Checkout', icon: CreditCard },
            { id: 'rider', label: 'Rider PIN', icon: KeyRound },
            { id: 'ledger', label: 'Ledger', icon: BookOpen },
          ] as { id: NavTab; label: string; icon: typeof LayoutDashboard }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                active ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {showCreateOrder && sellers.length > 0 && (
        <CreateOrderModal
          user={user}
          sellers={sellers}
          onClose={() => setShowCreateOrder(false)}
          onCreated={(orderCode) => {
            setShowCreateOrder(false);
            notify(`Order payment link ${orderCode} created.`);
          }}
        />
      )}

      {selectedOrder && (
        <OrderDetailDrawer
          user={user}
          order={selectedOrder}
          riderPin={generatedPins[selectedOrder.id]}
          onClose={() => setSelectedOrderId(null)}
          onOpenCheckout={(code) => {
            setCheckoutOrderCode(code);
            setActiveTab('checkout');
          }}
          onOpenRiderVerify={() => setActiveTab('rider')}
          onNotify={notify}
        />
      )}
    </div>
  );
}
