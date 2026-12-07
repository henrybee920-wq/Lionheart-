import { Timestamp } from 'firebase/firestore';

export type OrderStatus =
  | 'CREATED'
  | 'PAYMENT_PENDING'
  | 'ESCROW_HELD'
  | 'IN_TRANSIT'
  | 'COMPLETED_RELEASED'
  | 'DISPUTED'
  | 'REFUNDED'
  | 'EXPIRED'
  | 'PAYMENT_FAILED';

export type LedgerEntryType =
  | 'ESCROW_HOLD'
  | 'PLATFORM_FEE'
  | 'SELLER_PAYOUT'
  | 'BUYER_REFUND';

export type LedgerEntryStatus = 'PENDING' | 'SETTLED' | 'FAILED';

export type AfricanCurrency =
  | 'XAF'
  | 'XOF'
  | 'NGN'
  | 'GHS'
  | 'KES'
  | 'UGX'
  | 'TZS'
  | 'ZAR'
  | 'RWF'
  | 'EGP';

export type PaymentMethod =
  | 'MTN_MOMO'
  | 'ORANGE_MONEY'
  | 'MPESA'
  | 'AIRTEL_MONEY'
  | 'WAVE'
  | 'MOOV_MONEY'
  | 'TELECEL_CASH'
  | 'BANK_TRANSFER'
  | 'CARD_VISA_MASTERCARD'
  | 'USSD_BANK';

// Keep alias for compatibility across components
export type MomoProvider = PaymentMethod;

export type ActorType = 'BUYER' | 'SELLER' | 'RIDER' | 'SYSTEM' | 'ADMIN';

export type WebhookEventType =
  | 'COLLECTION_SUCCEEDED'
  | 'COLLECTION_FAILED'
  | 'DISBURSEMENT_SETTLED'
  | 'REFUND_SETTLED';

export interface CurrencyConfig {
  code: AfricanCurrency;
  name: string;
  decimals: 0 | 2;
  region: string;
}

export const AFRICAN_CURRENCIES: Record<AfricanCurrency, CurrencyConfig> = {
  XAF: { code: 'XAF', name: 'Central African CFA Franc', decimals: 0, region: 'Central Africa (CEMAC)' },
  XOF: { code: 'XOF', name: 'West African CFA Franc', decimals: 0, region: 'West Africa (UEMOA)' },
  NGN: { code: 'NGN', name: 'Nigerian Naira', decimals: 2, region: 'Nigeria' },
  GHS: { code: 'GHS', name: 'Ghanaian Cedi', decimals: 2, region: 'Ghana' },
  KES: { code: 'KES', name: 'Kenyan Shilling', decimals: 2, region: 'Kenya' },
  UGX: { code: 'UGX', name: 'Ugandan Shilling', decimals: 0, region: 'Uganda' },
  TZS: { code: 'TZS', name: 'Tanzanian Shilling', decimals: 2, region: 'Tanzania' },
  ZAR: { code: 'ZAR', name: 'South African Rand', decimals: 2, region: 'South Africa' },
  RWF: { code: 'RWF', name: 'Rwandan Franc', decimals: 0, region: 'Rwanda' },
  EGP: { code: 'EGP', name: 'Egyptian Pound', decimals: 2, region: 'Egypt' },
};

export interface AfricanMarket {
  countryCode: string;
  countryName: string;
  dialCode: string;
  defaultCurrency: AfricanCurrency;
  recommendedOffers: PaymentMethod[];
}

