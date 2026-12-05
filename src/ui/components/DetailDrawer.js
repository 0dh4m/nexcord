import {
  getDmRecipients,
  getDmTitle,
  getVisibleStatus,
  resolveConversation,
} from "../../core/store.js";
import {
  escapeHtml,
  formatFullDate,
  formatRelative,
  formatTime,
  stripMarkdown,
  truncate,
} from "../../core/utils.js";
import {
  avatarMarkup,
  channelIconMarkup,
  emptyStateMarkup,
  groupAvatarFromUsers,
} from "./common.js";

function renderPinned(state, conversation) {
  const messages = state.data.messages[conversation.id] ?? [];
  const pinned = messages.filter((message) => message.pinned);
  return `
    <div class="detail-drawer__header">
      <div><span class="eyebrow">Saved context</span><h2>Pinned messages <span>${pinned.length}</span></h2></div>
      <button class="icon-button icon-button--sm" type="button" data-action="toggle-detail" data-panel="pinned" aria-label="Close pinned messages"><i class="bi bi-x-lg"></i></button>
    </div>
    <div class="detail-drawer__scroll">
      ${
        pinned.length
          ? pinned
              .map((message) => {
                const author = state.data.users[message.authorId];
                return `
                  <article class="pinned-card">
                    <div class="pinned-card__top">
                      ${avatarMarkup(author, { size: "xs" })}
                      <div><strong>${escapeHtml(author?.displayName ?? "Unknown")}</strong><span>${escapeHtml(formatTime(message.createdAt))}</span></div>
                      <button class="icon-button icon-button--xs" type="button" data-action="pin-message" data-message-id="${message.id}" aria-label="Unpin message" data-tooltip="Unpin"><i class="bi bi-pin-angle-fill"></i></button>
                    </div>
                    <p>${escapeHtml(truncate(stripMarkdown(message.content) || "Attachment", 220))}</p>
                    <button class="btn btn-sm btn-ghost" type="button" data-action="jump-to-message" data-message-id="${message.id}" data-conversation-id="${conversation.id}"><i class="bi bi-arrow-right-short"></i> Jump</button>
                  </article>
                `;
              })
              .join("")
          : emptyStateMarkup({
              icon: "bi-pin-angle",
              title: "Nothing pinned yet",
              description: "Pin useful messages from a message's action menu and they'll stay easy to find.",
            })
      }
    </div>
    <div class="detail-drawer__footer"><span>Pins are visible to everyone in this conversation.</span></div>
  `;
}

function renderThreads(state, conversation) {
  const messages = (state.data.messages[conversation.id] ?? []).filter(
    (message) => message.threadCount > 0,
  );
  return `
    <div class="detail-drawer__header">
      <div><span class="eyebrow">Ongoing conversations</span><h2>Threads <span>${messages.length}</span></h2></div>
      <button class="icon-button icon-button--sm" type="button" data-action="toggle-detail" data-panel="threads" aria-label="Close threads"><i class="bi bi-x-lg"></i></button>
    </div>
    <div class="detail-drawer__scroll">
      ${
        messages.length
          ? messages
              .map((message) => {
                const author = state.data.users[message.authorId];
                return `
                  <button class="thread-card" type="button" data-action="jump-to-message" data-message-id="${message.id}" data-conversation-id="${conversation.id}">
                    <div class="thread-card__top">
                      <span class="thread-card__icon"><i class="bi bi-chat-square-text"></i></span>
                      <span class="thread-card__title">${escapeHtml(truncate(stripMarkdown(message.content) || "Attachment", 70))}</span>
                      <span class="thread-card__count">${message.threadCount}</span>
                    </div>
                    <div class="thread-card__meta">
                      ${avatarMarkup(author, { size: "xs", showStatus: false })}
                      <span>Started by ${escapeHtml(author?.displayName ?? "Unknown")}</span>
                      <span>·</span>
                      <span>${escapeHtml(formatRelative(message.createdAt))}</span>
                      <i class="bi bi-arrow-up-right"></i>
                    </div>
                  </button>
                `;
              })
              .join("")
          : emptyStateMarkup({
              icon: "bi-chat-square-text",
              title: "No threads yet",
              description: "When a message starts a longer side conversation, it will be collected here.",
            })
      }
    </div>
    <div class="detail-drawer__footer"><span>Select a thread to jump to its parent message.</span></div>
  `;
}

