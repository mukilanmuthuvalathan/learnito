import { RAZORPAY_PREMIUM_LINK } from './routes.js';

export const FREE_MONTHLY_NOTE_LIMIT = 10;
const PREMIUM_DAYS_MS = 28 * 24 * 60 * 60 * 1000;
const RAZORPAY_PAYMENT_ID_REGEX = /^pay_[A-Za-z0-9]{10,40}$/;

const DEVICE_KEY = 'learnito_device_id';
const USAGE_KEY = 'learnito_usage';
const PREMIUM_KEY = 'learnito_premium';
const ADMIN_CODES_KEY = 'learnito_admin_codes';
const PREMIUM_DEVICES_KEY = 'learnito_premium_devices';
const EMAIL_SUBSCRIPTIONS_KEY = 'learnito_email_subscriptions';
const CURRENT_AUTH_EMAIL_KEY = 'learnito_active_auth_email';
const PENDING_RAZORPAY_KEY = 'learnito_pending_razorpay';
const PENDING_VERIFICATION_KEY = 'learnito_pending_payment_verification';

const DEVICE_CODE_PREFIX = 'LA';

let inMemoryAuthEmail = '';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isValidRazorpayPaymentId(paymentId) {
  return RAZORPAY_PAYMENT_ID_REGEX.test(String(paymentId || '').trim());
}

export function isVerifiedPaymentId(paymentId = '', paymentMethod = 'razorpay') {
  const cleanId = String(paymentId || '').trim();
  const method = String(paymentMethod || '').trim().toLowerCase();
  if (!cleanId) return false;
  if (RAZORPAY_PAYMENT_ID_REGEX.test(cleanId)) return true;
  if (/^admin_[a-zA-Z0-9]{4,40}$/.test(cleanId)) return true;
  if (method === 'whatsapp' && /^LA-[a-zA-Z0-9]{6,24}$/i.test(cleanId)) return true;
  return false;
}

export function setCurrentAuthEmail(email) {
  const normalized = normalizeEmail(email);
  inMemoryAuthEmail = normalized;
  if (typeof localStorage !== 'undefined') {
    if (normalized) {
      localStorage.setItem(CURRENT_AUTH_EMAIL_KEY, normalized);
    } else {
      localStorage.removeItem(CURRENT_AUTH_EMAIL_KEY);
    }
  }
  notifyPremiumUpdated();
}

export function getCurrentAuthEmail() {
  if (inMemoryAuthEmail) return inMemoryAuthEmail;
  if (typeof localStorage !== 'undefined') {
    return normalizeEmail(localStorage.getItem(CURRENT_AUTH_EMAIL_KEY));
  }
  return '';
}

function notifyPremiumUpdated() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event('learnito-premium-updated'));
  }
}

export function getOrCreateDeviceId() {
  let saved = localStorage.getItem(DEVICE_KEY);

  if (!saved) {
    saved = createDeviceId();
    localStorage.setItem(DEVICE_KEY, saved);
  }

  return saved;
}