export const AFRICAN_MARKETS: AfricanMarket[] = [
  {
    countryCode: 'NG',
    countryName: 'Nigeria',
    dialCode: '+234',
    defaultCurrency: 'NGN',
    recommendedOffers: ['BANK_TRANSFER', 'CARD_VISA_MASTERCARD', 'USSD_BANK', 'MTN_MOMO'],
  },
  {
    countryCode: 'KE',
    countryName: 'Kenya',
    dialCode: '+254',
    defaultCurrency: 'KES',
    recommendedOffers: ['MPESA', 'AIRTEL_MONEY', 'CARD_VISA_MASTERCARD', 'BANK_TRANSFER'],
  },
  {
    countryCode: 'GH',
    countryName: 'Ghana',
    dialCode: '+233',
    defaultCurrency: 'GHS',
    recommendedOffers: ['MTN_MOMO', 'TELECEL_CASH', 'AIRTEL_MONEY', 'CARD_VISA_MASTERCARD', 'BANK_TRANSFER'],
  },
  {
    countryCode: 'CM',
    countryName: 'Cameroon',
    dialCode: '+237',
    defaultCurrency: 'XAF',
    recommendedOffers: ['MTN_MOMO', 'ORANGE_MONEY', 'CARD_VISA_MASTERCARD'],
  },
  {
    countryCode: 'CI',
    countryName: "Côte d'Ivoire",
    dialCode: '+225',
    defaultCurrency: 'XOF',
    recommendedOffers: ['WAVE', 'ORANGE_MONEY', 'MTN_MOMO', 'MOOV_MONEY', 'CARD_VISA_MASTERCARD'],
  },
  {
    countryCode: 'SN',
    countryName: 'Senegal',
    dialCode: '+221',
    defaultCurrency: 'XOF',
    recommendedOffers: ['WAVE', 'ORANGE_MONEY', 'CARD_VISA_MASTERCARD'],
  },
  {
    countryCode: 'UG',
    countryName: 'Uganda',
    dialCode: '+256',
    defaultCurrency: 'UGX',
    recommendedOffers: ['MTN_MOMO', 'AIRTEL_MONEY', 'CARD_VISA_MASTERCARD'],
  },
  {
    countryCode: 'TZ',
    countryName: 'Tanzania',
    dialCode: '+255',
    defaultCurrency: 'TZS',
    recommendedOffers: ['MPESA', 'AIRTEL_MONEY', 'CARD_VISA_MASTERCARD'],
  },
  {
    countryCode: 'RW',
    countryName: 'Rwanda',
    dialCode: '+250',
    defaultCurrency: 'RWF',
    recommendedOffers: ['MTN_MOMO', 'AIRTEL_MONEY', 'CARD_VISA_MASTERCARD', 'BANK_TRANSFER'],
  },
  {
    countryCode: 'ZA',
    countryName: 'South Africa',
    dialCode: '+27',
    defaultCurrency: 'ZAR',
    recommendedOffers: ['BANK_TRANSFER', 'CARD_VISA_MASTERCARD'],
  },
  {
    countryCode: 'EG',
    countryName: 'Egypt',
    dialCode: '+20',
    defaultCurrency: 'EGP',
    recommendedOffers: ['CARD_VISA_MASTERCARD', 'BANK_TRANSFER', 'ORANGE_MONEY'],
  },
];

export interface PaymentOfferInfo {
  id: PaymentMethod;
  label: string;
  category: 'Mobile Money' | 'Bank & USSD' | 'Card';
  description: string;
  regions: string;
  actionHint: string;
}

export const PAYMENT_OFFERS: PaymentOfferInfo[] = [
  {
    id: 'MTN_MOMO',
    label: 'MTN MoMo',
    category: 'Mobile Money',
    description: 'Instant USSD push collection & wallet disbursement',
    regions: 'GH, CM, CI, UG, RW, BJ, CG',
    actionHint: 'Subscriber approves MoMo PIN prompt on handset',
  },
  {
    id: 'ORANGE_MONEY',
    label: 'Orange Money',
    category: 'Mobile Money',
    description: 'Orange Money wallet debit & merchant payout',
    regions: 'CM, CI, SN, ML, BF, EG',
    actionHint: 'Subscriber confirms #150# / Orange Money OTP',
  },
  {
    id: 'MPESA',
    label: 'M-Pesa (STK Push)',
    category: 'Mobile Money',
    description: 'Safaricom & Vodacom M-Pesa STK Express checkout',
    regions: 'KE, TZ, MZ, CD',
    actionHint: 'STK push prompt sent to buyer M-Pesa SIM',
  },
  {
    id: 'WAVE',
    label: 'Wave Mobile Money',
    category: 'Mobile Money',
    description: 'Zero-friction Wave wallet payment link & QR',
    regions: 'SN, CI, ML, BF, UG',
    actionHint: 'Buyer authorizes instant transfer in Wave app',
  },
  {
    id: 'AIRTEL_MONEY',
    label: 'Airtel Money',
    category: 'Mobile Money',
    description: 'Pan-African Airtel Money wallet collection',
    regions: 'KE, UG, TZ, RW, ZM, GA',
    actionHint: 'USSD PIN prompt sent to Airtel line',
  },
  {
    id: 'MOOV_MONEY',
    label: 'Moov Money / Flooz',
    category: 'Mobile Money',
    description: 'Moov Africa Flooz wallet collection & cash-out',
    regions: 'CI, BJ, TG, BF, ML, NE',
    actionHint: 'Buyer approves Moov Money prompt',
  },
  {
    id: 'TELECEL_CASH',
    label: 'Telecel Cash',
    category: 'Mobile Money',
    description: 'Ghana Telecel Cash mobile wallet collection',
    regions: 'GH',
    actionHint: 'Buyer authorizes Telecel Cash voucher/PIN',
  },
  {
    id: 'BANK_TRANSFER',
    label: 'Instant Bank Transfer',
    category: 'Bank & USSD',
    description: 'Virtual escrow account (NIP / Instant EFT / PesaLink)',
    regions: 'NG, ZA, GH, KE, RW',
    actionHint: 'Buyer transfers exact amount to dedicated escrow account',
  },
  {
    id: 'USSD_BANK',
    label: 'Bank USSD (*737# / *901#)',
    category: 'Bank & USSD',
    description: 'Offline feature-phone bank USSD checkout string',
    regions: 'NG, GH, KE',
    actionHint: 'Buyer dials generated bank USSD short code',
  },
  {
    id: 'CARD_VISA_MASTERCARD',
    label: 'Card (Visa / Mastercard / Verve)',
    category: 'Card',
    description: '3DS-authenticated local & diaspora debit/credit cards',
    regions: 'Pan-African & Global Diaspora',
    actionHint: 'Buyer completes 3D-Secure card authorization',
  },
];

