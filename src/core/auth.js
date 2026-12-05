import { createId, normalizeHandle } from "./utils.js";

const ACCOUNTS_KEY = "nexcord:accounts:v1";
const SESSION_KEY = "nexcord:session:v1";
const ACCOUNTS_VERSION = 1;
const SESSION_VERSION = 1;
const PASSWORD_ITERATIONS = 150_000;
const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ACCENT_PAIRS = [
  ["#8b7cff", "#35d6c5"],
  ["#3dd6c3", "#7c9cff"],
  ["#ff7cbb", "#ffb45c"],
  ["#ffb45c", "#ff7cbb"],
  ["#68a2ff", "#8b7cff"],
];

function storage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function safeEqual(first, second) {
  if (typeof first !== "string" || typeof second !== "string") return false;
  if (first.length !== second.length) return false;
  let difference = 0;
  for (let index = 0; index < first.length; index += 1) {
    difference |= first.charCodeAt(index) ^ second.charCodeAt(index);
  }
  return difference === 0;
}

function readJson(key) {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readAccounts() {
  const parsed = readJson(ACCOUNTS_KEY);
  if (parsed?.version !== ACCOUNTS_VERSION || !Array.isArray(parsed.accounts)) return [];
  return parsed.accounts.filter(
    (account) =>
      account &&
      typeof account.id === "string" &&
      typeof account.username === "string" &&
      typeof account.passwordHash === "string" &&
      typeof account.salt === "string",
  );
}

function writeAccounts(accounts) {
  return writeJson(ACCOUNTS_KEY, {
    version: ACCOUNTS_VERSION,
    updatedAt: Date.now(),
    accounts,
  });
}

function readSession() {
  const parsed = readJson(SESSION_KEY);
  if (parsed?.version !== SESSION_VERSION || typeof parsed.userId !== "string") return null;
  return parsed;
}

function writeSession(session) {
  return writeJson(SESSION_KEY, {
    version: SESSION_VERSION,
    signedInAt: Date.now(),
    ...session,
  });
}

function clearSession() {
  const store = storage();
  try {
    store?.removeItem(SESSION_KEY);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

function accentFor(seed) {
  let hash = 0;
  for (const character of String(seed)) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return ACCENT_PAIRS[hash % ACCENT_PAIRS.length];
}

function sanitizeAccount(account) {
  if (!account) return null;
  const { passwordHash, salt, iterations, ...safe } = account;
  return { ...safe };
}

function passwordProblem(password) {
  const value = String(password ?? "");
  if (value.length < 8) return "Use at least 8 characters for your password.";
  if (value.length > 128) return "Passwords can be at most 128 characters.";
  if (!/[a-zA-Z]/.test(value) || !/[0-9]/.test(value)) {
    return "Include at least one letter and one number.";
  }
  return "";
}

function displayNameProblem(displayName) {
  const value = String(displayName ?? "").trim();
  if (value.length < 2) return "Display names need at least 2 characters.";
  if (value.length > 40) return "Display names can be at most 40 characters.";
  if (/[\u0000-\u001f\u007f]/.test(value)) return "Display names cannot contain control characters.";
  return "";
}

function usernameProblem(username) {
  const value = normalizeHandle(username);
  if (!value) return "Choose a username.";
  if (!USERNAME_PATTERN.test(value)) {
    return "Usernames use 3–32 lowercase letters, numbers, dots, underscores, or dashes.";
  }
  return "";
}

function emailProblem(email) {
  const value = String(email ?? "").trim().toLowerCase();
  if (!value) return "Enter your email address.";
  if (!EMAIL_PATTERN.test(value)) return "Enter a valid email address.";
  return "";
}

async function deriveHash(password, salt, iterations = PASSWORD_ITERATIONS) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure password hashing is unavailable in this browser context.");
  }
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password)),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

function findAccount(accounts, identifier) {
  const value = normalizeHandle(identifier);
  const email = String(identifier ?? "").trim().toLowerCase();
  return (
    accounts.find((account) => account.username === value) ??
    accounts.find((account) => String(account.email).toLowerCase() === email) ??
    null
  );
}

function persistSession(account) {
  if (!writeSession({ userId: account.id, demo: false })) {
    return { ok: false, error: "Could not save your session. Check that site storage is enabled." };
  }
  return { ok: true, account: sanitizeAccount(account) };
}