export function getEmailSubscriptions() {
  try {
    const raw = JSON.parse(localStorage.getItem(EMAIL_SUBSCRIPTIONS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveEmailSubscriptions(subscriptions) {
  localStorage.setItem(EMAIL_SUBSCRIPTIONS_KEY, JSON.stringify(subscriptions));
}

export function getEmailSubscription(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  const subs = getEmailSubscriptions();
  return subs.find((item) => normalizeEmail(item.email) === normalized) || null;
}

function hasVerifiedEntitlement(sub) {
  if (!isPremiumActive(sub)) return false;
  if (sub.entitlementToken && isValidRazorpayPaymentId(sub.paymentId)) return true;
  if (sub.cloudApproved === true && isVerifiedPaymentId(sub.paymentId, sub.paymentMethod)) return true;
  if (sub.adminGrantedCode === true && isVerifiedPaymentId(sub.paymentId, 'whatsapp')) return true;
  return false;
}

function hasVerifiedLocalDeviceEntitlement(entry, expectedDeviceId = '') {
  if (!isPremiumActive(entry)) return false;
  if (
    expectedDeviceId &&
    entry.activeDeviceId &&
    entry.activeDeviceId !== expectedDeviceId
  ) {
    return false;
  }
  if (
    expectedDeviceId &&
    entry.deviceId &&
    entry.deviceId !== expectedDeviceId
  ) {
    return false;
  }
  if (entry.entitlementToken && isValidRazorpayPaymentId(entry.paymentId)) return true;
  if (entry.cloudApproved === true && isVerifiedPaymentId(entry.paymentId, entry.paymentMethod)) {
    return true;
  }
  if (entry.adminGrantedCode === true && isVerifiedPaymentId(entry.paymentId, 'whatsapp')) {
    return true;
  }
  return false;
}

function purgeUnverifiedLocalPremiumState() {
  if (typeof localStorage === 'undefined') return;
  const subs = getEmailSubscriptions();
  const validSubs = subs.filter((item) => hasVerifiedEntitlement(item));
  if (validSubs.length !== subs.length) {
    saveEmailSubscriptions(validSubs);
  }

  const localPremium = readPremium();
  if (localPremium?.active && !hasVerifiedLocalDeviceEntitlement(localPremium)) {
    localStorage.removeItem(PREMIUM_KEY);
  }

  const devices = getPremiumDevices();
  const validDevices = devices.filter((d) => hasVerifiedLocalDeviceEntitlement(d));
  if (validDevices.length !== devices.length) {
    localStorage.setItem(PREMIUM_DEVICES_KEY, JSON.stringify(validDevices));
  }
}

export function savePendingPaymentSubmission({ email = '', paymentId = '', deviceId = '' } = {}) {
  const normalized = normalizeEmail(email || getCurrentAuthEmail());
  const cleanPaymentId = String(paymentId || '').trim();
  if (!isValidRazorpayPaymentId(cleanPaymentId)) return null;

  const entry = {
    email: normalized,
    paymentId: cleanPaymentId,
    deviceId: String(deviceId || getOrCreateDeviceId()).trim(),
    submittedAt: new Date().toISOString()
  };

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(PENDING_VERIFICATION_KEY, JSON.stringify(entry));
  }
  notifyPremiumUpdated();
  return entry;
}

export function getPendingPaymentSubmission() {
  if (typeof localStorage === 'undefined') return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_VERIFICATION_KEY) || 'null');
    if (!parsed || !isValidRazorpayPaymentId(parsed.paymentId)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingPaymentSubmission() {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(PENDING_VERIFICATION_KEY);
  }
  notifyPremiumUpdated();
}

export function getUsageStatus(overrideEmail) {
  deactivateExpiredPremium();
  purgeUnverifiedLocalPremiumState();
  const usage = resetMonthlyUsageIfNeeded();
  const currentDeviceId = getOrCreateDeviceId();
  const activeEmail =
    overrideEmail !== undefined ? normalizeEmail(overrideEmail) : getCurrentAuthEmail();

  // 1. Check verified Payment/Entitlement directly on THIS device (works independently of login!)
  const localPremium = readPremium();
  const devicePremium = getPremiumDevice(currentDeviceId);
  const directDeviceSub = hasVerifiedLocalDeviceEntitlement(localPremium, currentDeviceId)
    ? localPremium
    : hasVerifiedLocalDeviceEntitlement(devicePremium, currentDeviceId)
      ? devicePremium
      : null;

  if (directDeviceSub) {
    return {
      count: usage.count,
      limit: FREE_MONTHLY_NOTE_LIMIT,
      month: currentMonthKey(),
      premiumActive: true,
      deviceConflict: false,
      boundEmail: directDeviceSub.ownerEmail || activeEmail || null,
      boundDeviceId: currentDeviceId,
      paymentMethod: directDeviceSub.paymentMethod || 'razorpay',
      paymentId: directDeviceSub.paymentId || '',
      entitlementToken: directDeviceSub.entitlementToken || '',
      uid: directDeviceSub.uid || '',
      remaining: null
    };
  }

  // 2. Check cloud/admin-approved email subscription if user is logged in
  const allEmailSubs = getEmailSubscriptions();
  const activeEmailSub = activeEmail
    ? allEmailSubs.find(
        (item) => normalizeEmail(item.email) === activeEmail && hasVerifiedEntitlement(item)
      )
    : null;

  if (
    activeEmailSub &&
    activeEmailSub.activeDeviceId &&
    activeEmailSub.activeDeviceId !== currentDeviceId
  ) {
    const month = currentMonthKey();
    const count = usage.count;
    return {
      count,
      limit: FREE_MONTHLY_NOTE_LIMIT,
      month,
      premiumActive: false,
      deviceConflict: true,
      boundEmail: activeEmailSub.email,
      boundDeviceId: activeEmailSub.activeDeviceId,
      paymentMethod: activeEmailSub.paymentMethod || 'razorpay',
      remaining: Math.max(0, FREE_MONTHLY_NOTE_LIMIT - count)
    };
  }

  if (activeEmailSub && activeEmailSub.activeDeviceId === currentDeviceId) {
    const month = currentMonthKey();
    return {
      count: usage.count,
      limit: FREE_MONTHLY_NOTE_LIMIT,
      month,
      premiumActive: true,
      deviceConflict: false,
      boundEmail: activeEmailSub.email,
      boundDeviceId: currentDeviceId,
      paymentMethod: activeEmailSub.paymentMethod || 'razorpay',
      paymentId: activeEmailSub.paymentId || '',
      entitlementToken: activeEmailSub.entitlementToken || '',
      uid: activeEmailSub.uid || '',
      remaining: null
    };
  }

  const month = currentMonthKey();
  const count = usage.count;
  const pendingSubmission = getPendingPaymentSubmission();

  return {
    count,
    limit: FREE_MONTHLY_NOTE_LIMIT,
    month,
    premiumActive: false,
    deviceConflict: false,
    boundEmail: activeEmail || null,
    boundDeviceId: null,
    paymentMethod: null,
    pendingVerification: pendingSubmission || null,
    remaining: Math.max(0, FREE_MONTHLY_NOTE_LIMIT - count)
  };
}

export function incrementUsage() {
  const status = getUsageStatus();
  localStorage.setItem(USAGE_KEY, JSON.stringify({ month: status.month, count: status.count + 1 }));
  return getUsageStatus();
}

export function buildRazorpayCheckoutUrl(email = '', returnUrl = '') {
  const normalized = normalizeEmail(email);
  const params = new URLSearchParams();
  if (normalized) {
    params.set('email', normalized);
  }
  const cleanReturnUrl = String(returnUrl || '').trim();
  if (cleanReturnUrl && /^https?:\/\//i.test(cleanReturnUrl)) {
    params.set('redirect_url', cleanReturnUrl);
    params.set('callback_url', cleanReturnUrl);
  }
  const query = params.toString();
  if (!query) return RAZORPAY_PREMIUM_LINK;
  const separator = RAZORPAY_PREMIUM_LINK.includes('?') ? '&' : '?';
  return `${RAZORPAY_PREMIUM_LINK}${separator}${query}`;
}

export function startRazorpayCheckout({ returnView = 'app' } = {}) {
  const currentDeviceId = getOrCreateDeviceId();
  const pending = {
    deviceId: currentDeviceId,
    returnView: returnView === 'chat' ? 'chat' : 'app',
    startedAt: Date.now()
  };

  localStorage.setItem(PENDING_RAZORPAY_KEY, JSON.stringify(pending));

  return {
    ok: true,
    checkoutUrl: buildRazorpayCheckoutUrl(''),
    pending
  };
}

export function getPendingRazorpayCheckout() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_RAZORPAY_KEY) || 'null');
    if (!parsed || !parsed.deviceId) return null;
    if (parsed.startedAt && Date.now() - Number(parsed.startedAt) > 2 * 60 * 60 * 1000) {
      localStorage.removeItem(PENDING_RAZORPAY_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingRazorpayCheckout() {
  localStorage.removeItem(PENDING_RAZORPAY_KEY);
}

export function activateRazorpayPremium({
  email = '',
  uid = '',
  paymentId = '',
  deviceId = '',
  entitlementToken = '',
  expiresAt = 0,
  expiresAtIso = '',
  cloudApproved = false
} = {}) {
  deactivateExpiredPremium();
  const normalizedEmail = normalizeEmail(email);
  const cleanPaymentId = String(paymentId || '').trim().slice(0, 128);
  const cleanToken = String(entitlementToken || '').trim();

  if (!isValidRazorpayPaymentId(cleanPaymentId) && !cloudApproved) {
    return {
      ok: false,
      error:
        'A valid Razorpay Payment ID (starts with pay_) is required before Premium can be activated.'
    };
  }

  if (!cleanToken && !cloudApproved) {
    return {
      ok: false,
      error: 'Payment verification from the server is required before activating Premium.'
    };
  }

  const targetDeviceId = String(deviceId || getOrCreateDeviceId()).trim();
  const now = Date.now();
  const resolvedExpiresAt =
    Number(expiresAt) > now
      ? Number(expiresAt)
      : expiresAtIso && !Number.isNaN(Date.parse(expiresAtIso))
        ? Date.parse(expiresAtIso)
        : now + PREMIUM_DAYS_MS;

  const deviceSub = {
    active: true,
    expiresAt: resolvedExpiresAt,
    expiresAtIso: new Date(resolvedExpiresAt).toISOString(),
    ownerEmail: normalizedEmail,
    uid: String(uid || '').trim(),
    activeDeviceId: targetDeviceId,
    paymentMethod: 'razorpay',
    paymentId: cleanPaymentId,
    entitlementToken: cleanToken,
    cloudApproved: Boolean(cloudApproved),
    activatedAt: new Date(now).toISOString()
  };

  localStorage.setItem(PREMIUM_KEY, JSON.stringify(deviceSub));
  upsertPremiumDevice(
    targetDeviceId,
    true,
    resolvedExpiresAt,
    normalizedEmail,
    false,
    cleanPaymentId,
    'razorpay',
    cleanToken,
    Boolean(cloudApproved)
  );
  clearPendingRazorpayCheckout();
  clearPendingPaymentSubmission();
  notifyPremiumUpdated();

  return {
    ok: true,
    subscription: deviceSub
  };
}

export async function verifyAndActivateRazorpayPayment({
  paymentId = '',
  paymentLinkId = '',
  paymentLinkReferenceId = '',
  paymentLinkStatus = '',
  signature = ''
} = {}) {
  const cleanPaymentId = String(paymentId || '').trim();
  if (!isValidRazorpayPaymentId(cleanPaymentId)) {
    return {
      ok: false,
      error:
        'Please enter a valid Razorpay Payment ID (starts with pay_, found in your Razorpay payment confirmation).'
    };
  }

  const deviceId = getOrCreateDeviceId();

  let response;
  let payload = {};
  try {
    response = await fetch('/api/verify-razorpay-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentId: cleanPaymentId,
        deviceId,
        paymentLinkId,
        paymentLinkReferenceId,
        paymentLinkStatus,
        signature
      })
    });
    payload = await response.json().catch(() => ({}));
  } catch {
    return {
      ok: false,
      error: 'Could not reach payment verification server. Please check your connection and try again.'
    };
  }

  if (response.ok && payload?.verified && payload?.entitlementToken) {
    return activateRazorpayPremium({
      paymentId: payload.paymentId || cleanPaymentId,
      deviceId,
      entitlementToken: payload.entitlementToken,
      expiresAt: payload.expiresAt,
      expiresAtIso: payload.expiresAtIso
    });
  }

  if (payload?.pendingVerification) {
    savePendingPaymentSubmission({
      paymentId: cleanPaymentId,
      deviceId
    });
    clearPendingRazorpayCheckout();
    return {
      ok: false,
      pendingVerification: true,
      paymentId: cleanPaymentId,
      message:
        payload.message ||
        `Payment ID ${cleanPaymentId} submitted for verification. Premium activates once your payment is confirmed.`
    };
  }

  return {
    ok: false,
    error:
      payload?.error ||
      'Payment could not be verified yet. Please finish your Razorpay payment and try again.'
  };
}

