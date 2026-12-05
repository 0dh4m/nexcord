import {
  getDmRecipients,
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
  emptyStateMarkup,
  groupAvatarFromUsers,
  serverIconMarkup,
  unreadBadgeMarkup,
} from "./common.js";

function renderFriendRow(state, user) {
  if (!user) return "";
  const status = getVisibleStatus(user);
  const statusMeta = getStatusMeta(status);
  const isFriend = state.data.friends.friends.includes(user.id);
  return `
    <div class="friend-row" data-user-id="${user.id}">
      <button class="friend-row__identity" type="button" data-action="open-profile" data-user-id="${user.id}">
        ${avatarMarkup(user, { size: "md" })}
        <span class="friend-row__copy">
          <span class="friend-row__name">${escapeHtml(user.displayName)}</span>
          <span class="friend-row__status">${escapeHtml(user.customStatus || statusMeta.label)}</span>
        </span>
      </button>
      <div class="friend-row__actions">
        <button class="friend-action-button" type="button" data-action="message-user" data-user-id="${user.id}" data-tooltip="Message">
          <i class="bi bi-chat-fill"></i>
        </button>
        <div class="dropdown">
          <button class="friend-action-button" type="button" data-bs-toggle="dropdown" aria-expanded="false" aria-label="More options for ${escapeHtml(user.displayName)}">
            <i class="bi bi-three-dots"></i>
          </button>
          <ul class="dropdown-menu dropdown-menu-dark dropdown-menu-end">
            <li><button class="dropdown-item" type="button" data-action="open-profile" data-user-id="${user.id}"><i class="bi bi-person"></i> View Profile</button></li>
            <li><button class="dropdown-item" type="button" data-action="message-user" data-user-id="${user.id}"><i class="bi bi-chat"></i> Send Message</button></li>
            ${isFriend ? `<li><hr class="dropdown-divider"></li><li><button class="dropdown-item text-danger" type="button" data-action="remove-friend" data-user-id="${user.id}"><i class="bi bi-person-dash"></i> Remove Friend</button></li>` : ""}
          </ul>
        </div>
      </div>
    </div>
  `;
}

function renderPendingRow(state, request, direction) {
  const user = state.data.users[request.userId];
  if (!user) return "";
  const incoming = direction === "incoming";
  return `
    <div class="friend-row friend-row--pending">
      <button class="friend-row__identity" type="button" data-action="open-profile" data-user-id="${user.id}">
        ${avatarMarkup(user, { size: "md" })}
        <span class="friend-row__copy">
          <span class="friend-row__name">${escapeHtml(user.displayName)}</span>
          <span class="friend-row__status">${incoming ? "Incoming friend request" : "Outgoing request"} · ${escapeHtml(formatRelative(request.createdAt))}</span>
        </span>
      </button>
      <div class="friend-row__actions friend-row__actions--text">
        ${
          incoming
            ? `<button class="btn btn-sm btn-success-soft" type="button" data-action="accept-friend" data-request-id="${request.id}"><i class="bi bi-check-lg"></i> Accept</button>
               <button class="btn btn-sm btn-ghost" type="button" data-action="ignore-friend" data-request-id="${request.id}"><i class="bi bi-x-lg"></i> Ignore</button>`
            : `<button class="btn btn-sm btn-ghost" type="button" data-action="cancel-friend" data-request-id="${request.id}"><i class="bi bi-x-lg"></i> Cancel</button>`
        }
      </div>
    </div>
  `;
}

