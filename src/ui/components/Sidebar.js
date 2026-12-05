import {
  getDmRecipients,
  getDmTitle,
  getDmUnread,
  getServerUnread,
  getVisibleStatus,
} from "../../core/store.js";
import {
  escapeHtml,
  formatRelative,
  getStatusMeta,
  stripMarkdown,
  truncate,
} from "../../core/utils.js";
import {
  avatarMarkup,
  channelIconMarkup,
  groupAvatarFromUsers,
  serverIconMarkup,
  unreadBadgeMarkup,
} from "./common.js";
import { PERMISSIONS, hasPermission } from "../../core/permissions.js";
import { normalizeHexColor } from "../../core/validation.js";

function renderDmPreview(state, dm) {
  const messages = state.data.messages[dm.id] ?? [];
  const last = messages[messages.length - 1];
  if (!last) return dm.type === "group" ? "Group conversation" : "No messages yet";
  const author = state.data.users[last.authorId];
  const prefix =
    dm.type === "group" && author && author.id !== state.data.currentUserId
      ? `${author.displayName.split(" ")[0]}: `
      : author?.id === state.data.currentUserId
        ? "You: "
        : "";
  const text = last.content
    ? stripMarkdown(last.content)
    : last.attachments?.length
      ? "Sent an attachment"
      : "Message";
  return `${prefix}${truncate(text, 44)}`;
}

