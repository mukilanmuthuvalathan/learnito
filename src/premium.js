import { RAZORPAY_PREMIUM_LINK } from './routes.js';

export const FREE_MONTHLY_NOTE_LIMIT = 10;
const PREMIUM_DAYS_MS = 28 * 24 * 60 * 60 * 1000;

const DEVICE_KEY = 'learnito_device_id';
const USAGE_KEY = 'learnito_usage';
const PREMIUM_KEY = 'learnito_premium';
const ADMIN_CODES_KEY = 'learnito_admin_codes';
const PREMIUM_DEVICES_KEY = 'learnito_premium_devices';
const EMAIL_SUBSCRIPTIONS_KEY = 'learnito_email_subscriptions';
const CURRENT_AUTH_EMAIL_KEY = 'learnito_active_auth_email';
const PENDING_RAZORPAY_KEY = 'learnito_pending_razorpay';

const VALID_DEMO_CODES = new Set();
const DEVICE_CODE_PREFIX = 'LA';
const DEVICE_CODE_SECRET = 'LEARNITO-DEVICE-PREMIUM-2026';

let inMemoryAuthEmail = '';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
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

export function getUsageStatus(overrideEmail) {
  deactivateExpiredPremium();
  const usage = resetMonthlyUsageIfNeeded();
  const currentDeviceId = getOrCreateDeviceId();
  const activeEmail =
    overrideEmail !== undefined ? normalizeEmail(overrideEmail) : getCurrentAuthEmail();

  const allEmailSubs = getEmailSubscriptions();
  const activeEmailSub = activeEmail
    ? allEmailSubs.find((item) => normalizeEmail(item.email) === activeEmail && isPremiumActive(item))
    : null;

  // Check if the logged-in user's email has an active subscription locked to a DIFFERENT device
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

  // If the logged-in user's email has an active subscription bound to THIS device, Premium is active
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
      remaining: null
    };
  }

  // Check if there is an email-bound subscription for THIS device belonging to another email (or when logged out)
  const deviceEmailSub = allEmailSubs.find(
    (item) => item.activeDeviceId === currentDeviceId && isPremiumActive(item)
  );

  if (deviceEmailSub) {
    // Email-bound subscriptions require that exact email to be logged in
    const month = currentMonthKey();
    const count = usage.count;
    return {
      count,
      limit: FREE_MONTHLY_NOTE_LIMIT,
      month,
      premiumActive: false,
      deviceConflict: false,
      requiresLoginForEmail: deviceEmailSub.email,
      boundEmail: deviceEmailSub.email,
      boundDeviceId: deviceEmailSub.activeDeviceId,
      remaining: Math.max(0, FREE_MONTHLY_NOTE_LIMIT - count)
    };
  }

  // Fallback to legacy first payment method (device-only WhatsApp code when activated without email)
  const premium = readPremium();
  const devicePremium = getPremiumDevice(currentDeviceId);
  const month = currentMonthKey();
  const count = usage.count;
  const legacyDeviceActive =
    (isPremiumActive(premium) && !premium.ownerEmail) ||
    (isPremiumActive(devicePremium) && !devicePremium.ownerEmail);

  return {
    count,
    limit: FREE_MONTHLY_NOTE_LIMIT,
    month,
    premiumActive: legacyDeviceActive,
    deviceConflict: false,
    boundEmail: activeEmail || null,
    boundDeviceId: legacyDeviceActive ? currentDeviceId : null,
    paymentMethod: legacyDeviceActive ? 'whatsapp' : null,
    remaining: legacyDeviceActive ? null : Math.max(0, FREE_MONTHLY_NOTE_LIMIT - count)
  };
}

export function incrementUsage() {
  const status = getUsageStatus();
  localStorage.setItem(USAGE_KEY, JSON.stringify({ month: status.month, count: status.count + 1 }));
  return getUsageStatus();
}