export function syncCloudEmailSubscription(profile) {
  if (!profile || !profile.email) return null;
  const normalizedEmail = normalizeEmail(profile.email);
  const subs = getEmailSubscriptions();
  const existingLocal = subs.find((item) => normalizeEmail(item.email) === normalizedEmail);

  const expiresMs = profile.premiumExpiresAt ? Date.parse(String(profile.premiumExpiresAt)) : 0;
  const hasVerifiedPayment = isVerifiedPaymentId(profile.paymentId, profile.paymentMethod);
  const active =
    Boolean(profile.premiumActive) &&
    hasVerifiedPayment &&
    Boolean(profile.activeDeviceId) &&
    String(profile.activeDeviceId).trim() !== 'unbound' &&
    (!expiresMs || expiresMs > Date.now());

  if (!active) {
    const filtered = subs.filter((item) => normalizeEmail(item.email) !== normalizedEmail);
    if (filtered.length !== subs.length) {
      saveEmailSubscriptions(filtered);
    }
    const localPremium = readPremium();
    if (
      localPremium?.cloudApproved &&
      !localPremium?.entitlementToken &&
      normalizeEmail(localPremium?.ownerEmail) === normalizedEmail
    ) {
      localStorage.removeItem(PREMIUM_KEY);
    }

    notifyPremiumUpdated();
    return null;
  }

  const nextSub = {
    email: normalizedEmail,
    uid: String(profile.uid || '').trim(),
    active: true,
    cloudApproved: true,
    activeDeviceId: String(profile.activeDeviceId).trim(),
    paymentMethod: String(profile.paymentMethod || 'razorpay'),
    paymentId: String(profile.paymentId || ''),
    entitlementToken: existingLocal?.entitlementToken || '',
    activatedAt: new Date().toISOString(),
    expiresAt: expiresMs || Date.now() + PREMIUM_DAYS_MS,
    expiresAtIso:
      String(profile.premiumExpiresAt || '') ||
      new Date(Date.now() + PREMIUM_DAYS_MS).toISOString()
  };

  saveEmailSubscriptions([
    nextSub,
    ...subs.filter((item) => normalizeEmail(item.email) !== normalizedEmail)
  ]);

  clearPendingPaymentSubmission();
  notifyPremiumUpdated();
  return nextSub;
}

