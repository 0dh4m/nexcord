import {
  avatarStyle,
  escapeHtml,
  getInitials,
  getStatusMeta,
  pluralize,
} from "../../core/utils.js";
import { getDmRecipients, getVisibleStatus, store } from "../../core/store.js";
import { normalizeHexColor, sanitizeMediaUrl } from "../../core/validation.js";

export function formatCompactCount(value = 0) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}m`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}k`;
  return String(value);
}

export function avatarMarkup(user, options = {}) {
  const {
    size = "md",
    showStatus = true,
    className = "",
    label = user?.displayName ?? "Unknown user",
    statusOverride = null,
  } = options;
  if (!user) {
    return `<span class="avatar avatar--${size} avatar--unknown ${className}" aria-hidden="true"><span class="avatar__initials">?</span></span>`;
  }
  const status = statusOverride ?? getVisibleStatus(user);
  const statusMeta = getStatusMeta(status);
  return `
    <span class="avatar avatar--${size} ${className}" style="${avatarStyle(user)}" role="img" aria-label="${escapeHtml(label)}">
      <span class="avatar__initials" aria-hidden="true">${escapeHtml(getInitials(user.displayName))}</span>
      ${showStatus ? `<span class="presence-dot presence--${status}" title="${statusMeta.label}" aria-label="${statusMeta.label}"></span>` : ""}
      ${user.isBot ? '<span class="avatar__bot" aria-hidden="true"><i class="bi bi-robot"></i></span>' : ""}
    </span>
  `;
}

export function groupAvatarMarkup(dm, size = "md") {
  const users = dm ? getDmRecipients(store.state, dm) : [];
  if (users.length >= 2) {
    return `<span class="group-avatar group-avatar--${size}" aria-hidden="true">
      <span class="group-avatar__bubble">${avatarMarkup(users[0], { size: "xs", showStatus: false })}</span>
      <span class="group-avatar__bubble group-avatar__bubble--front">${avatarMarkup(users[1], { size: "xs", showStatus: false })}</span>
    </span>`;
  }
  return avatarMarkup(users[0], { size, showStatus: true });
}

export function groupAvatarFromUsers(users = [], size = "md") {
  if (users.length >= 2) {
    return `<span class="group-avatar group-avatar--${size}" aria-hidden="true">
      <span class="group-avatar__bubble">${avatarMarkup(users[0], { size: "xs", showStatus: false })}</span>
      <span class="group-avatar__bubble group-avatar__bubble--front">${avatarMarkup(users[1], { size: "xs", showStatus: false })}</span>
    </span>`;
  }
  return avatarMarkup(users[0], { size, showStatus: true });
}

export function serverIconMarkup(server, size = "md") {
  const color = normalizeHexColor(server?.color, "#7c6cff");
  const alt = normalizeHexColor(server?.accentAlt, "#35d6c5");
  const style = `--server-a:${color};--server-b:${alt}`;
  const iconUrl = sanitizeMediaUrl(server?.icon, { allowDataImage: true });
  if (iconUrl) {
    return `<span class="server-mark server-mark--${size} server-mark--image" style="${style}" aria-hidden="true"><img src="${escapeHtml(iconUrl)}" alt="" /></span>`;
  }
  return `<span class="server-mark server-mark--${size}" style="${style}" aria-hidden="true">${escapeHtml(
    server?.shortName || getInitials(server?.name ?? "?"),
  )}</span>`;
}

export function channelIconMarkup(channel, extraClass = "") {
  const iconMap = {
    text: "bi-hash",
    announcement: "bi-megaphone",
    voice: "bi-volume-up",
    stage: "bi-broadcast-pin",
    forum: "bi-chat-square-text",
  };
  return `<i class="bi ${iconMap[channel?.type] ?? "bi-hash"} channel-icon ${extraClass}" aria-hidden="true"></i>`;
}

export function roleBadgeMarkup(role) {
  if (!role) return "";
  return `<span class="role-badge" style="--role-color:${normalizeHexColor(role.color, "#a8b1c8")}">${escapeHtml(role.name)}</span>`;
}

export function roleDotMarkup(role) {
  if (!role) return "";
  return `<span class="role-dot" style="--role-color:${normalizeHexColor(role.color, "#a8b1c8")}" aria-hidden="true"></span>`;
}

export function emptyStateMarkup({ icon = "bi-stars", title, description, action = "" }) {
  return `<div class="empty-state">
    <span class="empty-state__icon" aria-hidden="true"><i class="bi ${icon}"></i></span>
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(description)}</p>
    ${action}
  </div>`;
}

export function skeletonMessageMarkup() {
  return `<div class="skeleton-message" aria-hidden="true">
    <span class="skeleton skeleton--avatar"></span>
    <span class="skeleton-lines">
      <span class="skeleton skeleton--line skeleton--short"></span>
      <span class="skeleton skeleton--line"></span>
      <span class="skeleton skeleton--line skeleton--medium"></span>
    </span>
  </div>`;
}

export function typingTextMarkup(users = []) {
  if (!users.length) return "";
  if (users.length === 1) {
    return `<strong>${escapeHtml(users[0].displayName)}</strong> is typing`;
  }
  if (users.length === 2) {
    return `<strong>${escapeHtml(users[0].displayName)}</strong> and <strong>${escapeHtml(
      users[1].displayName,
    )}</strong> are typing`;
  }
  return `<strong>${escapeHtml(users[0].displayName)}</strong>, <strong>${escapeHtml(
    users[1].displayName,
  )}</strong> and ${pluralize(users.length - 2, "other")} are typing`;
}

export function unreadBadgeMarkup(count, options = {}) {
  const { mentions = false, className = "" } = options;
  if (!count) return "";
  return `<span class="unread-badge ${mentions ? "unread-badge--mention" : ""} ${className}" aria-label="${count} unread">${count > 99 ? "99+" : count}</span>`;
}

export function connectionLabel(mode) {
  return mode === "socket" ? "Live gateway" : "Local simulation";
}

export function getRoleColor(role, fallback = "var(--text-primary)") {
  return role?.color ?? fallback;
}

export function relativeVoiceStatus(latency = 36) {
  if (latency <= 45) return { label: "Excellent", tone: "excellent", icon: "bi-reception-4" };
  if (latency <= 80) return { label: "Good", tone: "good", icon: "bi-reception-3" };
  if (latency <= 130) return { label: "Fair", tone: "fair", icon: "bi-reception-2" };
  return { label: "Poor", tone: "poor", icon: "bi-reception-1" };
}

export function getStatusLabel(status) {
  return getStatusMeta(status).label;
}
