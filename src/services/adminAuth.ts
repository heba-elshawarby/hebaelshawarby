import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AdminRole } from '../types';

export interface AdminAuthConfig {
  owner_hash: string;
  pharmacist_hash: string;
  has_custom_owner: boolean;
  updated_at: string;
}

const ADMIN_AUTH_DOC_PATH = 'pharmacy_settings/admin_auth';
const LOCAL_ADMIN_AUTH_CACHE_KEY = 'shawarbi_admin_auth_cache_v1';

// Pure-JS SHA-256 fallback for environments where crypto.subtle is unavailable (e.g. non-HTTPS local preview)
function sha256PureJs(ascii: string): string {
  const utf8 = unescape(encodeURIComponent(ascii));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const asciiBitLength = utf8.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let msg = utf8 + '\x80';
  while ((msg.length % 64) - 56) msg += '\x00';
  for (let i = 0; i < msg.length; i++) {
    const j = msg.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash[7] = hash[6];
      hash[6] = hash[5];
      hash[5] = hash[4];
      hash[4] = (hash[3] + temp1) | 0;
      hash[3] = hash[2];
      hash[2] = hash[1];
      hash[1] = hash[0];
      hash[0] = (temp1 + temp2) | 0;
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(input);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback to pure JS
    }
  }
  return sha256PureJs(input);
}

function generateSaltHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPasswordWithSalt(password: string, existingSalt?: string): Promise<string> {
  const salt = existingSalt || generateSaltHex(16);
  let digest = await sha256Hex(`${salt}:${password}`);
  // Stretch hash with multiple rounds
  for (let i = 0; i < 250; i++) {
    digest = await sha256Hex(`${salt}:${digest}`);
  }
  return `${salt}:${digest}`;
}

export async function verifyPasswordHash(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt] = storedHash.split(':');
  if (!salt) return false;
  const computed = await hashPasswordWithSalt(password, salt);
  return constantTimeEqual(computed, storedHash);
}

function cacheAdminAuth(config: AdminAuthConfig) {
  try {
    localStorage.setItem(LOCAL_ADMIN_AUTH_CACHE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

function readCachedAdminAuth(): AdminAuthConfig | null {
  try {
    const raw = localStorage.getItem(LOCAL_ADMIN_AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.has_custom_owner === 'boolean' && typeof parsed.owner_hash === 'string') {
      return parsed as AdminAuthConfig;
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

export async function fetchAdminAuthState(): Promise<AdminAuthConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'pharmacy_settings', 'admin_auth'));
    if (snap.exists()) {
      const data = snap.data() as Partial<AdminAuthConfig>;
      if (data.has_custom_owner && typeof data.owner_hash === 'string') {
        const cfg: AdminAuthConfig = {
          owner_hash: data.owner_hash,
          pharmacist_hash: typeof data.pharmacist_hash === 'string' ? data.pharmacist_hash : '',
          has_custom_owner: true,
          updated_at: typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString()
        };
        cacheAdminAuth(cfg);
        return cfg;
      }
    }
    return null;
  } catch (err) {
    console.warn('Could not read admin_auth from Firestore, checking local cache:', err);
    return readCachedAdminAuth();
  }
}

export async function saveInitialAdminPasswords(
  ownerPassword: string,
  pharmacistPassword?: string
): Promise<AdminAuthConfig> {
  const cleanOwner = ownerPassword.trim();
  const cleanPharmacist = (pharmacistPassword || '').trim();

  if (cleanOwner.length < 6) {
    throw new Error('يجب أن تتكون كلمة مرور صاحب الصيدلية من 6 أحرف أو أرقام على الأقل.');
  }
  if (cleanPharmacist && cleanPharmacist.length < 4) {
    throw new Error('يجب أن تتكون كلمة مرور الصيدلي من 4 أحرف أو أرقام على الأقل.');
  }
  if (cleanPharmacist && cleanPharmacist === cleanOwner) {
    throw new Error('يجب أن تكون كلمة مرور الصيدلي مختلفة عن كلمة مرور صاحب الصيدلية.');
  }

  // Prevent overwriting an already configured owner password
  const existing = await fetchAdminAuthState();
  if (existing?.has_custom_owner) {
    throw new Error('تم إعداد كلمة مرور الإدارة مسبقاً. يرجى تسجيل الدخول بكلمة المرور الحالية.');
  }

  const owner_hash = await hashPasswordWithSalt(cleanOwner);
  const pharmacist_hash = cleanPharmacist ? await hashPasswordWithSalt(cleanPharmacist) : '';

  const payload: AdminAuthConfig = {
    owner_hash,
    pharmacist_hash,
    has_custom_owner: true,
    updated_at: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, 'pharmacy_settings', 'admin_auth'), payload);
    cacheAdminAuth(payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ADMIN_AUTH_DOC_PATH);
    throw err;
  }
}