export async function registerAccount({ displayName, username, email, password } = {}) {
  const accounts = readAccounts();
  const nameError = displayNameProblem(displayName);
  if (nameError) return { ok: false, field: "displayName", error: nameError };

  const handle = normalizeHandle(username);
  const handleError = usernameProblem(handle);
  if (handleError) return { ok: false, field: "username", error: handleError };
  if (accounts.some((account) => account.username === handle)) {
    return { ok: false, field: "username", error: "That username is already taken." };
  }

  const cleanEmail = String(email ?? "").trim().toLowerCase();
  const mailError = emailProblem(cleanEmail);
  if (mailError) return { ok: false, field: "email", error: mailError };
  if (accounts.some((account) => String(account.email).toLowerCase() === cleanEmail)) {
    return { ok: false, field: "email", error: "An account with that email already exists." };
  }

  const passError = passwordProblem(password);
  if (passError) return { ok: false, field: "password", error: passError };

  if (!storage()) {
    return {
      ok: false,
      error: "Accounts need browser storage. Enable site data for this page and try again.",
    };
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  let passwordHash;
  try {
    passwordHash = await deriveHash(password, salt);
  } catch (error) {
    return { ok: false, error: error.message };
  }

  const [accent, accentAlt] = accentFor(handle);
  const account = {
    id: createId("u"),
    displayName: String(displayName).trim(),
    username: handle,
    email: cleanEmail,
    passwordHash,
    salt: bytesToBase64(salt),
    iterations: PASSWORD_ITERATIONS,
    accent,
    accentAlt,
    bannerColor: "#4b3ca8",
    status: "online",
    customStatus: "",
    bio: "",
    pronouns: "",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  if (!writeAccounts([...accounts, account])) {
    return { ok: false, error: "Could not create the account. Check that site storage is enabled." };
  }
  return persistSession(account);
}

export async function login({ identifier, password } = {}) {
  const accounts = readAccounts();
  if (!accounts.length) return { ok: false, error: "No accounts exist yet. Create one to get started." };

  const account = findAccount(accounts, identifier);
  if (!account) return { ok: false, field: "identifier", error: "No account matches that username or email." };

  let candidate;
  try {
    candidate = await deriveHash(
      password,
      base64ToBytes(account.salt),
      Number(account.iterations) || PASSWORD_ITERATIONS,
    );
  } catch (error) {
    return { ok: false, error: error.message };
  }

  if (!safeEqual(candidate, account.passwordHash)) {
    return { ok: false, field: "password", error: "That password is not correct." };
  }

  account.lastLoginAt = Date.now();
  writeAccounts(accounts);
  return persistSession(account);
}

export function getSessionAccount() {
  const session = readSession();
  if (!session) return null;
  if (session.demo) {
    return {
      id: "u-aria",
      displayName: "Aria Vale",
      username: "aria",
      email: "demo@nexcord.local",
      demo: true,
    };
  }
  const account = readAccounts().find((candidate) => candidate.id === session.userId);
  if (!account) {
    clearSession();
    return null;
  }
  return { ...sanitizeAccount(account), demo: false };
}

export function startDemoSession() {
  return writeSession({ userId: "u-aria", demo: true });
}

export function logout() {
  clearSession();
}

export function hasRegisteredAccounts() {
  return readAccounts().length > 0;
}

export function updateAccount(userId, patch = {}) {
  const accounts = readAccounts();
  const account = accounts.find((candidate) => candidate.id === userId);
  if (!account) return { ok: false, error: "That account no longer exists." };

  if (patch.displayName !== undefined) {
    const problem = displayNameProblem(patch.displayName);
    if (problem) return { ok: false, field: "displayName", error: problem };
    account.displayName = String(patch.displayName).trim();
  }

  if (patch.username !== undefined) {
    const handle = normalizeHandle(patch.username);
    const problem = usernameProblem(handle);
    if (problem) return { ok: false, field: "username", error: problem };
    if (accounts.some((candidate) => candidate.id !== userId && candidate.username === handle)) {
      return { ok: false, field: "username", error: "That username is already taken." };
    }
    account.username = handle;
  }

  const allowedText = {
    bio: 190,
    pronouns: 40,
    customStatus: 80,
    accent: 32,
    accentAlt: 32,
    bannerColor: 32,
    status: 20,
  };
  for (const [key, maxLength] of Object.entries(allowedText)) {
    if (patch[key] !== undefined) {
      account[key] = String(patch[key]).slice(0, maxLength);
    }
  }

  account.updatedAt = Date.now();
  if (!writeAccounts(accounts)) {
    return { ok: false, error: "Could not save your account changes." };
  }
  return { ok: true, account: sanitizeAccount(account) };
}

export async function changePassword(userId, currentPassword, newPassword) {
  const accounts = readAccounts();
  const account = accounts.find((candidate) => candidate.id === userId);
  if (!account) return { ok: false, error: "That account no longer exists." };

  let currentHash;
  try {
    currentHash = await deriveHash(
      currentPassword,
      base64ToBytes(account.salt),
      Number(account.iterations) || PASSWORD_ITERATIONS,
    );
  } catch (error) {
    return { ok: false, error: error.message };
  }
  if (!safeEqual(currentHash, account.passwordHash)) {
    return { ok: false, field: "currentPassword", error: "Your current password is not correct." };
  }

  const problem = passwordProblem(newPassword);
  if (problem) return { ok: false, field: "newPassword", error: problem };

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  account.salt = bytesToBase64(salt);
  account.passwordHash = await deriveHash(newPassword, salt);
  account.iterations = PASSWORD_ITERATIONS;
  account.updatedAt = Date.now();
  if (!writeAccounts(accounts)) {
    return { ok: false, error: "Could not update your password." };
  }
  return { ok: true };
}

export async function deleteAccount(userId, password) {
  const accounts = readAccounts();
  const account = accounts.find((candidate) => candidate.id === userId);
  if (!account) return { ok: false, error: "That account no longer exists." };

  let candidate;
  try {
    candidate = await deriveHash(
      password,
      base64ToBytes(account.salt),
      Number(account.iterations) || PASSWORD_ITERATIONS,
    );
  } catch (error) {
    return { ok: false, error: error.message };
  }
  if (!safeEqual(candidate, account.passwordHash)) {
    return { ok: false, field: "password", error: "That password is not correct." };
  }

  if (!writeAccounts(accounts.filter((entry) => entry.id !== userId))) {
    return { ok: false, error: "Could not delete the account." };
  }
  clearSession();
  return { ok: true };
}

export function signOut() {
  logout();
}