export function buildRazorpayCheckoutUrl(email, returnUrl = '') {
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

export function startRazorpayCheckout({ email = '', uid = '', returnView = 'app' } = {}) {
  const normalizedEmail = normalizeEmail(email || getCurrentAuthEmail());
  if (!normalizedEmail) {
    return {
      ok: false,
      requiresAuth: true,
      error: 'Please sign in with your email or Gmail account before paying with Razorpay.'
    };
  }

  const currentDeviceId = getOrCreateDeviceId();
  const existingSub = getEmailSubscription(normalizedEmail);
  if (
    existingSub &&
    isPremiumActive(existingSub) &&
    existingSub.activeDeviceId &&
    existingSub.activeDeviceId !== currentDeviceId
  ) {
    return {
      ok: false,
      deviceConflict: true,
      boundDeviceId: existingSub.activeDeviceId,
      error: `Premium for ${normalizedEmail} is already active on another device (${existingSub.activeDeviceId}). Only one device can use Premium with this email at the same time.`
    };
  }

  const pending = {
    email: normalizedEmail,
    uid: String(uid || '').trim(),
    deviceId: currentDeviceId,
    returnView: returnView === 'chat' ? 'chat' : 'app',
    startedAt: Date.now()
  };

  localStorage.setItem(PENDING_RAZORPAY_KEY, JSON.stringify(pending));

  return {
    ok: true,
    checkoutUrl: buildRazorpayCheckoutUrl(normalizedEmail),
    pending
  };
}

export function getPendingRazorpayCheckout() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_RAZORPAY_KEY) || 'null');
    if (!parsed || !parsed.email || !parsed.deviceId) return null;
    // Expire pending checkout intent after 2 hours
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
  deviceId = ''
} = {}) {
  deactivateExpiredPremium();
  const normalizedEmail = normalizeEmail(email || getCurrentAuthEmail());
  if (!normalizedEmail) {
    return {
      ok: false,
      requiresAuth: true,
      error: 'Please sign in with your email or Gmail account to activate Razorpay Premium.'
    };
  }

  const targetDeviceId = String(deviceId || getOrCreateDeviceId()).trim();
  const subs = getEmailSubscriptions();
  const existing = subs.find((item) => normalizeEmail(item.email) === normalizedEmail);

  if (
    existing &&
    isPremiumActive(existing) &&
    existing.activeDeviceId &&
    existing.activeDeviceId !== targetDeviceId
  ) {
    return {
      ok: false,
      deviceConflict: true,
      boundDeviceId: existing.activeDeviceId,
      error: `Premium for ${normalizedEmail} is already locked to another active device (${existing.activeDeviceId}). Only one device can use Premium with this email at the same time.`
    };
  }

  const now = Date.now();
  const expiresAt = now + PREMIUM_DAYS_MS;
  const cleanPaymentId =
    String(paymentId || '').trim().slice(0, 128) || `rzp_${now.toString(36)}`;

  const nextSub = {
    email: normalizedEmail,
    uid: String(uid || existing?.uid || '').trim(),
    active: true,
    activeDeviceId: targetDeviceId,
    paymentMethod: 'razorpay',
    paymentId: cleanPaymentId,
    activatedAt: new Date(now).toISOString(),
    expiresAt,
    expiresAtIso: new Date(expiresAt).toISOString()
  };

  saveEmailSubscriptions([
    nextSub,
    ...subs.filter((item) => normalizeEmail(item.email) !== normalizedEmail)
  ]);

  localStorage.setItem(
    PREMIUM_KEY,
    JSON.stringify({
      active: true,
      expiresAt,
      ownerEmail: normalizedEmail,
      activeDeviceId: targetDeviceId,
      paymentMethod: 'razorpay',
      paymentId: cleanPaymentId
    })
  );
  upsertPremiumDevice(targetDeviceId, true, expiresAt, normalizedEmail);
  clearPendingRazorpayCheckout();
  notifyPremiumUpdated();

  return {
    ok: true,
    subscription: nextSub
  };
}