function renderFriendsList(state) {
  const friendUsers = state.data.friends.friends
    .map((userId) => state.data.users[userId])
    .filter(Boolean)
    .sort((first, second) => {
      const order = { online: 0, idle: 1, dnd: 2, offline: 3 };
      return (order[getVisibleStatus(first)] ?? 4) - (order[getVisibleStatus(second)] ?? 4);
    });
  const visible =
    state.ui.friendsTab === "online"
      ? friendUsers.filter((user) => getVisibleStatus(user) !== "offline")
      : friendUsers;

  if (state.ui.friendsTab === "pending") {
    const incoming = state.data.friends.incoming;
    const outgoing = state.data.friends.outgoing;
    if (!incoming.length && !outgoing.length) {
      return emptyStateMarkup({
        icon: "bi-person-check",
        title: "No pending requests",
        description: "When someone sends you a friend request, it will appear here.",
      });
    }
    return `
      <div class="friends-section">
        <h3 class="friends-section__title">Incoming <span>${incoming.length}</span></h3>
        ${incoming.length ? incoming.map((request) => renderPendingRow(state, request, "incoming")).join("") : '<p class="friends-empty-copy">No incoming requests.</p>'}
      </div>
      <div class="friends-section">
        <h3 class="friends-section__title">Outgoing <span>${outgoing.length}</span></h3>
        ${outgoing.length ? outgoing.map((request) => renderPendingRow(state, request, "outgoing")).join("") : '<p class="friends-empty-copy">No outgoing requests.</p>'}
      </div>
    `;
  }

  if (!visible.length) {
    return emptyStateMarkup({
      icon: state.ui.friendsTab === "online" ? "bi-brightness-high" : "bi-people",
      title: state.ui.friendsTab === "online" ? "Everyone is heads down" : "Your friends list is waiting",
      description:
        state.ui.friendsTab === "online"
          ? "None of your friends are online right now. Send a message anyway — a good note can wait."
          : "Add a friend by username, or explore a community to meet new people.",
      action: '<button class="btn btn-accent btn-sm" type="button" data-action="open-explore"><i class="bi bi-compass"></i> Explore communities</button>',
    });
  }

  return `
    <div class="friends-section">
      <h3 class="friends-section__title">${state.ui.friendsTab === "online" ? "Online" : "All friends"} <span>${visible.length}</span></h3>
      <div class="friend-list">${visible.map((user) => renderFriendRow(state, user)).join("")}</div>
    </div>
  `;
}

