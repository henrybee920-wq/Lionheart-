import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  generateDeliveryPin,
  generateId,
  generateOrderCode,
  generateSalt,
  hashDeliveryPin,
  verifyDeliveryPin,
} from './crypto';
import {
  ActorType,
  AfricanCurrency,
  DEFAULT_PAYMENT_OFFERS,
  EscrowOrder,
  formatMoney,
  OrderStatusHistoryEntry,
  PaymentLink,
  PaymentMethod,
  SellerProfile,
  VALIDATION_RULES,
  WebhookEvent,
  WebhookEventType,
} from './escrowTypes';
import { db, handleFirestoreError, OperationType } from './firebase';

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const email = user.email || `${user.uid}@users.cauriescrow.local`;
  const displayName = (user.displayName || email.split('@')[0] || 'Operator').slice(0, 100);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (existing.displayName !== displayName || existing.email !== email) {
        await updateDoc(ref, {
          displayName,
          email,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createSellerProfile(
  user: User,
  input: {
    fullName: string;
    businessName: string;
    countryCode: string;
    defaultCurrency: AfricanCurrency;
    phoneE164: string;
    momoProvider: PaymentMethod;
    acceptedPaymentMethods: PaymentMethod[];
    momoAccountNumber: string;
  }
): Promise<string> {
  const fullName = input.fullName.trim();
  const businessName = input.businessName.trim();
  const countryCode = input.countryCode.trim().toUpperCase();
  const phoneE164 = input.phoneE164.trim();
  const momoAccountNumber = input.momoAccountNumber.trim();
  const acceptedPaymentMethods = Array.from(
    new Set([input.momoProvider, ...input.acceptedPaymentMethods])
  ).slice(0, 10);

  if (
    fullName.length < VALIDATION_RULES.FULL_NAME_MIN ||
    fullName.length > VALIDATION_RULES.FULL_NAME_MAX
  ) {
    throw new Error('Full name must be between 2 and 100 characters.');
  }
  if (
    businessName.length < VALIDATION_RULES.BUSINESS_NAME_MIN ||
    businessName.length > VALIDATION_RULES.BUSINESS_NAME_MAX
  ) {
    throw new Error('Business name must be between 2 and 120 characters.');
  }
  if (!VALIDATION_RULES.COUNTRY_CODE_PATTERN.test(countryCode)) {
    throw new Error('Select a valid African country.');
  }
  if (!VALIDATION_RULES.PHONE_E164_PATTERN.test(phoneE164)) {
    throw new Error('Phone must be in E.164 format (e.g., +2348012345678, +254712345678, +237677412290).');
  }
  if (!VALIDATION_RULES.MOMO_ACCOUNT_PATTERN.test(momoAccountNumber)) {
    throw new Error('Payout wallet / bank account number must be 6–32 characters.');
  }
  if (acceptedPaymentMethods.length === 0) {
    throw new Error('Select at least one payment offer for buyers.');
  }

  const sellerId = generateId('sel');
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'sellers', sellerId), {
    id: sellerId,
    ownerUid: user.uid,
    fullName,
    businessName,
    countryCode,
    defaultCurrency: input.defaultCurrency,
    phoneE164,
    momoProvider: input.momoProvider,
    acceptedPaymentMethods,
    momoAccountNumber,
    isVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'seller_storefronts', sellerId), {
    sellerId,
    ownerUid: user.uid,
    businessName,
    countryCode,
    defaultCurrency: input.defaultCurrency,
    momoProvider: input.momoProvider,
    acceptedPaymentMethods,
    isVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
    return sellerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sellers/${sellerId}`);
  }
}

export async function createEscrowOrder(
  user: User,
  seller: SellerProfile,
  input: {
    itemTitle: string;
    currency: AfricanCurrency;
    itemAmountMinor: number;
    deliveryFeeMinor: number;
    platformFeeMinor: number;
    acceptedPaymentMethods?: PaymentMethod[];
    customOrderCode?: string;
  }
): Promise<{ orderId: string; orderCode: string }> {
  const itemTitle = input.itemTitle.trim();
  const itemAmountMinor = Math.round(input.itemAmountMinor);
  const deliveryFeeMinor = Math.round(input.deliveryFeeMinor);
  const platformFeeMinor = Math.round(input.platformFeeMinor);
  const countryCode = seller.countryCode || 'CM';
  const acceptedPaymentMethods =
    input.acceptedPaymentMethods && input.acceptedPaymentMethods.length > 0
      ? Array.from(new Set(input.acceptedPaymentMethods)).slice(0, 10)
      : seller.acceptedPaymentMethods && seller.acceptedPaymentMethods.length > 0
      ? seller.acceptedPaymentMethods
      : DEFAULT_PAYMENT_OFFERS;

  if (
    itemTitle.length < VALIDATION_RULES.ITEM_TITLE_MIN ||
    itemTitle.length > VALIDATION_RULES.ITEM_TITLE_MAX
  ) {
    throw new Error('Item title must be between 2 and 160 characters.');
  }
  if (!Number.isInteger(itemAmountMinor) || itemAmountMinor <= 0) {
    throw new Error('Item amount must be positive.');
  }
  if (!Number.isInteger(deliveryFeeMinor) || deliveryFeeMinor < 0) {
    throw new Error('Delivery fee cannot be negative.');
  }
  if (!Number.isInteger(platformFeeMinor) || platformFeeMinor < 0) {
    throw new Error('Platform fee cannot be negative.');
  }

  const totalBuyerPaysMinor = itemAmountMinor + deliveryFeeMinor + platformFeeMinor;
  const sellerPayoutMinor = itemAmountMinor + deliveryFeeMinor;

  const orderId = generateId('ord');
  const orderCode = input.customOrderCode || generateOrderCode();
  const historyId = generateId('hist');
  const now = serverTimestamp();

  const batch = writeBatch(db);

  batch.set(doc(db, 'orders', orderId), {
    id: orderId,
    orderCode,
    sellerId: seller.id,
    sellerOwnerUid: user.uid,
    sellerBusinessName: seller.businessName,
    countryCode,
    acceptedPaymentMethods,
    itemTitle,
    itemAmountMinor,
    deliveryFeeMinor,
    platformFeeMinor,
    totalBuyerPaysMinor,
    sellerPayoutMinor,
    currency: input.currency,
    status: 'CREATED',
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'payment_links', orderCode), {
    orderId,
    orderCode,
    sellerId: seller.id,
    sellerOwnerUid: user.uid,
    sellerBusinessName: seller.businessName,
    countryCode,
    sellerMomoProvider: seller.momoProvider,
    acceptedPaymentMethods,
    itemTitle,
    itemAmountMinor,
    deliveryFeeMinor,
    platformFeeMinor,
    totalBuyerPaysMinor,
    currency: input.currency,
    status: 'CREATED',
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'orders', orderId, 'status_history', historyId), {
    id: historyId,
    orderId,
    toStatus: 'CREATED',
    actorType: 'SELLER',
    actorId: user.uid,
    reason: `Created escrow payment link ${orderCode} (${input.currency}) with ${acceptedPaymentMethods.length} payment offers`,
    createdAt: now,
  });

  try {
    await batch.commit();
    return { orderId, orderCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function lookupPaymentLinkByCode(orderCode: string): Promise<PaymentLink | null> {
  const normalized = orderCode.trim().toUpperCase();
  if (!VALIDATION_RULES.ORDER_CODE_PATTERN.test(normalized)) {
    throw new Error('Order code must contain only uppercase letters, numbers, and hyphens.');
  }
  const path = `payment_links/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'payment_links', normalized));
    return snap.exists() ? (snap.data() as PaymentLink) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function initiateBuyerPayment(
  user: User,
  target: { orderId: string; orderCode: string; status: string },
  buyerInput: {
    buyerName: string;
    buyerPhoneE164: string;
    buyerMomoProvider: PaymentMethod;
    fixedPinForSandbox?: string;
  }
): Promise<{ plaintextPin: string }> {
  if (target.status !== 'CREATED') {
    throw new Error(`Order ${target.orderCode} is already in ${target.status} state.`);
  }
  const buyerName = buyerInput.buyerName.trim();
  const buyerPhoneE164 = buyerInput.buyerPhoneE164.trim();

  if (
    buyerName.length < VALIDATION_RULES.FULL_NAME_MIN ||
    buyerName.length > VALIDATION_RULES.FULL_NAME_MAX
  ) {
    throw new Error('Buyer name must be between 2 and 100 characters.');
  }
  if (!VALIDATION_RULES.PHONE_E164_PATTERN.test(buyerPhoneE164)) {
    throw new Error('Buyer phone must be in E.164 format (e.g., +234..., +254..., +237...).');
  }

  const plaintextPin = buyerInput.fixedPinForSandbox || generateDeliveryPin();
  const salt = generateSalt();
  const deliveryPinHash = await hashDeliveryPin(plaintextPin, salt);
  const historyId = generateId('hist');
  const now = serverTimestamp();

  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', target.orderId), {
    buyerUid: user.uid,
    buyerName,
    buyerPhoneE164,
    buyerMomoProvider: buyerInput.buyerMomoProvider,
    deliveryPinHash,
    deliveryPinSalt: salt,
    status: 'PAYMENT_PENDING',
    updatedAt: now,
  });

  batch.update(doc(db, 'payment_links', target.orderCode), {
    status: 'PAYMENT_PENDING',
    updatedAt: now,
  });

  batch.set(doc(db, 'orders', target.orderId, 'status_history', historyId), {
    id: historyId,
    orderId: target.orderId,
    fromStatus: 'CREATED',
    toStatus: 'PAYMENT_PENDING',
    actorType: 'BUYER',
    actorId: user.uid,
    reason: `Buyer selected payment rail ${buyerInput.buyerMomoProvider}`,
    createdAt: now,
  });

  try {
    await batch.commit();
    return { plaintextPin };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${target.orderId}`);
  }
}

export async function retryFailedPayment(
  user: User,
  order: EscrowOrder,
  provider: PaymentMethod
): Promise<void> {
  if (order.status !== 'PAYMENT_FAILED') {
    throw new Error('Only failed payments can be retried.');
  }
  const historyId = generateId('hist');
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', order.id), {
    status: 'PAYMENT_PENDING',
    buyerMomoProvider: provider,
    updatedAt: now,
  });

  batch.update(doc(db, 'payment_links', order.orderCode), {
    status: 'PAYMENT_PENDING',
    updatedAt: now,
  });

  batch.set(doc(db, 'orders', order.id, 'status_history', historyId), {
    id: historyId,
    orderId: order.id,
    fromStatus: 'PAYMENT_FAILED',
    toStatus: 'PAYMENT_PENDING',
    actorType: 'BUYER',
    actorId: user.uid,
    reason: `Buyer retried collection via ${provider}`,
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function processWebhookEvent(
  user: User,
  order: EscrowOrder,
  eventType: WebhookEventType,
  customProviderEventId?: string
): Promise<{ duplicate: boolean; eventId: string; message: string }> {
  const provider: PaymentMethod = order.buyerMomoProvider || 'MTN_MOMO';
  const rawEventId = (customProviderEventId || generateId('evt')).trim();
  if (!VALIDATION_RULES.ID_PATTERN.test(rawEventId)) {
    throw new Error('Provider event ID must match ^[a-zA-Z0-9_-]+$');
  }

  const eventDocId = `${provider}__${rawEventId}`;
  const eventRef = doc(db, 'webhook_events', eventDocId);

  try {
    const existing = await getDoc(eventRef);
    if (existing.exists()) {
      return {
        duplicate: true,
        eventId: eventDocId,
        message: `Idempotent skip: webhook event ${rawEventId} for ${provider} was already processed.`,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `webhook_events/${eventDocId}`);
  }

  if (!order.buyerUid) {
    throw new Error('Cannot process provider webhook before a buyer initiates payment.');
  }

  const now = serverTimestamp();
  const batch = writeBatch(db);
  const transactionId = generateId('gw_tx');

  if (eventType === 'COLLECTION_SUCCEEDED') {
    if (order.status !== 'PAYMENT_PENDING') {
      throw new Error(`COLLECTION_SUCCEEDED requires PAYMENT_PENDING status (currently ${order.status}).`);
    }
    const historyId = generateId('hist');
    const ledgerId = generateId('led');

    batch.update(doc(db, 'orders', order.id), {
      status: 'ESCROW_HELD',
      updatedAt: now,
    });
    batch.update(doc(db, 'payment_links', order.orderCode), {
      status: 'ESCROW_HELD',
      updatedAt: now,
    });
    batch.set(doc(db, 'orders', order.id, 'status_history', historyId), {
      id: historyId,
      orderId: order.id,
      fromStatus: 'PAYMENT_PENDING',
      toStatus: 'ESCROW_HELD',
      actorType: 'SYSTEM',
      actorId: `${provider}:${rawEventId}`,
      reason: `Collection confirmed via ${provider} webhook (${transactionId})`,
      createdAt: now,
    });
    batch.set(doc(db, 'ledger_entries', ledgerId), {
      id: ledgerId,
      orderId: order.id,
      orderCode: order.orderCode,
      sellerId: order.sellerId,
      sellerOwnerUid: order.sellerOwnerUid,
      buyerUid: order.buyerUid,
      entryType: 'ESCROW_HOLD',
      status: 'SETTLED',
      amountMinor: order.totalBuyerPaysMinor,
      currency: order.currency,
      providerReference: transactionId,
      notes: `Buyer funds (${formatMoney(order.totalBuyerPaysMinor, order.currency)}) locked in escrow via ${provider}`,
      createdAt: now,
      settledAt: now,
    });
    batch.set(eventRef, {
      id: eventDocId,
      ownerUid: user.uid,
      provider,
      providerEventId: rawEventId,
      orderId: order.id,
      orderCode: order.orderCode,
      eventType,
      payload: {
        transactionId,
        amountMinor: order.totalBuyerPaysMinor,
        currency: order.currency,
        statusMessage: `Collection settled into escrow vault via ${provider}`,
      },
      processedAt: now,
      createdAt: now,
    });
  } else if (eventType === 'COLLECTION_FAILED') {
    if (order.status !== 'PAYMENT_PENDING') {
      throw new Error(`COLLECTION_FAILED requires PAYMENT_PENDING status (currently ${order.status}).`);
    }
    const historyId = generateId('hist');

    batch.update(doc(db, 'orders', order.id), {
      status: 'PAYMENT_FAILED',
      updatedAt: now,
    });
    batch.update(doc(db, 'payment_links', order.orderCode), {
      status: 'PAYMENT_FAILED',
      updatedAt: now,
    });
    batch.set(doc(db, 'orders', order.id, 'status_history', historyId), {
      id: historyId,
      orderId: order.id,
      fromStatus: 'PAYMENT_PENDING',
      toStatus: 'PAYMENT_FAILED',
      actorType: 'SYSTEM',
      actorId: `${provider}:${rawEventId}`,
      reason: `Collection failed or timed out at ${provider}`,
      createdAt: now,
    });
    batch.set(eventRef, {
      id: eventDocId,
      ownerUid: user.uid,
      provider,
      providerEventId: rawEventId,
      orderId: order.id,
      orderCode: order.orderCode,
      eventType,
      payload: {
        transactionId,
        amountMinor: order.totalBuyerPaysMinor,
        currency: order.currency,
        statusMessage: 'Subscriber declined or authorization expired',
      },
      processedAt: now,
      createdAt: now,
    });
  } else if (eventType === 'DISBURSEMENT_SETTLED') {
    const scopeField = user.uid === order.sellerOwnerUid ? 'sellerOwnerUid' : 'buyerUid';
    const scopeValue = user.uid === order.sellerOwnerUid ? order.sellerOwnerUid : order.buyerUid;
    const q = query(
      collection(db, 'ledger_entries'),
      where('orderId', '==', order.id),
      where(scopeField, '==', scopeValue),
      limit(20)
    );
    const snap = await getDocs(q);
    const pendingPayouts = snap.docs.filter(
      (d) =>
        d.data().status === 'PENDING' &&
        (d.data().entryType === 'SELLER_PAYOUT' || d.data().entryType === 'PLATFORM_FEE')
    );
    if (pendingPayouts.length === 0) {
      throw new Error('No PENDING seller payout ledger entries found for this order.');
    }
    for (const d of pendingPayouts) {
      batch.update(d.ref, {
        status: 'SETTLED',
        providerReference: transactionId,
        settledAt: now,
      });
    }
    batch.set(eventRef, {
      id: eventDocId,
      ownerUid: user.uid,
      provider,
      providerEventId: rawEventId,
      orderId: order.id,
      orderCode: order.orderCode,
      eventType,
      payload: {
        transactionId,
        amountMinor: order.sellerPayoutMinor,
        currency: order.currency,
        statusMessage: 'Seller disbursement settled',
      },
      processedAt: now,
      createdAt: now,
    });
  } else if (eventType === 'REFUND_SETTLED') {
    const scopeField = user.uid === order.sellerOwnerUid ? 'sellerOwnerUid' : 'buyerUid';
    const scopeValue = user.uid === order.sellerOwnerUid ? order.sellerOwnerUid : order.buyerUid;
    const q = query(
      collection(db, 'ledger_entries'),
      where('orderId', '==', order.id),
      where(scopeField, '==', scopeValue),
      limit(20)
    );
    const snap = await getDocs(q);
    const pendingRefunds = snap.docs.filter(
      (d) => d.data().status === 'PENDING' && d.data().entryType === 'BUYER_REFUND'
    );
    if (pendingRefunds.length === 0) {
      throw new Error('No PENDING buyer refund ledger entries found for this order.');
    }
    for (const d of pendingRefunds) {
      batch.update(d.ref, {
        status: 'SETTLED',
        providerReference: transactionId,
        settledAt: now,
      });
    }
    batch.set(eventRef, {
      id: eventDocId,
      ownerUid: user.uid,
      provider,
      providerEventId: rawEventId,
      orderId: order.id,
      orderCode: order.orderCode,
      eventType,
      payload: {
        transactionId,
        amountMinor: order.totalBuyerPaysMinor,
        currency: order.currency,
        statusMessage: 'Buyer refund settled',
      },
      processedAt: now,
      createdAt: now,
    });
  }

  try {
    await batch.commit();
    return {
      duplicate: false,
      eventId: eventDocId,
      message: `Webhook ${rawEventId} (${eventType}) processed atomically.`,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `webhook_events/${eventDocId}`);
  }
}

export async function dispatchOrder(user: User, order: EscrowOrder): Promise<void> {
  if (order.status !== 'ESCROW_HELD') {
    throw new Error('Order must be in ESCROW_HELD status before dispatching.');
  }

  const autoReleaseAt = Timestamp.fromMillis(Date.now() + 72 * 60 * 60 * 1000);
  const historyId = generateId('hist');
  const now = serverTimestamp();

  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    status: 'IN_TRANSIT',
    autoReleaseAt,
    updatedAt: now,
  });
  batch.update(doc(db, 'payment_links', order.orderCode), {
    status: 'IN_TRANSIT',
    updatedAt: now,
  });
  batch.set(doc(db, 'orders', order.id, 'status_history', historyId), {
    id: historyId,
    orderId: order.id,
    fromStatus: 'ESCROW_HELD',
    toStatus: 'IN_TRANSIT',
    actorType: 'SELLER',
    actorId: user.uid,
    reason: 'Package handed to courier; 72-hour auto-release window started',
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function verifyPinAndReleaseEscrow(
  user: User,
  order: EscrowOrder,
  pinAttempt: string,
  actorType: ActorType = 'RIDER'
): Promise<void> {
  if (order.status !== 'IN_TRANSIT') {
    throw new Error('Delivery PIN verification is only allowed for IN_TRANSIT orders.');
  }
  if (!order.deliveryPinHash || !order.deliveryPinSalt || !order.buyerUid) {
    throw new Error('Order is missing delivery PIN security metadata.');
  }
  if (!VALIDATION_RULES.PIN_PATTERN.test(pinAttempt.trim())) {
    throw new Error('Delivery PIN must be 4–6 digits.');
  }

  const isMatch = await verifyDeliveryPin(
    pinAttempt.trim(),
    order.deliveryPinSalt,
    order.deliveryPinHash
  );
  if (!isMatch) {
    throw new Error('Incorrect delivery PIN. Escrow funds remain locked.');
  }

  const historyId = generateId('hist');
  const payoutId = generateId('led');
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', order.id), {
    status: 'COMPLETED_RELEASED',
    completedAt: now,
    updatedAt: now,
  });
  batch.update(doc(db, 'payment_links', order.orderCode), {
    status: 'COMPLETED_RELEASED',
    updatedAt: now,
  });
  batch.set(doc(db, 'orders', order.id, 'status_history', historyId), {
    id: historyId,
    orderId: order.id,
    fromStatus: 'IN_TRANSIT',
    toStatus: 'COMPLETED_RELEASED',
    actorType,
    actorId: user.uid,
    reason: 'Delivery PIN verified; escrow released for seller payout',
    createdAt: now,
  });
  batch.set(doc(db, 'ledger_entries', payoutId), {
    id: payoutId,
    orderId: order.id,
    orderCode: order.orderCode,
    sellerId: order.sellerId,
    sellerOwnerUid: order.sellerOwnerUid,
    buyerUid: order.buyerUid,
    entryType: 'SELLER_PAYOUT',
    status: 'PENDING',
    amountMinor: order.sellerPayoutMinor,
    currency: order.currency,
    providerReference: generateId('disb'),
    notes: `Seller payout queued upon PIN verification (${order.orderCode})`,
    createdAt: now,
  });

  if (order.platformFeeMinor > 0) {
    const feeId = generateId('led');
    batch.set(doc(db, 'ledger_entries', feeId), {
      id: feeId,
      orderId: order.id,
      orderCode: order.orderCode,
      sellerId: order.sellerId,
      sellerOwnerUid: order.sellerOwnerUid,
      buyerUid: order.buyerUid,
      entryType: 'PLATFORM_FEE',
      status: 'SETTLED',
      amountMinor: order.platformFeeMinor,
      currency: order.currency,
      providerReference: generateId('fee'),
      notes: `Platform escrow fee settled (${order.orderCode})`,
      createdAt: now,
      settledAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function openOrderDispute(
  user: User,
  order: EscrowOrder,
  reason: string,
  actorType: ActorType = 'BUYER'
): Promise<void> {
  if (order.status !== 'ESCROW_HELD' && order.status !== 'IN_TRANSIT') {
    throw new Error('Disputes can only be opened on ESCROW_HELD or IN_TRANSIT orders.');
  }
  const trimmed = reason.trim();
  if (
    trimmed.length < VALIDATION_RULES.DISPUTE_REASON_MIN ||
    trimmed.length > VALIDATION_RULES.DISPUTE_REASON_MAX
  ) {
    throw new Error('Dispute reason must be between 4 and 500 characters.');
  }

  const historyId = generateId('hist');
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', order.id), {
    status: 'DISPUTED',
    disputeReason: trimmed,
    updatedAt: now,
  });
  batch.update(doc(db, 'payment_links', order.orderCode), {
    status: 'DISPUTED',
    updatedAt: now,
  });
  batch.set(doc(db, 'orders', order.id, 'status_history', historyId), {
    id: historyId,
    orderId: order.id,
    fromStatus: order.status,
    toStatus: 'DISPUTED',
    actorType,
    actorId: user.uid,
    reason: trimmed.slice(0, 300),
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function resolveDisputeRefund(
  user: User,
  order: EscrowOrder,
  resolutionNote: string
): Promise<void> {
  if (order.status !== 'DISPUTED' || !order.buyerUid) {
    throw new Error('Only DISPUTED orders with a buyer can be refunded.');
  }

  const historyId = generateId('hist');
  const refundId = generateId('led');
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', order.id), {
    status: 'REFUNDED',
    completedAt: now,
    updatedAt: now,
  });
  batch.update(doc(db, 'payment_links', order.orderCode), {
    status: 'REFUNDED',
    updatedAt: now,
  });
  batch.set(doc(db, 'orders', order.id, 'status_history', historyId), {
    id: historyId,
    orderId: order.id,
    fromStatus: 'DISPUTED',
    toStatus: 'REFUNDED',
    actorType: 'SELLER',
    actorId: user.uid,
    reason: resolutionNote.trim() || 'Full refund issued to buyer',
    createdAt: now,
  });
  batch.set(doc(db, 'ledger_entries', refundId), {
    id: refundId,
    orderId: order.id,
    orderCode: order.orderCode,
    sellerId: order.sellerId,
    sellerOwnerUid: order.sellerOwnerUid,
    buyerUid: order.buyerUid,
    entryType: 'BUYER_REFUND',
    status: 'PENDING',
    amountMinor: order.totalBuyerPaysMinor,
    currency: order.currency,
    providerReference: generateId('ref'),
    notes: `Full buyer refund queued (${order.orderCode})`,
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function expireUnpaidOrder(user: User, order: EscrowOrder): Promise<void> {
  if (order.status !== 'CREATED' && order.status !== 'PAYMENT_PENDING') {
    throw new Error('Only CREATED or PAYMENT_PENDING orders can be expired.');
  }
  const historyId = generateId('hist');
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', order.id), {
    status: 'EXPIRED',
    updatedAt: now,
  });
  batch.update(doc(db, 'payment_links', order.orderCode), {
    status: 'EXPIRED',
    updatedAt: now,
  });
  batch.set(doc(db, 'orders', order.id, 'status_history', historyId), {
    id: historyId,
    orderId: order.id,
    fromStatus: order.status,
    toStatus: 'EXPIRED',
    actorType: 'SELLER',
    actorId: user.uid,
    reason: 'Payment link expired by seller',
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function fetchOrderStatusHistory(orderId: string): Promise<OrderStatusHistoryEntry[]> {
  const path = `orders/${orderId}/status_history`;
  try {
    const q = query(
      collection(db, 'orders', orderId, 'status_history'),
      orderBy('createdAt', 'asc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as OrderStatusHistoryEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function seedSandboxWorkspace(
  user: User
): Promise<{ transitPin: string; orderCodes: string[]; pins: Record<string, string> }> {
  // Seller 1: Nigeria (NGN) accepting Bank Transfer, Card, USSD & MoMo
  const ngSellerId = await createSellerProfile(user, {
    fullName: 'Chidi Okafor',
    businessName: 'Lagos Gadget Hub Ltd',
    countryCode: 'NG',
    defaultCurrency: 'NGN',
    phoneE164: '+2348035551122',
    momoProvider: 'BANK_TRANSFER',
    acceptedPaymentMethods: ['BANK_TRANSFER', 'CARD_VISA_MASTERCARD', 'USSD_BANK', 'MTN_MOMO'],
    momoAccountNumber: '0123456789',
  });
  const ngSellerSnap = await getDoc(doc(db, 'sellers', ngSellerId));
  const ngSeller = ngSellerSnap.data() as SellerProfile;

  // Seller 2: Kenya (KES) accepting M-Pesa, Airtel Money & Card
  const keSellerId = await createSellerProfile(user, {
    fullName: 'Amina Wanjiku',
    businessName: 'Nairobi Studio Electronics',
    countryCode: 'KE',
    defaultCurrency: 'KES',
    phoneE164: '+254712345678',
    momoProvider: 'MPESA',
    acceptedPaymentMethods: ['MPESA', 'AIRTEL_MONEY', 'CARD_VISA_MASTERCARD', 'BANK_TRANSFER'],
    momoAccountNumber: '254712345678',
  });
  const keSellerSnap = await getDoc(doc(db, 'sellers', keSellerId));
  const keSeller = keSellerSnap.data() as SellerProfile;

  // Order 1 (Nigeria, CREATED): Ready for multi-offer Buyer Checkout
  const ord1 = await createEscrowOrder(user, ngSeller, {
    itemTitle: 'Apple AirPods Pro (2nd Gen, USB-C)',
    currency: 'NGN',
    itemAmountMinor: 32500000, // 325,000.00 NGN
    deliveryFeeMinor: 450000,  // 4,500.00 NGN
    platformFeeMinor: 500000,  // 5,000.00 NGN
    acceptedPaymentMethods: ['BANK_TRANSFER', 'CARD_VISA_MASTERCARD', 'USSD_BANK', 'MTN_MOMO'],
  });

  // Order 2 (Kenya, ESCROW_HELD via M-Pesa): Ready to dispatch
  const heldPin = '7314';
  const ord2 = await createEscrowOrder(user, keSeller, {
    itemTitle: 'DJI Osmo Mobile 6 Gimbal Stabilizer',
    currency: 'KES',
    itemAmountMinor: 1950000, // 19,500.00 KES
    deliveryFeeMinor: 45000,  // 450.00 KES
    platformFeeMinor: 35000,  // 350.00 KES
    acceptedPaymentMethods: ['MPESA', 'AIRTEL_MONEY', 'CARD_VISA_MASTERCARD'],
  });
  await initiateBuyerPayment(
    user,
    { orderId: ord2.orderId, orderCode: ord2.orderCode, status: 'CREATED' },
    {
      buyerName: 'Brian Kiprop',
      buyerPhoneE164: '+254722889900',
      buyerMomoProvider: 'MPESA',
      fixedPinForSandbox: heldPin,
    }
  );
  const ord2Snap = await getDoc(doc(db, 'orders', ord2.orderId));
  await processWebhookEvent(user, ord2Snap.data() as EscrowOrder, 'COLLECTION_SUCCEEDED');

  // Order 3 (Côte d'Ivoire / West Africa XOF via Wave, IN_TRANSIT with PIN 4829)
  const ciSellerId = await createSellerProfile(user, {
    fullName: 'Kouadio Yao',
    businessName: 'Abidjan Mode & Tech',
    countryCode: 'CI',
    defaultCurrency: 'XOF',
    phoneE164: '+2250708112233',
    momoProvider: 'WAVE',
    acceptedPaymentMethods: ['WAVE', 'ORANGE_MONEY', 'MTN_MOMO', 'MOOV_MONEY', 'CARD_VISA_MASTERCARD'],
    momoAccountNumber: '0708112233',
  });
  const ciSellerSnap = await getDoc(doc(db, 'sellers', ciSellerId));
  const ciSeller = ciSellerSnap.data() as SellerProfile;

  const transitPin = '4829';
  const ord3 = await createEscrowOrder(user, ciSeller, {
    itemTitle: 'MacBook Air M2 Charger + USB-C Hub',
    currency: 'XOF',
    itemAmountMinor: 48000,
    deliveryFeeMinor: 1500,
    platformFeeMinor: 1000,
    acceptedPaymentMethods: ['WAVE', 'ORANGE_MONEY', 'MTN_MOMO', 'CARD_VISA_MASTERCARD'],
  });
  await initiateBuyerPayment(
    user,
    { orderId: ord3.orderId, orderCode: ord3.orderCode, status: 'CREATED' },
    {
      buyerName: 'Fatou Diallo',
      buyerPhoneE164: '+221771234567',
      buyerMomoProvider: 'WAVE',
      fixedPinForSandbox: transitPin,
    }
  );
  let ord3Snap = await getDoc(doc(db, 'orders', ord3.orderId));
  await processWebhookEvent(user, ord3Snap.data() as EscrowOrder, 'COLLECTION_SUCCEEDED');
  ord3Snap = await getDoc(doc(db, 'orders', ord3.orderId));
  await dispatchOrder(user, ord3Snap.data() as EscrowOrder);

  return {
    transitPin,
    orderCodes: [ord1.orderCode, ord2.orderCode, ord3.orderCode],
    pins: {
      [ord2.orderId]: heldPin,
      [ord3.orderId]: transitPin,
    },
  };
}

export type { WebhookEvent };
