import {
  getMemberRoleNames,
  getTopRoleForUser,
  getVisibleStatus,
} from "../core/store.js";
import {
  escapeHtml,
  formatFullDate,
  formatRelative,
  getStatusMeta,
} from "../core/utils.js";
import { avatarMarkup, roleBadgeMarkup } from "./components/common.js";
import { normalizeHexColor } from "../core/validation.js";

const EMOJIS = [
  "😀", "😄", "😁", "😂", "🤣", "😊", "🙂", "😉", "😍", "🥰",
  "😎", "🤔", "🫠", "😴", "🥳", "🤯", "😤", "😭", "😱", "🤗",
  "👍", "👏", "🙌", "🤝", "🫶", "💪", "🙏", "👀", "🫡", "✌️",
  "💜", "💙", "💚", "💛", "🧡", "❤️", "🔥", "✨", "⭐", "🌟",
  "🎉", "🚀", "🎨", "🎧", "🎵", "🎮", "💻", "📌", "✅", "❌",
  "🌙", "☀️", "🌊", "🌱", "🍵", "☕", "🧠", "💡", "📎", "🗓️",
];

export class FloatingManager {
  constructor(store, options = {}) {
    this.store = store;
    this.root = document.getElementById("floating-root");
    this.options = options;
    this.context = null;
    this.mount();
  }

  mount() {
    document.addEventListener("pointerdown", (event) => {
      if (!this.context) return;
      if (event.target.closest("#floating-root")) return;
      if (event.target.closest('[data-action="open-profile"], [data-action="add-reaction"], [data-action="open-message-menu"], [data-action="open-emoji-picker"]')) {
        return;
      }
      this.close();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.context) this.close();
    });