export function isRazorpayReferrer(referrer = '') {
  const raw = String(referrer || '').trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'rzp.io' ||
      host.endsWith('.rzp.io') ||
      host === 'razorpay.com' ||
      host.endsWith('.razorpay.com')
    );
  } catch {
    return false;
  }
}

export function detectRazorpayPaymentFromUrl(searchString = '') {
  const params = new URLSearchParams(searchString);
  const rzpPaymentId = (
    params.get('razorpay_payment_id') ||
    params.get('payment_id') ||
    params.get('rzp_payment_id') ||
    ''
  ).trim();
  const rzpLinkStatus = (
    params.get('razorpay_payment_link_status') ||
    params.get('razorpay_status') ||
    ''
  )
    .trim()
    .toLowerCase();
  const paymentLinkId = String(params.get('razorpay_payment_link_id') || '').trim();
  const paymentLinkReferenceId = String(
    params.get('razorpay_payment_link_reference_id') || ''
  ).trim();
  const signature = String(params.get('razorpay_signature') || '').trim();

  if (!isValidRazorpayPaymentId(rzpPaymentId)) {
    return { detected: false };
  }

  return {
    detected: true,
    paymentId: rzpPaymentId,
    paymentLinkId,
    paymentLinkReferenceId,
    paymentLinkStatus: rzpLinkStatus,
    signature
  };
}