function renderVoiceParticipants(state, channel) {
  if (!channel.voiceUserIds?.length) return "";
  return `<div class="voice-participants" aria-label="Voice participants">
    ${channel.voiceUserIds
      .slice(0, 4)
      .map((userId) => {
        const user = state.data.users[userId];
        const speaking =
          state.voice.connected &&
          state.voice.channelId === channel.id &&
          state.voice.speakingUserId === userId;
        return `<span class="voice-participant ${speaking ? "is-speaking" : ""}" title="${escapeHtml(
          user?.displayName ?? "Member",
        )}">${avatarMarkup(user, { size: "xs", showStatus: false })}</span>`;
      })
      .join("")}
    ${channel.voiceUserIds.length > 4 ? `<span class="voice-participant-more">+${channel.voiceUserIds.length - 4}</span>` : ""}
    <span class="voice-live-label"><span class="voice-live-dot"></span>${channel.voiceUserIds.length} in voice</span>
  </div>`;
}

function renderChannelRow(state, server, channel) {
  const active =
    state.ui.view === "server" &&
    state.ui.activeServerId === server.id &&
    state.ui.activeChannelId === channel.id;
  const connectedVoice = state.voice.connected && state.voice.channelId === channel.id;
  const isVoice = channel.type === "voice" || channel.type === "stage";
  const isMuted = state.ui.mutedConversationIds.includes(channel.id);

  return `
    <div class="channel-group">
      <button
        class="channel-row ${active ? "is-active" : ""} ${connectedVoice ? "is-voice-connected" : ""} ${channel.unread ? "has-unread" : ""}"
        type="button"
        data-action="${isVoice ? "join-voice" : "select-channel"}"
        data-channel-id="${channel.id}"
        ${isVoice ? `data-server-id="${server.id}"` : ""}
        aria-current="${active ? "page" : "false"}"
        data-tooltip="${escapeHtml(isVoice ? `Join ${channel.name}` : channel.topic || channel.name)}"
      >
        ${channelIconMarkup(channel)}
        <span class="channel-row__name">${escapeHtml(channel.name)}</span>
        ${channel.isPrivate ? '<i class="bi bi-lock-fill channel-lock" aria-label="Private channel"></i>' : ""}
        ${isMuted ? '<i class="bi bi-bell-slash channel-muted" aria-label="Muted"></i>' : ""}
        ${channel.mentions ? unreadBadgeMarkup(channel.mentions, { mentions: true, className: "channel-badge" }) : channel.unread ? '<span class="channel-unread-dot" aria-hidden="true"></span>' : ""}
        ${
          isVoice
            ? `<span class="channel-join-hint" aria-hidden="true"><i class="bi bi-headset"></i></span>`
            : `<span class="channel-hover-actions" aria-hidden="true"><i class="bi bi-gear"></i></span>`
        }
      </button>
      ${isVoice ? renderVoiceParticipants(state, channel) : ""}
    </div>
  `;
}

function renderServerView(state) {
  const server = state.data.servers.find((candidate) => candidate.id === state.ui.activeServerId);
  if (!server) {
    return `<div class="sidebar-empty">${avatarMarkup(null, { size: "md" })}<p>Select a server to begin.</p></div>`;
  }
  const unread = getServerUnread(state, server.id);
  const currentUserId = state.data.currentUserId;
  const canManageServer = hasPermission(server, currentUserId, PERMISSIONS.manageServer);
  const canManageChannels = hasPermission(server, currentUserId, PERMISSIONS.manageChannels);
  const canOpenSettings =
    canManageServer ||
    hasPermission(server, currentUserId, PERMISSIONS.manageRoles) ||
    hasPermission(server, currentUserId, PERMISSIONS.kickMembers) ||
    hasPermission(server, currentUserId, PERMISSIONS.timeoutMembers);
  const bannerColor = normalizeHexColor(server.color, "#7c6cff");

  return `
    <div class="sidebar-header dropdown">
      <button
        class="sidebar-header__button"
        type="button"
        data-bs-toggle="dropdown"
        aria-expanded="false"
        aria-label="Server menu"
      >
        <span class="sidebar-header__mark">${serverIconMarkup(server, "sm")}</span>
        <span class="sidebar-header__copy">
          <strong>${escapeHtml(server.name)}</strong>
          <span>${server.members.length} members · ${unread.unread ? `${unread.unread} unread` : "All caught up"}</span>
        </span>
        <i class="bi bi-chevron-down sidebar-header__chevron" aria-hidden="true"></i>
      </button>
      <ul class="dropdown-menu dropdown-menu-dark sidebar-dropdown">
        ${canOpenSettings ? `<li><button class="dropdown-item" type="button" data-action="open-server-settings" data-server-id="${server.id}"><i class="bi bi-sliders2"></i> Server Settings</button></li>` : ""}
        ${canManageChannels ? `<li><button class="dropdown-item" type="button" data-action="open-create-channel" data-server-id="${server.id}"><i class="bi bi-plus-square"></i> Create Channel</button></li>
        <li><button class="dropdown-item" type="button" data-action="open-create-category" data-server-id="${server.id}"><i class="bi bi-folder-plus"></i> Create Category</button></li>` : ""}
        ${canManageServer ? `<li><button class="dropdown-item" type="button" data-action="open-invite" data-server-id="${server.id}"><i class="bi bi-person-plus"></i> Invite People</button></li>` : ""}
        <li><button class="dropdown-item" type="button" data-action="mute-server" data-server-id="${server.id}"><i class="bi bi-bell-slash"></i> Notification Settings</button></li>
        <li><hr class="dropdown-divider"></li>
        <li><button class="dropdown-item text-danger" type="button" data-action="leave-server" data-server-id="${server.id}"><i class="bi bi-box-arrow-right"></i> Leave Server</button></li>
      </ul>
      <button class="sidebar-close icon-button" type="button" data-action="close-sidebar" aria-label="Close navigation">
        <i class="bi bi-x-lg"></i>
      </button>
    </div>

    <div class="server-banner">
      <div class="server-banner__glow" style="--banner-color:${bannerColor}"></div>
      <div class="server-banner__content">
        <span class="server-banner__label">Community hub</span>
        <p>${escapeHtml(server.description)}</p>
      </div>
      <span class="boost-pill" data-tooltip="Server boost level">
        <i class="bi bi-stars" aria-hidden="true"></i> ${server.boostLevel ?? 0}
      </span>
    </div>

    <nav class="channel-scroll" aria-label="${escapeHtml(server.name)} channels">
      ${server.categories
        .map((category) => {
          const channels = server.channels.filter((channel) => channel.categoryId === category.id);
          return `
            <section class="channel-category ${category.collapsed ? "is-collapsed" : ""}">
              <div class="category-header">
                <button
                  class="category-toggle"
                  type="button"
                  data-action="toggle-category"
                  data-category-id="${category.id}"
                  aria-expanded="${!category.collapsed}"
                >
                  <i class="bi bi-chevron-down category-chevron" aria-hidden="true"></i>
                  <span>${escapeHtml(category.name)}</span>
                </button>
                <button
                  class="category-add"
                  type="button"
                  data-action="open-create-channel"
                  data-server-id="${server.id}"
                  data-category-id="${category.id}"
                  aria-label="Create channel in ${escapeHtml(category.name)}"
                  data-tooltip="Create channel"
                  ${canManageChannels ? "" : "hidden"}
                ><i class="bi bi-plus-lg"></i></button>
              </div>
              ${category.collapsed ? "" : `<div class="channel-list">${channels.map((channel) => renderChannelRow(state, server, channel)).join("")}</div>`}
            </section>
          `;
        })
        .join("")}
      ${canManageChannels ? `<button class="sidebar-footer-action" type="button" data-action="open-create-channel" data-server-id="${server.id}">
        <i class="bi bi-plus-circle" aria-hidden="true"></i>
        <span>Create a channel</span>
      </button>` : ""}
    </nav>
  `;
}

function renderHomeView(state) {
  const sortedDms = [...state.data.dms].sort(
    (first, second) => (second.lastActivityAt ?? 0) - (first.lastActivityAt ?? 0),
  );
  const friendCount = state.data.friends.friends.length;
  const onlineFriends = state.data.friends.friends.filter((userId) => {
    const user = state.data.users[userId];
    return user && getVisibleStatus(user) !== "offline";
  }).length;
  const dmUnread = getDmUnread(state);
  const requestCount = state.data.messageRequests.length;

  return `
    <div class="sidebar-header sidebar-header--home">
      <div class="sidebar-header__button sidebar-header__button--static">
        <span class="home-mark">${avatarMarkup(state.data.users[state.data.currentUserId], {
          size: "sm",
          showStatus: false,
        })}</span>
        <span class="sidebar-header__copy">
          <strong>Messages</strong>
          <span>${onlineFriends} of ${friendCount} friends online</span>
        </span>
      </div>
      <button class="icon-button" type="button" data-action="open-group-dm" aria-label="Create a group message" data-tooltip="New group message">
        <i class="bi bi-pencil-square"></i>
      </button>
      <button class="sidebar-close icon-button" type="button" data-action="close-sidebar" aria-label="Close navigation">
        <i class="bi bi-x-lg"></i>
      </button>
    </div>

    <div class="home-quick-nav">
      <button class="quick-nav-row ${state.ui.view === "friends" ? "is-active" : ""}" type="button" data-action="select-home" data-view="friends">
        <span class="quick-nav-icon"><i class="bi bi-people"></i></span>
        <span>Friends</span>
        <span class="quick-nav-count">${onlineFriends}</span>
      </button>
      <button class="quick-nav-row ${state.ui.view === "activity" ? "is-active" : ""}" type="button" data-action="select-home" data-view="activity">
        <span class="quick-nav-icon"><i class="bi bi-activity"></i></span>
        <span>Activity</span>
        <span class="quick-nav-spark"><i class="bi bi-stars"></i></span>
      </button>
      <button class="quick-nav-row ${state.ui.view === "requests" ? "is-active" : ""}" type="button" data-action="select-home" data-view="requests">
        <span class="quick-nav-icon"><i class="bi bi-inbox"></i></span>
        <span>Message Requests</span>
        ${requestCount ? `<span class="quick-nav-badge">${requestCount}</span>` : ""}
      </button>
    </div>

    <div class="dm-section-header">
      <span>Direct Messages</span>
      <div class="dm-section-actions">
        ${dmUnread.mentions ? `<span class="dm-mention-hint">${dmUnread.mentions} mention${dmUnread.mentions === 1 ? "" : "s"}</span>` : ""}
        <button type="button" class="icon-button icon-button--sm" data-action="open-group-dm" aria-label="New group message" data-tooltip="New group message">
          <i class="bi bi-plus-lg"></i>
        </button>
      </div>
    </div>

    <nav class="dm-list" aria-label="Direct messages">
      ${sortedDms
        .map((dm) => {
          const recipients = getDmRecipients(state, dm);
          const active = state.ui.view === "dm" && state.ui.activeDmId === dm.id;
          const title = getDmTitle(state, dm);
          const preview = renderDmPreview(state, dm);
          const online = recipients.some((user) => getVisibleStatus(user) !== "offline");
          const status = online ? "online" : recipients[0] ? getVisibleStatus(recipients[0]) : "offline";
          return `
            <button
              class="dm-row ${active ? "is-active" : ""} ${dm.unread ? "has-unread" : ""}"
              type="button"
              data-action="open-dm"
              data-dm-id="${dm.id}"
              aria-current="${active ? "page" : "false"}"
            >
              <span class="dm-row__avatar">
                ${
                  dm.type === "group"
                    ? groupAvatarFromUsers(recipients, "md")
                    : avatarMarkup(recipients[0], { size: "md", showStatus: true })
                }
              </span>
              <span class="dm-row__body">
                <span class="dm-row__top">
                  <span class="dm-row__name">${escapeHtml(title)}</span>
                  ${dm.unread ? unreadBadgeMarkup(dm.mentions || dm.unread, { mentions: Boolean(dm.mentions), className: "dm-badge" }) : ""}
                </span>
                <span class="dm-row__preview">${escapeHtml(preview)}</span>
              </span>
              ${dm.type === "group" ? `<span class="dm-group-count">${dm.userIds.length}</span>` : ""}
            </button>
          `;
        })
        .join("")}
      ${sortedDms.length ? "" : '<p class="sidebar-empty-copy">No conversations yet. Start one with a friend.</p>'}
    </nav>
    <div class="sidebar-home-footer">
      <span>${state.runtime.connectionMode === "socket" ? "Live gateway" : "Local simulation"}</span>
      <span class="connection-orb ${state.runtime.socketConnected ? "is-live" : ""}" aria-hidden="true"></span>
    </div>
  `;
}

function renderVoiceConnection(state) {
  if (!state.voice.connected) return "";
  const server = state.data.servers.find((candidate) => candidate.id === state.voice.serverId);
  const channel = server?.channels.find((candidate) => candidate.id === state.voice.channelId);
  const participants = state.voice.participants
    .map((participant) => state.data.users[participant.userId])
    .filter(Boolean)
    .slice(0, 3);

  return `
    <div class="voice-connection">
      <div class="voice-connection__top">
        <span class="voice-connection__signal" aria-hidden="true"><i class="bi bi-reception-4"></i></span>
        <div class="voice-connection__copy">
          <strong>${state.voice.connecting ? "Connecting…" : "Voice connected"}</strong>
          <span>${escapeHtml(channel?.name ?? "Voice channel")} · ${escapeHtml(server?.name ?? "NexCord")}</span>
        </div>
        <span class="voice-quality-dot ${state.voice.connecting ? "is-connecting" : ""}" aria-label="Connection quality"></span>
      </div>
      <div class="voice-connection__bottom">
        <div class="voice-connection__people">
          ${participants.map((user) => avatarMarkup(user, { size: "xs", showStatus: false })).join("")}
          <span>${state.voice.participants.length} connected</span>
        </div>
        <div class="voice-connection__actions">
          <button class="icon-button icon-button--xs ${state.ui.voiceDockCollapsed ? "" : "is-active"}" type="button" data-action="toggle-voice-dock" aria-label="Toggle voice stage" data-tooltip="Voice stage">
            <i class="bi bi-grid-3x3-gap-fill"></i>
          </button>
          <button class="icon-button icon-button--xs icon-button--danger" type="button" data-action="leave-voice" aria-label="Disconnect from voice" data-tooltip="Disconnect">
            <i class="bi bi-telephone-x"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderUserBar(state) {
  const user = state.data.users[state.data.currentUserId];
  const status = getVisibleStatus(user);
  const statusMeta = getStatusMeta(user?.status ?? status);
  const speaking =
    state.voice.connected && state.voice.speakingUserId === state.data.currentUserId;
  return `
    <div class="user-bar">
      <button class="user-bar__profile" type="button" data-action="open-profile" data-user-id="${user.id}" aria-label="Open your profile">
        <span class="user-bar__avatar ${speaking ? "is-speaking" : ""}">
          ${avatarMarkup(user, { size: "md", showStatus: true })}
        </span>
        <span class="user-bar__copy">
          <strong>${escapeHtml(user.displayName)}</strong>
          <span>${escapeHtml(user.customStatus || `@${user.username}`)}</span>
        </span>
      </button>
      <div class="user-bar__controls">
        <button
          class="icon-button icon-button--sm ${state.voice.muted ? "is-active-danger" : ""}"
          type="button"
          data-action="toggle-mute"
          aria-label="${state.voice.muted ? "Unmute microphone" : "Mute microphone"}"
          data-tooltip="${state.voice.muted ? "Unmute" : "Mute"} (Ctrl+Shift+M)"
        >
          <i class="bi ${state.voice.muted ? "bi-mic-mute-fill" : "bi-mic-fill"}"></i>
        </button>
        <button
          class="icon-button icon-button--sm ${state.voice.deafened ? "is-active-danger" : ""}"
          type="button"
          data-action="toggle-deafen"
          aria-label="${state.voice.deafened ? "Undeafen" : "Deafen"}"
          data-tooltip="${state.voice.deafened ? "Undeafen" : "Deafen"} (Ctrl+Shift+D)"
        >
          <i class="bi ${state.voice.deafened ? "bi-headphones" : "bi-headphones"}"></i>
        </button>
        <button class="icon-button icon-button--sm" type="button" data-action="open-user-settings" aria-label="User settings" data-tooltip="User settings">
          <i class="bi bi-gear-fill"></i>
        </button>
      </div>
      <span class="user-bar__status-tooltip">${statusMeta.label} · ${state.runtime.connectionMode === "socket" ? "Live" : "Demo"}</span>
    </div>
  `;
}

export class Sidebar {
  constructor(store) {
    this.store = store;
    this.root = document.getElementById("sidebar");
  }

  render() {
    const state = this.store.state;
    const isServerView = state.ui.view === "server";
    this.root.classList.toggle("is-open", state.ui.sidebarOpen);
    this.root.classList.toggle("is-home", !isServerView);
    this.root.innerHTML = `
      <div class="sidebar-surface">
        <div class="sidebar-scroll">
          ${isServerView ? renderServerView(state) : renderHomeView(state)}
        </div>
        ${renderVoiceConnection(state)}
        ${renderUserBar(state)}
      </div>
    `;
  }
}