export async function authenticateAdminPassword(
  candidate: string
): Promise<{ ok: boolean; role?: AdminRole; error?: string; needsSetup?: boolean }> {
  const clean = candidate.trim();
  if (!clean) {
    return { ok: false, error: 'يرجى إدخال كلمة المرور للمتابعة.' };
  }

  const config = await fetchAdminAuthState();
  if (!config || !config.has_custom_owner) {
    return {
      ok: false,
      needsSetup: true,
      error: 'لم يتم إعداد كلمة مرور لوحة الإدارة بعد. يرجى إنشاء كلمة المرور أولاً.'
    };
  }

  if (await verifyPasswordHash(clean, config.owner_hash)) {
    return { ok: true, role: 'owner' };
  }

  if (config.pharmacist_hash && (await verifyPasswordHash(clean, config.pharmacist_hash))) {
    return { ok: true, role: 'pharmacist' };
  }

  return {
    ok: false,
    error: 'كلمة المرور غير صحيحة. يرجى التأكد والمحاولة مرة أخرى.'
  };
}

export async function verifyOwnerPassword(candidate: string): Promise<boolean> {
  const clean = candidate.trim();
  if (!clean) return false;
  const config = await fetchAdminAuthState();
  if (!config || !config.has_custom_owner) return false;
  return verifyPasswordHash(clean, config.owner_hash);
}

export async function changeAdminPasswords(params: {
  currentOwnerPassword: string;
  newOwnerPassword?: string;
  pharmacistPassword?: string | null;
}): Promise<AdminAuthConfig> {
  const currentClean = params.currentOwnerPassword.trim();
  if (!currentClean) {
    throw new Error('يرجى إدخال كلمة مرور صاحب الصيدلية الحالية أولاً للتأكيد.');
  }

  const existing = await fetchAdminAuthState();
  if (!existing || !existing.has_custom_owner) {
    throw new Error('لم يتم العثور على إعدادات كلمة المرور الحالية.');
  }

  const isCurrentValid = await verifyPasswordHash(currentClean, existing.owner_hash);
  if (!isCurrentValid) {
    throw new Error('كلمة المرور الحالية غير صحيحة.');
  }

  const newOwnerClean = (params.newOwnerPassword || '').trim();
  if (newOwnerClean && newOwnerClean.length < 6) {
    throw new Error('يجب أن تتكون كلمة مرور صاحب الصيدلية الجديدة من 6 أحرف أو أرقام على الأقل.');
  }

  const ownerEffectivePassword = newOwnerClean || currentClean;

  let nextPharmacistHash = existing.pharmacist_hash;
  if (params.pharmacistPassword === null || params.pharmacistPassword === '') {
    nextPharmacistHash = '';
  } else if (typeof params.pharmacistPassword === 'string') {
    const pharmClean = params.pharmacistPassword.trim();
    if (pharmClean.length < 4) {
      throw new Error('يجب أن تتكون كلمة مرور الصيدلي من 4 أحرف أو أرقام على الأقل.');
    }
    if (pharmClean === ownerEffectivePassword) {
      throw new Error('يجب أن تكون كلمة مرور الصيدلي مختلفة عن كلمة مرور صاحب الصيدلية.');
    }
    nextPharmacistHash = await hashPasswordWithSalt(pharmClean);
  }

  const nextOwnerHash = newOwnerClean
    ? await hashPasswordWithSalt(newOwnerClean)
    : existing.owner_hash;

  const updated: AdminAuthConfig = {
    owner_hash: nextOwnerHash,
    pharmacist_hash: nextPharmacistHash,
    has_custom_owner: true,
    updated_at: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, 'pharmacy_settings', 'admin_auth'), updated);
    cacheAdminAuth(updated);
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ADMIN_AUTH_DOC_PATH);
    throw err;
  }
}