export function activatePremiumCode(code) {
  const normalized = String(code || '').trim().toUpperCase();
  const deviceId = getOrCreateDeviceId();
  const storedCodes = getPremiumCodes();
  const storedCode = storedCodes.find((item) => item.code === normalized);

  if (!storedCode) {
    return { ok: false, error: 'Premium code is invalid for this device.' };
  }

  if (storedCode.deviceId !== deviceId) {
    return { ok: false, error: 'Premium code is for another device.' };
  }

  if (!storedCode.active || storedCode.usedByDeviceId) {
    return { ok: false, error: 'Premium code is invalid or already used.' };
  }

  const expiresAt = Date.now() + PREMIUM_DAYS_MS;
  localStorage.setItem(
    PREMIUM_KEY,
    JSON.stringify({
      active: true,
      expiresAt,
      activeDeviceId: deviceId,
      paymentMethod: 'whatsapp',
      paymentId: normalized,
      adminGrantedCode: true
    })
  );
  upsertPremiumDevice(deviceId, true, expiresAt, '', true, normalized, 'whatsapp');

  savePremiumCodes(
    storedCodes.map((item) =>
      item.code === normalized
        ? { ...item, active: false, usedByDeviceId: deviceId, usedAt: new Date().toISOString() }
        : item
    )
  );

  notifyPremiumUpdated();
  return { ok: true, expiresAtIso: new Date(expiresAt).toISOString() };
}

