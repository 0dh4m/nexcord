/**
 * Shared validation and normalization helpers.
 *
 * This module is intentionally dependency-free so the browser client, the
 * realtime gateway and the test suite can all use the same rules. Every
 * function is total: malformed input produces a safe fallback instead of a
 * thrown exception.
 */

export const LIMITS = Object.freeze({
  messageLength: 4_000,
  messageAttachments: 6,
  attachmentName: 180,
  attachmentUrl: 4_000,
  attachmentSize: 10 * 1024 * 1024,
  channelName: 40,
  categoryName: 60,
  serverName: 60,
  roleName: 40,
  displayName: 40,
  username: 32,
  bio: 190,
  pronouns: 40,
  customStatus: 80,
  searchQuery: 160,
  reactionEmoji: 24,
  reactionsPerMessage: 24,
  reactionUsers: 200,
  history: 250,
});

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SHORT_HEX_COLOR = /^#[0-9a-f]{3}$/i;
const SAFE_MEDIA_URL = /^(https?:\/\/|blob:)/i;
const SAFE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i;
const ID_PATTERN = /^[a-zA-Z0-9_-]{2,80}$/;

export function cleanText(value, maxLength = LIMITS.messageLength) {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, Math.max(0, maxLength));
}

export function cleanSingleLine(value, maxLength = LIMITS.messageLength) {
  return cleanText(value, maxLength).replace(/\s+/g, " ");
}

export function cleanName(value, fallback = "Untitled", maxLength = LIMITS.attachmentName) {
  const name = cleanSingleLine(value, maxLength);
  return name || fallback;
}

export function validId(value) {
  return typeof value === "string" && ID_PATTERN.test(value);
}

export function normalizeHexColor(value, fallback = "#8b7cff") {
  const input = String(value ?? "").trim();
  if (HEX_COLOR.test(input)) return input.toLowerCase();
  if (SHORT_HEX_COLOR.test(input)) {
    const [red, green, blue] = input.slice(1);
    return `#${red}${red}${green}${green}${blue}${blue}`.toLowerCase();
  }
  return fallback;
}

export function clampNumber(value, min, max, fallback = min) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/**
 * Accepts only URLs that can be rendered safely in a media element or a
 * download link. `data:` URLs are limited to raster image payloads and only
 * when the caller explicitly permits them.
 */
export function sanitizeMediaUrl(value, options = {}) {
  const { allowDataImage = false } = options;
  const input = String(value ?? "").trim();
  if (!input) return "";
  if (allowDataImage && SAFE_DATA_IMAGE.test(input)) {
    return input.slice(0, LIMITS.attachmentUrl);
  }
  if (input.startsWith("//")) return "";
  if (input.startsWith("/") || input.startsWith("./")) {
    return input.slice(0, LIMITS.attachmentUrl);
  }
  if (!SAFE_MEDIA_URL.test(input)) return "";
  try {
    const parsed = new URL(input, "https://nexcord.local");
    if (!["http:", "https:", "blob:"].includes(parsed.protocol)) return "";
    return input.slice(0, LIMITS.attachmentUrl);
  } catch {
    return "";
  }
}

export function sanitizeAttachment(attachment = {}, options = {}) {
  const type = ["image", "video", "audio", "file"].includes(attachment.type)
    ? attachment.type
    : "file";
  const name = cleanName(attachment.name, "Attachment");
  const url = sanitizeMediaUrl(attachment.url, {
    allowDataImage: type === "image" || options.allowDataImage === true,
  });
  return {
    id: validId(attachment.id) ? attachment.id : `att-${Date.now().toString(36)}`,
    type,
    name,
    alt: cleanSingleLine(attachment.alt || name, LIMITS.attachmentName),
    size: clampNumber(attachment.size, 0, LIMITS.attachmentSize, 0),
    mimeType: cleanSingleLine(attachment.mimeType, 120),
    url,
    unavailable: !url,
  };
}

export function normalizeReactionSnapshot(reactions = []) {
  if (!Array.isArray(reactions)) return [];
  const merged = new Map();
  for (const entry of reactions.slice(0, LIMITS.reactionsPerMessage)) {
    const emoji = cleanText(entry?.emoji, LIMITS.reactionEmoji);
    if (!emoji) continue;
    if (!merged.has(emoji)) merged.set(emoji, new Set());
    const userIds = Array.isArray(entry.userIds) ? entry.userIds.slice(0, LIMITS.reactionUsers) : [];
    for (const userId of userIds) {
      if (validId(userId)) merged.get(emoji).add(userId);
    }
  }
  return [...merged.entries()].map(([emoji, userIds]) => ({
    emoji,
    userIds: [...userIds],
  }));
}

export function normalizeUsername(value) {
  return cleanSingleLine(value, LIMITS.username)
    .replace(/^@/, "")
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .toLowerCase();
}

export function isBlank(value) {
  return cleanText(value).length === 0;
}