export const PAYMENT_OFFER_MAP: Record<PaymentMethod, PaymentOfferInfo> =
  PAYMENT_OFFERS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<PaymentMethod, PaymentOfferInfo>);

export const DEFAULT_PAYMENT_OFFERS: PaymentMethod[] = [
  'MTN_MOMO',
  'ORANGE_MONEY',
  'MPESA',
  'WAVE',
  'BANK_TRANSFER',
  'CARD_VISA_MASTERCARD',
];

// Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const VALIDATION_RULES = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX_LENGTH: 128,
  ORDER_CODE_PATTERN: /^[A-Z0-9-]+$/,
  ORDER_CODE_MIN: 4,
  ORDER_CODE_MAX: 20,
  COUNTRY_CODE_PATTERN: /^[A-Z]{2}$/,
  PHONE_E164_PATTERN: /^\+[1-9][0-9]{6,15}$/,
  MOMO_ACCOUNT_PATTERN: /^[a-zA-Z0-9+\-]{6,32}$/,
  PIN_PATTERN: /^[0-9]{4,6}$/,
  BUSINESS_NAME_MIN: 2,
  BUSINESS_NAME_MAX: 120,
  FULL_NAME_MIN: 2,
  FULL_NAME_MAX: 100,
  ITEM_TITLE_MIN: 2,
  ITEM_TITLE_MAX: 160,
  DISPUTE_REASON_MIN: 4,
  DISPUTE_REASON_MAX: 500,
} as const;

