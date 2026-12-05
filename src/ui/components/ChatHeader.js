import { getDmRecipients, getDmTitle, getVisibleStatus, resolveConversation } from "../../core/store.js";
import { escapeHtml, getStatusMeta } from "../../core/utils.js";
import { avatarMarkup, channelIconMarkup, connectionLabel, groupAvatarFromUsers } from "./common.js";

export class ChatHeader {
  constructor(store) {
    this.store = store;
    this.root = document.getElementById("channel-header");
    this.searchTimer = 0;
    this.mount();
  }

  mount() {
    this.root.addEventListener("input", (event) => {
      if (!event.target.matches("#channel-search")) return;
      const value = event.target.value;
      window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => {
        this.store.setSearchQuery(value.trim().slice(0, 160));
      }, 140);
    });

    this.root.addEventListener("keydown", (event) => {
      if (event.target.matches("#channel-search") && event.key === "Escape") {
        window.clearTimeout(this.searchTimer);
        event.target.value = "";
        this.store.setSearchQuery("");
        event.target.blur();
      }
    });
  }

  focusSearch() {
    const input = this.root.querySelector("#channel-search");
    input?.focus();
    input?.select();
  }

  render() {
    const state = this.store.state;
    if (state.ui.view === "server") {
      this.renderChannelHeader(state);
      return;
    }
    if (state.ui.view === "dm") {
      this.renderDmHeader(state);
      return;
    }
    this.renderHomeHeader(state);
  }

  renderChannelHeader(state) {
    const conversation = resolveConversation(state, state.ui.activeChannelId);
    if (!conversation) {
      this.root.innerHTML = "";
      return;
    }
    const { channel, server } = conversation;
    const muted = state.ui.mutedConversationIds.includes(channel.id);
    const pinnedCount = state.data.messages[channel.id]?.filter((message) => message.pinned).length ?? 0;
    const threadCount = state.data.messages[channel.id]?.filter((message) => message.threadCount > 0).length ?? 0;

    this.root.innerHTML = `
      <div class="chat-header__identity">
        <button class="mobile-nav-button icon-button" type="button" data-action="open-sidebar" aria-label="Open navigation" aria-controls="sidebar" aria-expanded="${state.ui.sidebarOpen}">
          <i class="bi bi-list"></i>
        </button>
        <span class="chat-header__channel-icon">${channelIconMarkup(channel)}</span>
        <div class="chat-header__copy">
          <h1>${escapeHtml(channel.name)}</h1>
          <p>${escapeHtml(channel.topic || "A quiet room for conversation.")}</p>
        </div>
        ${channel.isPrivate ? '<span class="header-chip"><i class="bi bi-lock-fill"></i> Private</span>' : ""}
      </div>
      <div class="chat-header__actions">
        <button class="icon-button ${state.ui.detailPanel === "threads" ? "is-active" : ""}" type="button" data-action="toggle-detail" data-panel="threads" aria-label="Threads" aria-controls="detail-panel" aria-expanded="${state.ui.detailPanel === "threads"}" data-tooltip="Threads">
          <i class="bi bi-chat-square-text"></i>
          ${threadCount ? `<span class="icon-count">${threadCount}</span>` : ""}
        </button>
        <button class="icon-button ${state.ui.detailPanel === "pinned" ? "is-active" : ""}" type="button" data-action="toggle-detail" data-panel="pinned" aria-label="Pinned messages" aria-controls="detail-panel" aria-expanded="${state.ui.detailPanel === "pinned"}" data-tooltip="Pinned messages">
          <i class="bi bi-pin-angle"></i>
          ${pinnedCount ? `<span class="icon-count">${pinnedCount}</span>` : ""}
        </button>
        <button class="icon-button ${muted ? "is-active-danger" : ""}" type="button" data-action="toggle-conversation-mute" data-conversation-id="${channel.id}" aria-label="${muted ? "Unmute channel" : "Mute channel"}" data-tooltip="${muted ? "Unmute notifications" : "Notification settings"}">
          <i class="bi ${muted ? "bi-bell-slash" : "bi-bell"}"></i>
        </button>
        <button class="icon-button mobile-detail-button" type="button" data-action="toggle-detail" data-panel="details" aria-label="Channel details" data-tooltip="Channel details">
          <i class="bi bi-info-circle"></i>
        </button>
        <button class="icon-button mobile-search-button" type="button" data-action="open-quick-switcher" aria-label="Quick switcher" data-tooltip="Quick switcher">
          <i class="bi bi-search"></i>
        </button>
        <button class="icon-button ${state.ui.memberListOpen ? "is-active" : ""}" type="button" data-action="toggle-members" aria-label="Toggle member list" aria-controls="member-panel" aria-expanded="${Boolean(state.ui.memberListOpen || state.ui.mobileMembersOpen)}" data-tooltip="Member list">
          <i class="bi bi-people"></i>
        </button>
        <label class="header-search" aria-label="Search messages">
          <i class="bi bi-search" aria-hidden="true"></i>
          <input id="channel-search" type="search" placeholder="Search ${escapeHtml(server.name)}" value="${escapeHtml(state.ui.searchQuery)}" autocomplete="off" spellcheck="false" />
          <kbd>Ctrl K</kbd>
        </label>
      </div>
    `;
  }

  renderDmHeader(state) {
    const conversation = resolveConversation(state, state.ui.activeDmId);
    if (!conversation) {
      this.root.innerHTML = "";
      return;
    }
    const { dm, topic } = conversation;
    const recipients = getDmRecipients(state, dm);
    const title = getDmTitle(state, dm);
    const muted = state.ui.mutedConversationIds.includes(dm.id);
    const pinnedCount = state.data.messages[dm.id]?.filter((message) => message.pinned).length ?? 0;
    const threadCount = state.data.messages[dm.id]?.filter((message) => message.threadCount > 0).length ?? 0;
    const activeRecipient = recipients[0];
    const status = activeRecipient ? getVisibleStatus(activeRecipient) : "offline";
    const statusMeta = getStatusMeta(status);

    this.root.innerHTML = `
      <div class="chat-header__identity">
        <button class="mobile-nav-button icon-button" type="button" data-action="open-sidebar" aria-label="Open navigation" aria-controls="sidebar" aria-expanded="${state.ui.sidebarOpen}">
          <i class="bi bi-list"></i>
        </button>
        <span class="chat-header__dm-avatar">
          ${
            dm.type === "group"
              ? groupAvatarFromUsers(recipients, "sm")
              : `<button class="avatar-button" type="button" data-action="open-profile" data-user-id="${activeRecipient?.id ?? ""}">${avatarMarkup(activeRecipient, { size: "sm" })}</button>`
          }
        </span>
        <div class="chat-header__copy">
          <h1>${escapeHtml(title)}</h1>
          <p>
            ${
              dm.type === "group"
                ? `${dm.userIds.length} members`
                : `<span class="presence-inline presence-inline--${status}"></span>${escapeHtml(statusMeta.label)}${topic ? ` · ${escapeHtml(topic)}` : ""}`
            }
          </p>
        </div>
      </div>
      <div class="chat-header__actions">
        <button class="icon-button ${state.ui.detailPanel === "threads" ? "is-active" : ""}" type="button" data-action="toggle-detail" data-panel="threads" aria-label="Threads" aria-controls="detail-panel" aria-expanded="${state.ui.detailPanel === "threads"}" data-tooltip="Threads">
          <i class="bi bi-chat-square-text"></i>
          ${threadCount ? `<span class="icon-count">${threadCount}</span>` : ""}
        </button>
        <button class="icon-button ${state.ui.detailPanel === "pinned" ? "is-active" : ""}" type="button" data-action="toggle-detail" data-panel="pinned" aria-label="Pinned messages" aria-controls="detail-panel" aria-expanded="${state.ui.detailPanel === "pinned"}" data-tooltip="Pinned messages">
          <i class="bi bi-pin-angle"></i>
          ${pinnedCount ? `<span class="icon-count">${pinnedCount}</span>` : ""}
        </button>
        <button class="icon-button ${muted ? "is-active-danger" : ""}" type="button" data-action="toggle-conversation-mute" data-conversation-id="${dm.id}" aria-label="${muted ? "Unmute conversation" : "Mute conversation"}" data-tooltip="${muted ? "Unmute notifications" : "Mute notifications"}">
          <i class="bi ${muted ? "bi-bell-slash" : "bi-bell"}"></i>
        </button>
        <button class="icon-button ${state.ui.detailPanel === "details" ? "is-active" : ""}" type="button" data-action="toggle-detail" data-panel="details" aria-label="Conversation details" data-tooltip="Conversation details">
          <i class="bi bi-info-circle"></i>
        </button>
        <button class="icon-button mobile-search-button" type="button" data-action="open-quick-switcher" aria-label="Quick switcher" data-tooltip="Quick switcher">
          <i class="bi bi-search"></i>
        </button>
        <label class="header-search" aria-label="Search messages">
          <i class="bi bi-search" aria-hidden="true"></i>
          <input id="channel-search" type="search" placeholder="Search conversation" value="${escapeHtml(state.ui.searchQuery)}" autocomplete="off" spellcheck="false" />
          <kbd>Ctrl K</kbd>
        </label>
      </div>
    `;
  }

  renderHomeHeader(state) {
    const titles = {
      friends: { title: "Friends", subtitle: "Your people, one click away." },
      activity: { title: "Activity", subtitle: "See what your community is doing right now." },
      requests: { title: "Message Requests", subtitle: "A considered inbox for new conversations." },
    };
    const copy = titles[state.ui.view] ?? titles.friends;
    this.root.innerHTML = `
      <div class="chat-header__identity">
        <button class="mobile-nav-button icon-button" type="button" data-action="open-sidebar" aria-label="Open navigation" aria-controls="sidebar" aria-expanded="${state.ui.sidebarOpen}">
          <i class="bi bi-list"></i>
        </button>
        <span class="chat-header__channel-icon chat-header__channel-icon--home"><i class="bi bi-house-door-fill"></i></span>
        <div class="chat-header__copy">
          <h1>${copy.title}</h1>
          <p>${copy.subtitle}</p>
        </div>
      </div>
      <div class="chat-header__actions">
        <span class="connection-pill ${state.runtime.socketConnected ? "is-live" : ""}">
          <span class="connection-orb ${state.runtime.socketConnected ? "is-live" : ""}"></span>
          ${connectionLabel(state.runtime.connectionMode)}
        </span>
        <button class="icon-button" type="button" data-action="open-shortcuts" aria-label="Keyboard shortcuts" data-tooltip="Keyboard shortcuts">
          <i class="bi bi-keyboard"></i>
        </button>
        <button class="icon-button mobile-search-button" type="button" data-action="open-quick-switcher" aria-label="Quick switcher" data-tooltip="Quick switcher">
          <i class="bi bi-search"></i>
        </button>
        <button class="icon-button" type="button" data-action="open-user-settings" aria-label="User settings" data-tooltip="User settings">
          <i class="bi bi-gear"></i>
        </button>
      </div>
    `;
  }
}
