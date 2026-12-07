import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';

export function SignInScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete sign-in. Please allow popups and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            CauriEscrow
          </span>
          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-500">
            <span>Mobile Money</span>
            <span aria-hidden="true">·</span>
            <span>Bank & USSD</span>
            <span aria-hidden="true">·</span>
            <span>Cards</span>
            <span aria-hidden="true">·</span>
            <span>10 African Currencies</span>
          </div>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Connecting...' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-medium text-emerald-700 mb-3">
              Pan-African Escrow & Multi-Rail Ledger
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance mb-5">
              Protected multi-rail escrow for commerce across Africa.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
              Offer buyers MTN MoMo, M-Pesa, Wave, Orange Money, Airtel Money, Bank Transfers, USSD, and Cards under one escrow link—with salted SHA-256 delivery PIN release and an append-only ledger.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-slate-200">
              <div>
                <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  10 Rails
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Wallets, Bank Transfer, USSD & Cards
                </p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  10 Currencies
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  NGN, KES, GHS, XAF, XOF, ZAR & more
                </p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                  SHA-256
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Salted rider PIN release & audit log
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex items-center">
            <div className="w-full bg-white border border-slate-200 rounded-xl p-8">
              <div className="flex items-center gap-2.5 text-slate-900 mb-3">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                <h2 className="font-display text-lg font-semibold">
                  Operator Console Access
                </h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed mb-6">
                Sign in with Google to configure pan-African seller storefronts, enable multiple payment offers, share social checkout links, and audit the financial ledger.
              </p>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="text-xs text-slate-500 mt-5 leading-relaxed">
                All ledger mutations, seller payout accounts, and webhook audit trails are enforced by strict per-user access rules.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>CauriEscrow Operations</span>
          <span>Pan-African Multi-Rail Escrow Ledger</span>
        </div>
      </footer>
    </div>
  );
}