export function syncCloudEmailSubscription(profile) {
  if (!profile || !profile.email) return null;
  const normalizedEmail = normalizeEmail(profile.email);
  const subs = getEmailSubscriptions();

  const expiresMs = profile.premiumExpiresAt ? Date.parse(String(profile.premiumExpiresAt)) : 0;
  const active =
    Boolean(profile.premiumActive) &&
    Boolean(profile.activeDeviceId) &&
    String(profile.activeDeviceId).trim() !== 'unbound' &&
    (!expiresMs || expiresMs > Date.now());

  if (!active) {
    const filtered = subs.filter((item) => normalizeEmail(item.email) !== normalizedEmail);
    if (filtered.length !== subs.length) {
      saveEmailSubscriptions(filtered);
    }
    const localPremium = readPremium();
    if (normalizeEmail(localPremium?.ownerEmail) === normalizedEmail) {
      localStorage.removeItem(PREMIUM_KEY);
    }
    notifyPremiumUpdated();
    return null;
  }

  const nextSub = {
    email: normalizedEmail,
    uid: String(profile.uid || '').trim(),
    active: true,
    activeDeviceId: String(profile.activeDeviceId).trim(),
    paymentMethod: String(profile.paymentMethod || 'razorpay'),
    paymentId: String(profile.paymentId || ''),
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

export function detectRazorpayPaymentFromUrl(
  searchString = '',
  referrer = '',
  hasPendingCheckout = false
) {
  const params = new URLSearchParams(searchString);
  const rzpPaymentId =
    params.get('razorpay_payment_id') ||
    params.get('payment_id') ||
    params.get('rzp_payment_id') ||
    '';
  const rzpLinkStatus = (
    params.get('razorpay_payment_link_status') ||
    params.get('payment_status') ||
    params.get('razorpay_status') ||
    params.get('payment') ||
    params.get('status') ||
    ''
  )
    .trim()
    .toLowerCase();

  const returnedFromRazorpay = Boolean(hasPendingCheckout && isRazorpayReferrer(referrer));
  const isPaidCallback =
    Boolean(rzpPaymentId) ||
    rzpLinkStatus === 'paid' ||
    rzpLinkStatus === 'success' ||
    rzpLinkStatus === 'captured' ||
    returnedFromRazorpay;

  if (!isPaidCallback) {
    return { detected: false };
  }

  return {
    detected: true,
    paymentId: rzpPaymentId || `rzp_link_${Date.now().toString(36)}`,
    status: rzpLinkStatus || 'paid'
  };
}

export function activatePremiumCode(code, userEmail) {
  const normalized = String(code || '').trim().toUpperCase();
  const deviceId = getOrCreateDeviceId();
  const deviceCode = createDevicePremiumCode(deviceId);
  const storedCodes = getPremiumCodes();
  const storedCode = storedCodes.find((item) => item.code === normalized);
  const activeEmail = normalizeEmail(userEmail !== undefined ? userEmail : getCurrentAuthEmail());

  if (!VALID_DEMO_CODES.has(normalized) && normalized !== deviceCode && !storedCode) {
    return { ok: false, error: 'Premium code is invalid for this device.' };
  }

  if (storedCode && storedCode.deviceId !== deviceId) {
    return { ok: false, error: 'Premium code is for another device.' };
  }

  if (storedCode && (!storedCode.active || storedCode.usedByDeviceId)) {
    return { ok: false, error: 'Premium code is invalid or already used.' };
  }

  // If user is logged in with an email, enforce single-device lock for that email
  if (activeEmail) {
    const existingEmailSub = getEmailSubscription(activeEmail);
    if (
      existingEmailSub &&
      isPremiumActive(existingEmailSub) &&
      existingEmailSub.activeDeviceId &&
      existingEmailSub.activeDeviceId !== deviceId
    ) {
      return {
        ok: false,
        deviceConflict: true,
        boundDeviceId: existingEmailSub.activeDeviceId,
        error: `Premium for ${activeEmail} is already active on another device (${existingEmailSub.activeDeviceId}). Only one device can use Premium with this email at the same time.`
      };
    }
  }

  const expiresAt = Date.now() + PREMIUM_DAYS_MS;
  localStorage.setItem(
    PREMIUM_KEY,
    JSON.stringify({
      active: true,
      expiresAt,
      ownerEmail: activeEmail || '',
      activeDeviceId: deviceId,
      paymentMethod: 'whatsapp'
    })
  );
  upsertPremiumDevice(deviceId, true, expiresAt, activeEmail || '');

  if (activeEmail) {
    const subs = getEmailSubscriptions();
    const nextSub = {
      email: activeEmail,
      uid: '',
      active: true,
      activeDeviceId: deviceId,
      paymentMethod: 'whatsapp',
      paymentId: normalized,
      activatedAt: new Date().toISOString(),
      expiresAt,
      expiresAtIso: new Date(expiresAt).toISOString()
    };
    saveEmailSubscriptions([
      nextSub,
      ...subs.filter((item) => normalizeEmail(item.email) !== activeEmail)
    ]);
  }

  if (storedCode) {
    savePremiumCodes(
      storedCodes.map((item) =>
        item.code === normalized
          ? { ...item, active: false, usedByDeviceId: deviceId, usedAt: new Date().toISOString() }
          : item
      )
    );
  }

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
      premiumActive: isPremiumActive(premium),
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
    code: createDevicePremiumCode(normalizedDeviceId),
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

export function createDevicePremiumCode(deviceId) {
  const normalized = deviceId.trim();

  if (!normalized) {
    return '';
  }

  return `${DEVICE_CODE_PREFIX}-${hashCode(`${DEVICE_CODE_SECRET}:${normalized}`).slice(0, 12)}`;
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
    code: createDevicePremiumCode(deviceId)
  };
}

export function setPremiumDevice(deviceId, active) {
  const normalized = deviceId.trim();

  if (!normalized) {
    return { ok: false, error: 'Device ID is required.' };
  }

  const expiresAt = active ? Date.now() + PREMIUM_DAYS_MS : Date.now();
  upsertPremiumDevice(normalized, active, expiresAt);

  if (normalized === getOrCreateDeviceId()) {
    if (active) {
      localStorage.setItem(PREMIUM_KEY, JSON.stringify({ active, expiresAt }));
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

function upsertPremiumDevice(deviceId, active, expiresAt, ownerEmail = '') {
  const devices = getPremiumDevices();
  const nextDevice = {
    active,
    deviceId,
    expiresAt,
    ownerEmail: normalizeEmail(ownerEmail),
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

function hashCode(value) {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  const first = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  let secondHash = 2166136261;

  for (let index = value.length - 1; index >= 0; index -= 1) {
    secondHash ^= value.charCodeAt(index);
    secondHash = Math.imul(secondHash, 16777619);
  }

  return `${first}${(secondHash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}