    window.addEventListener("resize", () => this.close());
  }

  close() {
    this.context = null;
    this.root.innerHTML = "";
  }

  position(element, anchorRect, options = {}) {
    const { width = 320, align = "start", gap = 10 } = options;
    const margin = 12;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    let left = align === "end" ? anchorRect.right - width : anchorRect.left;
    if (align === "center") left = anchorRect.left + anchorRect.width / 2 - width / 2;
    left = Math.max(margin, Math.min(left, viewportWidth - width - margin));
    const estimatedHeight = element.offsetHeight || 320;
    let top = anchorRect.bottom + gap;
    if (top + estimatedHeight > viewportHeight - margin) {
      top = anchorRect.top - estimatedHeight - gap;
    }
    top = Math.max(margin, Math.min(top, viewportHeight - estimatedHeight - margin));
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }

  openProfile(userId, anchorElement) {
    const state = this.store.state;
    const user = state.data.users[userId];
    if (!user) return;
    const anchorRect = anchorElement?.getBoundingClientRect() ?? {
      left: window.innerWidth / 2 - 20,
      right: window.innerWidth / 2 + 20,
      top: window.innerHeight / 2,
      bottom: window.innerHeight / 2,
      width: 40,
      height: 40,
    };
    const status = getVisibleStatus(user);
    const statusMeta = getStatusMeta(status);
    const isSelf = user.id === state.data.currentUserId;
    const isFriend = state.data.friends.friends.includes(user.id);
    const incoming = state.data.friends.incoming.find((request) => request.userId === user.id);
    const outgoing = state.data.friends.outgoing.find((request) => request.userId === user.id);
    const activeServer = state.data.servers.find((server) => server.id === state.ui.activeServerId);
    const serverMember = activeServer?.members.find((member) => member.userId === user.id);
    const role = serverMember ? getTopRoleForUser(state, activeServer.id, user.id) : null;
    const roles = serverMember ? getMemberRoleNames(state, activeServer.id, user.id) : [];
    const mutualServers = state.data.servers.filter((server) =>
      server.members.some((member) => member.userId === user.id),
    ).length;

    this.context = { type: "profile", userId };
    const bannerColor = normalizeHexColor(user.bannerColor ?? user.accent, "#4b3ca8");
    const accentColor = normalizeHexColor(user.accent, "#8b7cff");
    const accentAlt = normalizeHexColor(user.accentAlt, "#35d6c5");
    this.root.innerHTML = `<div class="profile-popover" role="dialog" aria-label="${escapeHtml(user.displayName)} profile">
      <div class="profile-popover__banner" style="--profile-banner:${bannerColor};--profile-accent:${accentColor};--profile-accent-alt:${accentAlt}">
        <div class="profile-popover__banner-glow"></div>
        <button class="profile-popover__close" type="button" data-action="close-floating" aria-label="Close profile"><i class="bi bi-x-lg"></i></button>
      </div>
      <div class="profile-popover__body">
        <div class="profile-popover__avatar-row">
          ${avatarMarkup(user, { size: "xl", showStatus: true })}
          <div class="profile-popover__presence">
            <span class="presence-label presence-label--${status}">${statusMeta.label}</span>
            ${role ? roleBadgeMarkup(role) : ""}
          </div>
        </div>
        <div class="profile-popover__identity">
          <h3>${escapeHtml(user.displayName)}</h3>
          <p>@${escapeHtml(user.username)}${user.pronouns ? ` · ${escapeHtml(user.pronouns)}` : ""}</p>
          ${user.customStatus ? `<span class="profile-popover__custom">${escapeHtml(user.customStatus)}</span>` : ""}
        </div>
        ${user.bio ? `<p class="profile-popover__bio">${escapeHtml(user.bio)}</p>` : ""}
        <div class="profile-popover__meta-grid">
          <div><span>Member since</span><strong>${escapeHtml(formatFullDate(user.createdAt))}</strong></div>
          <div><span>Mutual servers</span><strong>${mutualServers}</strong></div>
        </div>
        ${roles.length ? `<div class="profile-popover__roles"><span>Roles</span><div>${roles.map((roleName) => {
          const roleData = activeServer?.roles.find((candidate) => candidate.name === roleName);
          return roleBadgeMarkup(roleData);
        }).join("")}</div></div>` : ""}
        <div class="profile-popover__actions">
          ${
            isSelf
              ? `<button class="btn btn-accent btn-sm" type="button" data-action="open-user-settings" data-section="profile"><i class="bi bi-pencil"></i> Edit profile</button>`
              : `<button class="btn btn-accent btn-sm" type="button" data-action="message-user" data-user-id="${user.id}"><i class="bi bi-chat-fill"></i> Message</button>`
          }
          ${
            !isSelf
              ? isFriend
                ? `<span class="profile-friend-chip"><i class="bi bi-check2"></i> Friend</span>`
                : incoming
                  ? `<button class="btn btn-success-soft btn-sm" type="button" data-action="accept-friend" data-request-id="${incoming.id}"><i class="bi bi-person-check"></i> Accept request</button>`
                  : outgoing
                    ? `<span class="profile-friend-chip"><i class="bi bi-hourglass-split"></i> Request sent</span>`
                    : `<button class="btn btn-outline-light btn-sm" type="button" data-action="profile-add-friend" data-user-id="${user.id}"><i class="bi bi-person-plus"></i> Add friend</button>`
              : ""
          }
        </div>
        <div class="profile-popover__footer">
          <i class="bi ${status === "offline" ? "bi-moon" : "bi-clock"}"></i>
          <span>${status === "offline" ? "Currently offline" : "Active now"}</span>
        </div>
      </div>
    </div>`;

    const popover = this.root.querySelector(".profile-popover");
    requestAnimationFrame(() => this.position(popover, anchorRect, { width: 328, align: "start" }));
  }

  openEmojiPicker(anchorElement, context = {}) {
    const anchorRect = anchorElement.getBoundingClientRect();
    this.context = { type: "emoji", ...context };
    this.root.innerHTML = `<div class="emoji-picker" role="dialog" aria-label="Choose an emoji">
      <div class="emoji-picker__header">
        <span>${context.mode === "composer" ? "Add an emoji" : "React with an emoji"}</span>
        <button class="icon-button icon-button--xs" type="button" data-action="close-floating" aria-label="Close"><i class="bi bi-x-lg"></i></button>
      </div>
      <div class="emoji-picker__grid">
        ${EMOJIS.map(
          (emoji) =>
            `<button class="emoji-button" type="button" data-action="pick-emoji" data-emoji="${emoji}" aria-label="Emoji ${emoji}">${emoji}</button>`,
        ).join("")}
      </div>
      <div class="emoji-picker__hint"><i class="bi bi-lightning-charge"></i> Tip: reactions update instantly for everyone in the room.</div>
    </div>`;
    const picker = this.root.querySelector(".emoji-picker");
    requestAnimationFrame(() =>
      this.position(picker, anchorRect, { width: 326, align: "end", gap: 8 }),
    );
  }

  openMessageMenu(messageId, anchorElement) {
    const state = this.store.state;
    const conversationId =
      state.ui.view === "server" ? state.ui.activeChannelId : state.ui.activeDmId;
    const message = state.data.messages[conversationId]?.find((entry) => entry.id === messageId);
    if (!message) return;
    const isMine = message.authorId === state.data.currentUserId;
    const canPin = this.store.canPinMessages(conversationId);
    const canDelete = isMine || this.store.canManageMessages(conversationId);
    const anchorRect = anchorElement.getBoundingClientRect();
    this.context = { type: "message-menu", messageId, conversationId };
    this.root.innerHTML = `<div class="message-menu" role="menu" aria-label="Message actions">
      <button class="message-menu__item" type="button" data-action="add-reaction" data-message-id="${messageId}"><i class="bi bi-emoji-smile"></i> Add reaction</button>
      <button class="message-menu__item" type="button" data-action="reply-message" data-message-id="${messageId}"><i class="bi bi-reply"></i> Reply</button>
      ${isMine ? `<button class="message-menu__item" type="button" data-action="edit-message" data-message-id="${messageId}"><i class="bi bi-pencil"></i> Edit message</button>` : ""}
      <div class="message-menu__divider"></div>
      ${canPin ? `<button class="message-menu__item" type="button" data-action="pin-message" data-message-id="${messageId}"><i class="bi ${message.pinned ? "bi-pin-angle-fill" : "bi-pin-angle"}"></i> ${message.pinned ? "Unpin message" : "Pin message"}</button>` : ""}
      <button class="message-menu__item" type="button" data-action="copy-message" data-message-id="${messageId}"><i class="bi bi-clipboard"></i> Copy text</button>
      <button class="message-menu__item" type="button" data-action="copy-message-id" data-message-id="${messageId}"><i class="bi bi-hash"></i> Copy message ID</button>
      ${canDelete ? `<div class="message-menu__divider"></div><button class="message-menu__item message-menu__item--danger" type="button" data-action="delete-message" data-message-id="${messageId}"><i class="bi bi-trash3"></i> Delete message</button>` : ""}
    </div>`;
    const menu = this.root.querySelector(".message-menu");
    requestAnimationFrame(() => this.position(menu, anchorRect, { width: 204, align: "end", gap: 6 }));
  }

  getContext() {
    return this.context;
  }
}