export function getAdminSnapshot() {
  deactivateExpiredPremium();
  const usage = resetMonthlyUsageIfNeeded();
  const usageRows = usage.month
    ? [
        {
          id: `${getOrCreateDeviceId()}-${usage.month}`,
          deviceId: getOrCreateDeviceId(),
          month: usage.month,
          count: usage.count
        }
      ]
    : [];
  const premiumRows = getPremiumDevices();
  const devices = new Map();

  for (const row of usageRows) {
    devices.set(row.deviceId, {
      deviceId: row.deviceId,
      expiresAt: null,
      premiumActive: false,
      usageCount: row.count
    });
  }

  for (const premium of premiumRows) {
    const existing = devices.get(premium.deviceId);
    devices.set(premium.deviceId, {
      deviceId: premium.deviceId,
      expiresAt: premium.expiresAt ? new Date(premium.expiresAt).toISOString() : null,
      premiumActive: Boolean(hasVerifiedLocalDeviceEntitlement(premium, premium.deviceId)),
      usageCount: existing?.usageCount ?? 0
    });
  }

  return {
    codes: getPremiumCodes(),
    devices: [...devices.values()],
    usage: usageRows
  };
}

export function createPremiumCode(deviceId) {
  const normalizedDeviceId = deviceId.trim();

  if (!normalizedDeviceId) {
    return { ok: false, error: 'Device ID is required.' };
  }

  const code = {
    active: true,
    code: generateRandomDeviceCode(),
    createdAt: new Date().toISOString(),
    deviceId: normalizedDeviceId,
    expiresAt: new Date(Date.now() + PREMIUM_DAYS_MS).toISOString(),
    id: crypto.randomUUID ? crypto.randomUUID() : `code-${Date.now()}`,
    usedByDeviceId: null
  };

  savePremiumCodes([
    code,
    ...getPremiumCodes().filter((item) => item.deviceId !== normalizedDeviceId)
  ]);
  return { ok: true, code };
}

function generateRandomDeviceCode() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    return `${DEVICE_CODE_PREFIX}-${hex}`;
  }
  return `${DEVICE_CODE_PREFIX}-${Math.random().toString(16).slice(2, 14).toUpperCase().padEnd(12, '0')}`;
}

export function getPremiumAccessProof(overrideEmail) {
  const status = getUsageStatus(overrideEmail);
  if (!status.premiumActive || status.deviceConflict) {
    return null;
  }

  const deviceId = getOrCreateDeviceId();
  return {
    deviceId,
    boundDeviceId: status.boundDeviceId || deviceId,
    email: status.boundEmail || '',
    uid: status.uid || '',
    entitlementToken: status.entitlementToken || ''
  };
}