function renderActivityView(state) {
  const onlineFriends = state.data.friends.friends
    .map((userId) => state.data.users[userId])
    .filter((user) => user && getVisibleStatus(user) !== "offline");
  const voiceServer = state.data.servers.find((server) => server.id === state.voice.serverId);
  const voiceChannel = voiceServer?.channels.find((channel) => channel.id === state.voice.channelId);
  const serverPulse = state.data.servers
    .map((server) => ({ server, unread: getServerUnread(state, server.id) }))
    .sort((first, second) => second.unread.unread - first.unread.unread)
    .slice(0, 3);

  return `
    <div class="home-page activity-page">
      <section class="activity-hero">
        <div class="activity-hero__glow"></div>
        <div class="activity-hero__copy">
          <span class="eyebrow"><i class="bi bi-stars"></i> Your community, right now</span>
          <h2>A quiet room is still a room.</h2>
          <p>Drop into a conversation, see who is around, and pick up exactly where you left off.</p>
          <div class="activity-hero__actions">
            <button class="btn btn-accent" type="button" data-action="select-home" data-view="friends"><i class="bi bi-people"></i> Browse friends</button>
            <button class="btn btn-outline-light" type="button" data-action="open-explore"><i class="bi bi-compass"></i> Explore</button>
          </div>
        </div>
        <div class="activity-hero__orbit" aria-hidden="true">
          ${onlineFriends
            .slice(0, 5)
            .map(
              (user, index) => `<span class="orbit-avatar orbit-avatar--${index + 1}" style="--orbit-index:${index}">${avatarMarkup(user, { size: "md" })}</span>`,
            )
            .join("")}
          <span class="orbit-core"><i class="bi bi-chat-dots-fill"></i></span>
        </div>
      </section>

      ${
        state.voice.connected
          ? `<section class="activity-card activity-card--live">
              <div class="activity-card__header">
                <div><span class="eyebrow eyebrow--live"><span class="voice-live-dot"></span> In voice</span><h3>${escapeHtml(voiceChannel?.name ?? "Voice channel")}</h3></div>
                <button class="btn btn-sm btn-outline-light" type="button" data-action="toggle-voice-dock"><i class="bi bi-grid-3x3-gap"></i> Open stage</button>
              </div>
              <p>${escapeHtml(voiceServer?.name ?? "NexCord")} · ${state.voice.participants.length} people connected</p>
            </section>`
          : ""
      }

      <div class="activity-grid">
        <section class="activity-card">
          <div class="activity-card__header">
            <div><span class="eyebrow">Active now</span><h3>Your circle</h3></div>
            <span class="status-count">${onlineFriends.length} online</span>
          </div>
          <div class="activity-people">
            ${
              onlineFriends.length
                ? onlineFriends
                    .slice(0, 6)
                    .map(
                      (user) => `
                        <button class="activity-person" type="button" data-action="open-profile" data-user-id="${user.id}">
                          ${avatarMarkup(user, { size: "md" })}
                          <span><strong>${escapeHtml(user.displayName)}</strong><small>${escapeHtml(user.customStatus || getStatusMeta(getVisibleStatus(user)).label)}</small></span>
                          <i class="bi bi-arrow-up-right"></i>
                        </button>
                      `,
                    )
                    .join("")
                : emptyStateMarkup({
                    icon: "bi-moon-stars",
                    title: "A quiet moment",
                    description: "No friends are online. A good time to leave a thoughtful message.",
                  })
            }
          </div>
        </section>

        <section class="activity-card">
          <div class="activity-card__header">
            <div><span class="eyebrow">Across your servers</span><h3>Signals worth catching</h3></div>
          </div>
          <div class="activity-server-list">
            ${serverPulse
              .map(
                ({ server, unread }) => `
                  <button class="activity-server" type="button" data-action="select-server" data-server-id="${server.id}">
                    ${serverIconMarkup(server, "md")}
                    <span><strong>${escapeHtml(server.name)}</strong><small>${unread.mentions ? `${unread.mentions} mentions waiting` : unread.unread ? `${unread.unread} unread messages` : "All caught up"}</small></span>
                    ${unread.unread ? unreadBadgeMarkup(unread.mentions || unread.unread, { mentions: Boolean(unread.mentions) }) : '<i class="bi bi-check2-circle activity-check"></i>'}
                  </button>
                `,
              )
              .join("")}
          </div>
          <div class="activity-note">
            <i class="bi bi-lightbulb"></i>
            <p><strong>Tip:</strong> press <kbd>Ctrl</kbd> <kbd>K</kbd> to jump straight to a conversation.</p>
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderRequestsView(state) {
  const requests = state.data.messageRequests;
  return `
    <div class="home-page requests-page">
      <div class="page-heading">
        <span class="eyebrow">A calmer inbox</span>
        <h2>Message requests</h2>
        <p>Conversations from people outside your circle wait here until you decide to open the door.</p>
      </div>
      ${
        requests.length
          ? `<div class="request-list">${requests
              .map((request) => {
                const user = state.data.users[request.userId];
                if (!user) return "";
                return `
                  <article class="request-card">
                    <div class="request-card__top">
                      ${avatarMarkup(user, { size: "md" })}
                      <div class="request-card__identity">
                        <strong>${escapeHtml(user.displayName)}</strong>
                        <span>@${escapeHtml(user.username)} · ${escapeHtml(formatRelative(request.createdAt))}</span>
                      </div>
                      <span class="request-chip">New request</span>
                    </div>
                    <p>${escapeHtml(truncate(stripMarkdown(request.preview), 220))}</p>
                    <div class="request-card__actions">
                      <button class="btn btn-sm btn-success-soft" type="button" data-action="accept-message-request" data-request-id="${request.id}"><i class="bi bi-check-lg"></i> Accept</button>
                      <button class="btn btn-sm btn-ghost" type="button" data-action="ignore-message-request" data-request-id="${request.id}"><i class="bi bi-x-lg"></i> Ignore</button>
                      <button class="btn btn-sm btn-link-soft" type="button" data-action="open-profile" data-user-id="${user.id}">View profile</button>
                    </div>
                  </article>
                `;
              })
              .join("")}</div>`
          : emptyStateMarkup({
              icon: "bi-envelope-open",
              title: "Nothing waiting",
              description: "Message requests from outside your friends list will appear here.",
              action: '<button class="btn btn-accent btn-sm" type="button" data-action="select-home" data-view="friends"><i class="bi bi-people"></i> Back to friends</button>',
            })
      }
      <div class="privacy-note">
        <i class="bi bi-shield-check"></i>
        <div><strong>You are in control.</strong><p>Accepting a request adds the person to your friends and opens a private conversation. Ignoring removes it quietly.</p></div>
      </div>
    </div>
  `;
}

export class FriendsHub {
  constructor(store) {
    this.store = store;
    this.root = document.getElementById("main-stage");
    this.mount();
  }

  mount() {
    this.root.addEventListener("submit", (event) => {
      const form = event.target.closest("#add-friend-form");
      if (!form) return;
      event.preventDefault();
      const input = form.querySelector("#add-friend-input");
      const result = this.store.sendFriendRequest(input?.value ?? "");
      const feedback = this.root.querySelector("#add-friend-feedback");
      if (feedback) {
        feedback.textContent = result.message;
        feedback.className = `add-friend-feedback ${result.ok ? "is-success" : "is-error"}`;
      }
      if (result.ok && input) input.value = "";
    });
  }

  render() {
    const state = this.store.state;
    if (state.ui.view === "activity") {
      this.root.innerHTML = renderActivityView(state);
      return;
    }
    if (state.ui.view === "requests") {
      this.root.innerHTML = renderRequestsView(state);
      return;
    }

    const friendCount = state.data.friends.friends.length;
    const onlineCount = state.data.friends.friends.filter((userId) => {
      const user = state.data.users[userId];
      return user && getVisibleStatus(user) !== "offline";
    }).length;
    const pendingCount =
      state.data.friends.incoming.length + state.data.friends.outgoing.length;

    this.root.innerHTML = `
      <div class="home-page friends-page">
        <div class="friends-toolbar">
          <div class="friends-toolbar__title">
            <span class="friends-icon"><i class="bi bi-people-fill"></i></span>
            <div>
              <h2>Friends</h2>
              <p>${onlineCount} online · ${friendCount} in your circle</p>
            </div>
          </div>
          <div class="friends-toolbar__tabs" role="tablist" aria-label="Friend filters">
            <button class="friend-tab ${state.ui.friendsTab === "online" ? "is-active" : ""}" type="button" role="tab" aria-selected="${state.ui.friendsTab === "online"}" data-action="set-friends-tab" data-tab="online">Online <span>${onlineCount}</span></button>
            <button class="friend-tab ${state.ui.friendsTab === "all" ? "is-active" : ""}" type="button" role="tab" aria-selected="${state.ui.friendsTab === "all"}" data-action="set-friends-tab" data-tab="all">All <span>${friendCount}</span></button>
            <button class="friend-tab ${state.ui.friendsTab === "pending" ? "is-active" : ""}" type="button" role="tab" aria-selected="${state.ui.friendsTab === "pending"}" data-action="set-friends-tab" data-tab="pending">Pending <span>${pendingCount}</span></button>
          </div>
        </div>

        <form id="add-friend-form" class="add-friend-form" autocomplete="off">
          <div class="add-friend-form__field">
            <span class="add-friend-form__icon"><i class="bi bi-person-plus"></i></span>
            <input id="add-friend-input" type="text" placeholder="Add a friend by username" aria-label="Friend username" spellcheck="false" />
            <button class="btn btn-accent btn-sm" type="submit">Send request</button>
          </div>
          <p id="add-friend-feedback" class="add-friend-feedback" aria-live="polite">You can use a display name or @username from this workspace.</p>
        </form>

        <div class="friends-content">
          ${renderFriendsList(state)}
        </div>

        <div class="friends-footer-note">
          <span class="friends-footer-note__avatars">
            ${state.data.friends.friends
              .slice(0, 5)
              .map((userId) => avatarMarkup(state.data.users[userId], { size: "xs", showStatus: false }))
              .join("")}
          </span>
          <p>Friends see your presence in DMs and member lists. Adjust who can see you in <button type="button" data-action="open-user-settings" data-section="profile">Profile settings</button>.</p>
        </div>
      </div>
    `;
  }
}