export interface SellerProfile {
  id: string;
  ownerUid: string;
  fullName: string;
  businessName: string;
  countryCode?: string;
  defaultCurrency?: AfricanCurrency;
  phoneE164: string;
  momoProvider: PaymentMethod;
  acceptedPaymentMethods?: PaymentMethod[];
  momoAccountNumber: string;
  isVerified: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SellerStorefront {
  sellerId: string;
  ownerUid: string;
  businessName: string;
  countryCode?: string;
  defaultCurrency?: AfricanCurrency;
  momoProvider: PaymentMethod;
  acceptedPaymentMethods?: PaymentMethod[];
  isVerified: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EscrowOrder {
  id: string;
  orderCode: string;
  sellerId: string;
  sellerOwnerUid: string;
  sellerBusinessName: string;
  countryCode?: string;
  acceptedPaymentMethods?: PaymentMethod[];
  itemTitle: string;
  itemAmountMinor: number;
  deliveryFeeMinor: number;
  platformFeeMinor: number;
  totalBuyerPaysMinor: number;
  sellerPayoutMinor: number;
  currency: AfricanCurrency;
  buyerUid?: string;
  buyerName?: string;
  buyerPhoneE164?: string;
  buyerMomoProvider?: PaymentMethod;
  deliveryPinHash?: string;
  deliveryPinSalt?: string;
  autoReleaseAt?: Timestamp;
  status: OrderStatus;
  disputeReason?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  completedAt?: Timestamp;
}

export interface PaymentLink {
  orderId: string;
  orderCode: string;
  sellerId: string;
  sellerOwnerUid: string;
  sellerBusinessName: string;
  countryCode?: string;
  sellerMomoProvider: PaymentMethod;
  acceptedPaymentMethods?: PaymentMethod[];
  itemTitle: string;
  itemAmountMinor: number;
  deliveryFeeMinor: number;
  platformFeeMinor: number;
  totalBuyerPaysMinor: number;
  currency: AfricanCurrency;
  status: OrderStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface OrderStatusHistoryEntry {
  id: string;
  orderId: string;
  fromStatus?: OrderStatus;
  toStatus: OrderStatus;
  actorType: ActorType;
  actorId: string;
  reason: string;
  createdAt: Timestamp;
}

export interface LedgerEntry {
  id: string;
  orderId: string;
  orderCode: string;
  sellerId: string;
  sellerOwnerUid: string;
  buyerUid: string;
  entryType: LedgerEntryType;
  status: LedgerEntryStatus;
  amountMinor: number;
  currency: AfricanCurrency;
  providerReference: string;
  notes: string;
  createdAt: Timestamp;
  settledAt?: Timestamp;
}

export interface WebhookEvent {
  id: string;
  ownerUid: string;
  provider: PaymentMethod;
  providerEventId: string;
  orderId: string;
  orderCode: string;
  eventType: WebhookEventType;
  payload: {
    transactionId: string;
    amountMinor: number;
    currency: AfricanCurrency;
    statusMessage: string;
  };
  processedAt: Timestamp;
  createdAt: Timestamp;
}

export function getCurrencyConfig(currency?: string): CurrencyConfig {
  if (currency && currency in AFRICAN_CURRENCIES) {
    return AFRICAN_CURRENCIES[currency as AfricanCurrency];
  }
  return AFRICAN_CURRENCIES.XAF;
}

export function majorToMinor(majorValue: number, currency: AfricanCurrency): number {
  const cfg = getCurrencyConfig(currency);
  const multiplier = cfg.decimals === 2 ? 100 : 1;
  return Math.round(majorValue * multiplier);
}

export function minorToMajor(minorValue: number, currency: AfricanCurrency): number {
  const cfg = getCurrencyConfig(currency);
  return cfg.decimals === 2 ? minorValue / 100 : minorValue;
}

export function formatMoney(amountMinor: number, currency: AfricanCurrency = 'XAF'): string {
  const cfg = getCurrencyConfig(currency);
  const value = minorToMajor(amountMinor, cfg.code);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: cfg.decimals,
    maximumFractionDigits: cfg.decimals,
  }).format(value);
  return `${formatted} ${cfg.code}`;
}

export function formatXaf(amountMinor: number): string {
  return formatMoney(amountMinor, 'XAF');
}

export function formatProviderLabel(provider: PaymentMethod): string {
  return PAYMENT_OFFER_MAP[provider]?.label || provider;
}

export function getCountryName(countryCode?: string): string {
  if (!countryCode) return 'Pan-African';
  return AFRICAN_MARKETS.find((m) => m.countryCode === countryCode)?.countryName || countryCode;
}

export function formatOrderStatusLabel(status: OrderStatus): string {
  const labels: Record<OrderStatus, string> = {
    CREATED: 'Created',
    PAYMENT_PENDING: 'Payment Pending',
    ESCROW_HELD: 'Escrow Held',
    IN_TRANSIT: 'In Transit',
    COMPLETED_RELEASED: 'Completed & Released',
    DISPUTED: 'Disputed',
    REFUNDED: 'Refunded',
    EXPIRED: 'Expired',
    PAYMENT_FAILED: 'Payment Failed',
  };
  return labels[status];
}

export function getStatusTextColor(status: OrderStatus): string {
  switch (status) {
    case 'COMPLETED_RELEASED':
      return 'text-emerald-700';
    case 'ESCROW_HELD':
      return 'text-teal-700';
    case 'IN_TRANSIT':
    case 'PAYMENT_PENDING':
      return 'text-amber-700';
    case 'DISPUTED':
    case 'PAYMENT_FAILED':
      return 'text-red-700';
    case 'REFUNDED':
    case 'EXPIRED':
    case 'CREATED':
    default:
      return 'text-slate-600';
  }
}