export function setPremiumDevice(deviceId, active) {
  const normalized = deviceId.trim();

  if (!normalized) {
    return { ok: false, error: 'Device ID is required.' };
  }

  const expiresAt = active ? Date.now() + PREMIUM_DAYS_MS : Date.now();
  const grantId = active ? `admin_${Date.now().toString(36)}` : '';
  upsertPremiumDevice(normalized, active, expiresAt, '', active, grantId, 'whatsapp');

  if (normalized === getOrCreateDeviceId()) {
    if (active) {
      localStorage.setItem(
        PREMIUM_KEY,
        JSON.stringify({
          active,
          expiresAt,
          activeDeviceId: normalized,
          paymentMethod: 'whatsapp',
          paymentId: grantId,
          adminGrantedCode: true
        })
      );
    } else {
      localStorage.removeItem(PREMIUM_KEY);
    }
  }

  notifyPremiumUpdated();
  return { ok: true };
}

function createDeviceId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function currentMonthKey(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function readUsage() {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY)) || { month: currentMonthKey(), count: 0 };
  } catch {
    return { month: currentMonthKey(), count: 0 };
  }
}

function resetMonthlyUsageIfNeeded() {
  const month = currentMonthKey();
  const usage = readUsage();

  if (usage.month !== month) {
    const resetUsage = { month, count: 0 };
    localStorage.setItem(USAGE_KEY, JSON.stringify(resetUsage));
    return resetUsage;
  }

  return usage;
}

function readPremium() {
  try {
    return JSON.parse(localStorage.getItem(PREMIUM_KEY)) || { active: false };
  } catch {
    return { active: false };
  }
}

function getPremiumCodes() {
  try {
    return JSON.parse(localStorage.getItem(ADMIN_CODES_KEY)) || [];
  } catch {
    return [];
  }
}

function savePremiumCodes(codes) {
  localStorage.setItem(ADMIN_CODES_KEY, JSON.stringify(codes));
}

function getPremiumDevices() {
  try {
    return JSON.parse(localStorage.getItem(PREMIUM_DEVICES_KEY)) || [];
  } catch {
    return [];
  }
}

function getPremiumDevice(deviceId) {
  return getPremiumDevices().find((device) => device.deviceId === deviceId) || { active: false };
}

function upsertPremiumDevice(
  deviceId,
  active,
  expiresAt,
  ownerEmail = '',
  adminGrantedCode = false,
  paymentId = '',
  paymentMethod = 'razorpay',
  entitlementToken = '',
  cloudApproved = false
) {
  const devices = getPremiumDevices();
  const nextDevice = {
    active,
    deviceId,
    activeDeviceId: deviceId,
    expiresAt,
    ownerEmail: normalizeEmail(ownerEmail),
    adminGrantedCode: Boolean(adminGrantedCode),
    paymentId: String(paymentId || '').trim(),
    paymentMethod: String(paymentMethod || 'razorpay'),
    entitlementToken: String(entitlementToken || '').trim(),
    cloudApproved: Boolean(cloudApproved),
    updatedAt: new Date().toISOString()
  };

  localStorage.setItem(
    PREMIUM_DEVICES_KEY,
    JSON.stringify([nextDevice, ...devices.filter((device) => device.deviceId !== deviceId)])
  );
}

function deactivateExpiredPremium() {
  const now = Date.now();
  const localPremium = readPremium();

  if (localPremium.active && localPremium.expiresAt && Number(localPremium.expiresAt) <= now) {
    localStorage.removeItem(PREMIUM_KEY);
  }

  const devices = getPremiumDevices();
  const nextDevices = devices.map((device) => {
    if (device.active && device.expiresAt && Number(device.expiresAt) <= now) {
      return {
        ...device,
        active: false,
        deactivatedAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString()
      };
    }

    return device;
  });

  localStorage.setItem(PREMIUM_DEVICES_KEY, JSON.stringify(nextDevices));

  const emailSubs = getEmailSubscriptions();
  let emailSubsChanged = false;
  const nextEmailSubs = emailSubs.map((sub) => {
    if (sub.active && sub.expiresAt && Number(sub.expiresAt) <= now) {
      emailSubsChanged = true;
      return {
        ...sub,
        active: false
      };
    }
    return sub;
  });
  if (emailSubsChanged) {
    saveEmailSubscriptions(nextEmailSubs);
  }
}

function isPremiumActive(premium) {
  return Boolean(premium?.active && (!premium.expiresAt || Number(premium.expiresAt) > Date.now()));
}