function renderConditionalList(items, emptyText) {
  if (!items.length) return `<p class="detail-empty-copy">${emptyText}</p>`;
  return `<div class="detail-member-list">${items.join("")}</div>`;
}

function renderDetails(state, conversation) {
  const muted = state.ui.mutedConversationIds.includes(conversation.id);
  if (conversation.kind === "channel") {
    const { channel, server } = conversation;
    return `
      <div class="detail-drawer__header">
        <div><span class="eyebrow">Channel details</span><h2>About this room</h2></div>
        <button class="icon-button icon-button--sm" type="button" data-action="toggle-detail" data-panel="details" aria-label="Close details"><i class="bi bi-x-lg"></i></button>
      </div>
      <div class="detail-drawer__scroll">
        <div class="detail-hero">
          <span class="detail-hero__icon">${channelIconMarkup(channel)}</span>
          <h3>${escapeHtml(channel.name)}</h3>
          <p>${escapeHtml(channel.topic || "A quiet room for conversation.")}</p>
        </div>
        <dl class="detail-facts">
          <div><dt><i class="bi bi-hash"></i> Type</dt><dd>${escapeHtml(channel.type === "announcement" ? "Announcement channel" : channel.type === "voice" ? "Voice channel" : channel.type === "stage" ? "Stage channel" : "Text channel")}</dd></div>
          <div><dt><i class="bi bi-people"></i> Server</dt><dd>${escapeHtml(server.name)} · ${server.members.length} members</dd></div>
          <div><dt><i class="bi bi-calendar3"></i> Created</dt><dd>${escapeHtml(formatFullDate(channel.createdAt))}</dd></div>
          <div><dt><i class="bi bi-stopwatch"></i> Slow mode</dt><dd>${channel.slowmode ? `${channel.slowmode} seconds` : "Off"}</dd></div>
        </dl>
        <div class="detail-settings">
          <button class="detail-setting-row" type="button" data-action="toggle-conversation-mute" data-conversation-id="${channel.id}">
            <span><i class="bi ${muted ? "bi-bell-slash" : "bi-bell"}"></i><span><strong>Notifications</strong><small>${muted ? "Muted" : "All messages"}</small></span></span>
            <span class="detail-switch ${muted ? "" : "is-on"}" aria-hidden="true"></span>
          </button>
          <button class="detail-setting-row" type="button" data-action="toggle-members">
            <span><i class="bi bi-people"></i><span><strong>Member list</strong><small>See who is in the server</small></span></span>
            <i class="bi bi-chevron-right"></i>
          </button>
          <button class="detail-setting-row" type="button" data-action="open-invite" data-server-id="${server.id}">
            <span><i class="bi bi-person-plus"></i><span><strong>Invite people</strong><small>Share this community</small></span></span>
            <i class="bi bi-chevron-right"></i>
          </button>
        </div>
        <div class="detail-permission-note">
          <i class="bi bi-shield-check"></i>
          <p>Your <strong>${escapeHtml(state.data.users[state.data.currentUserId].displayName)}</strong> account can view and send messages here.</p>
        </div>
      </div>
      <div class="detail-drawer__footer"><span>Channel ID · ${escapeHtml(channel.id)}</span></div>
    `;
  }

  const recipients = getDmRecipients(state, conversation.dm);
  const people = [state.data.users[state.data.currentUserId], ...recipients].filter(Boolean);
  return `
    <div class="detail-drawer__header">
      <div><span class="eyebrow">Conversation details</span><h2>${escapeHtml(getDmTitle(state, conversation.dm))}</h2></div>
      <button class="icon-button icon-button--sm" type="button" data-action="toggle-detail" data-panel="details" aria-label="Close details"><i class="bi bi-x-lg"></i></button>
    </div>
    <div class="detail-drawer__scroll">
      <div class="detail-hero detail-hero--dm">
        <div>${conversation.dm.type === "group" ? groupAvatarFromUsers(recipients, "xl") : avatarMarkup(recipients[0], { size: "xl" })}</div>
        <h3>${escapeHtml(getDmTitle(state, conversation.dm))}</h3>
        <p>${conversation.dm.type === "group" ? `${conversation.dm.userIds.length} members` : `@${escapeHtml(recipients[0]?.username ?? "unknown")}`}</p>
      </div>
      <dl class="detail-facts">
        <div><dt><i class="bi bi-chat-dots"></i> Type</dt><dd>${conversation.dm.type === "group" ? "Group direct message" : "Direct message"}</dd></div>
        <div><dt><i class="bi bi-activity"></i> Last activity</dt><dd>${escapeHtml(formatRelative(conversation.dm.lastActivityAt))}</dd></div>
        <div><dt><i class="bi bi-shield-check"></i> Privacy</dt><dd>Only participants</dd></div>
      </dl>
      <div class="detail-section-title">Participants <span>${people.length}</span></div>
      ${renderConditionalList(
        people.map(
          (user) => `<button class="detail-person" type="button" data-action="open-profile" data-user-id="${user.id}">
            ${avatarMarkup(user, { size: "sm" })}
            <span><strong>${escapeHtml(user.displayName)}</strong><small>${escapeHtml(getVisibleStatus(user) === "offline" ? "Offline" : user.customStatus || "Online")}</small></span>
            ${user.id === state.data.currentUserId ? '<span class="detail-you">You</span>' : ""}
          </button>`,
        ),
        "No participants found.",
      )}
      <div class="detail-settings">
        <button class="detail-setting-row" type="button" data-action="toggle-conversation-mute" data-conversation-id="${conversation.id}">
          <span><i class="bi ${muted ? "bi-bell-slash" : "bi-bell"}"></i><span><strong>Notifications</strong><small>${muted ? "Muted" : "All messages"}</small></span></span>
          <span class="detail-switch ${muted ? "" : "is-on"}" aria-hidden="true"></span>
        </button>
        ${
          conversation.dm.type === "dm"
            ? `<button class="detail-setting-row" type="button" data-action="create-group-with" data-user-id="${recipients[0]?.id ?? ""}">
                <span><i class="bi bi-person-plus"></i><span><strong>Add people</strong><small>Start a group conversation</small></span></span>
                <i class="bi bi-chevron-right"></i>
              </button>`
            : ""
        }
      </div>
      <div class="detail-permission-note">
        <i class="bi bi-lock"></i>
        <p>This conversation is private. Messages are only visible to its participants.</p>
      </div>
    </div>
    <div class="detail-drawer__footer"><span>Conversation ID · ${escapeHtml(conversation.dm.id)}</span></div>
  `;
}

export class DetailDrawer {
  constructor(store) {
    this.store = store;
    this.root = document.getElementById("detail-panel");
    this.workspaceBody = document.getElementById("workspace-body");
  }

  render() {
    const state = this.store.state;
    const panel = state.ui.detailPanel;
    this.root.classList.toggle("is-open", Boolean(panel));
    this.workspaceBody.classList.toggle("has-detail", Boolean(panel));

    if (!panel) {
      this.root.innerHTML = "";
      return;
    }

    const conversation = resolveConversation(
      state,
      state.ui.view === "server" ? state.ui.activeChannelId : state.ui.activeDmId,
    );
    if (!conversation) {
      this.root.innerHTML = "";
      return;
    }

    if (panel === "pinned") this.root.innerHTML = renderPinned(state, conversation);
    else if (panel === "threads") this.root.innerHTML = renderThreads(state, conversation);
    else this.root.innerHTML = renderDetails(state, conversation);
  }
}
