import {
  getDmRecipients,
  getDmTitle,
  getVisibleStatus,
  resolveConversation,
} from "../../core/store.js";
import {
  escapeHtml,
  getStatusMeta,
} from "../../core/utils.js";
import { normalizeHexColor } from "../../core/validation.js";
import {
  avatarMarkup,
  emptyStateMarkup,
  groupAvatarFromUsers,
  roleDotMarkup,
} from "./common.js";

function groupMembersByRole(state, server, members) {
  const groups = new Map();
  for (const member of members) {
    const roles = server.roles.filter((role) => member.roleIds.includes(role.id));
    const topRole = [...roles].sort((first, second) => second.position - first.position)[0];
    const groupName = topRole?.hoist ? topRole.name : "Online";
    const key = topRole?.hoist ? topRole.id : "online";
    if (!groups.has(key)) {
      groups.set(key, {
        name: groupName,
        color: topRole?.hoist ? topRole.color : null,
        position: topRole?.hoist ? topRole.position : 0,
        members: [],
      });
    }
    groups.get(key).members.push({ member, topRole });
  }
  return [...groups.values()]
    .sort((first, second) => second.position - first.position)
    .map((group) => ({
      ...group,
      members: group.members.sort((first, second) => {
        return state.data.users[first.member.userId]?.displayName.localeCompare(
          state.data.users[second.member.userId]?.displayName ?? "",
        );
      }),
    }));
}

function renderMemberRow(state, user, options = {}) {
  if (!user) return "";
  const role = options.role ?? null;
  const status = getVisibleStatus(user);
  const speaking =
    state.voice.connected && state.voice.speakingUserId === user.id && status !== "offline";
  return `<button class="member-row ${status === "offline" ? "is-offline" : ""}" type="button" data-action="open-profile" data-user-id="${user.id}">
    <span class="member-row__avatar ${speaking ? "is-speaking" : ""}">${avatarMarkup(user, { size: "sm" })}</span>
    <span class="member-row__copy">
      <span class="member-row__name" style="${role?.color ? `color:${normalizeHexColor(role.color, "#a8b1c8")}` : ""}">${escapeHtml(user.displayName)}</span>
      <span class="member-row__status">${escapeHtml(user.customStatus || getStatusMeta(user.status).label)}</span>
    </span>
    ${user.isBot ? '<span class="member-bot-tag">BOT</span>' : speaking ? '<span class="member-speaking"><i class="bi bi-volume-up-fill"></i></span>' : ""}
  </button>`;
}

function renderServerMembers(state, server) {
  const currentUserId = state.data.currentUserId;
  const memberEntries = server.members
    .map((member) => ({ ...member, user: state.data.users[member.userId] }))
    .filter((member) => member.user);
  const online = memberEntries.filter((member) => getVisibleStatus(member.user) !== "offline");
  const offline = memberEntries.filter((member) => getVisibleStatus(member.user) === "offline");
  const groups = groupMembersByRole(state, server, online);

  return `
    <div class="member-panel__header">
      <div>
        <span class="eyebrow">In this server</span>
        <h2>Members <span>${memberEntries.length}</span></h2>
      </div>
      <button class="icon-button icon-button--sm mobile-member-close" type="button" data-action="toggle-members" aria-label="Close members"><i class="bi bi-x-lg"></i></button>
    </div>
    <div class="member-panel__scroll">
      ${groups
        .map(
          (group) => `
            <section class="member-group">
              <h3 class="member-group__title" style="${group.color ? `color:${normalizeHexColor(group.color, "#a8b1c8")}` : ""}">${escapeHtml(group.name)} — ${group.members.length}</h3>
              ${group.members
                .map(({ member, topRole }) => renderMemberRow(state, member.user, { role: topRole }))
                .join("")}
            </section>
          `,
        )
        .join("")}
      ${
        groups.length
          ? ""
          : `<div class="member-group member-group--empty"><p>No one is online right now.</p></div>`
      }
      ${
        offline.length
          ? `<section class="member-group member-group--offline">
              <h3 class="member-group__title">Offline — ${offline.length}</h3>
              ${offline
                .map((member) => renderMemberRow(state, member.user, { role: null }))
                .join("")}
            </section>`
          : ""
      }
    </div>
    <div class="member-panel__footer">
      <span class="member-footer-avatars">${online
        .slice(0, 5)
        .map((member) => avatarMarkup(member.user, { size: "xs", showStatus: false }))
        .join("")}</span>
      <span>${online.length} online · ${currentUserId ? "You're here" : ""}</span>
    </div>
  `;
}

function renderDmMembers(state, conversation) {
  const recipients = getDmRecipients(state, conversation.dm);
  const currentUser = state.data.users[state.data.currentUserId];
  const people = [currentUser, ...recipients].filter(Boolean);

  return `
    <div class="member-panel__header">
      <div>
        <span class="eyebrow">${conversation.dm.type === "group" ? "Group conversation" : "Direct message"}</span>
        <h2>${conversation.dm.type === "group" ? "Members" : "Conversation"} <span>${people.length}</span></h2>
      </div>
      <button class="icon-button icon-button--sm mobile-member-close" type="button" data-action="toggle-members" aria-label="Close members"><i class="bi bi-x-lg"></i></button>
    </div>
    <div class="member-panel__scroll">
      <div class="dm-member-hero">
        <div class="dm-member-hero__avatar">${
          conversation.dm.type === "group"
            ? groupAvatarFromUsers(recipients, "xl")
            : avatarMarkup(recipients[0], { size: "xl" })
        }</div>
        <h3>${escapeHtml(getDmTitle(state, conversation.dm))}</h3>
        <p>${conversation.dm.type === "group" ? `${recipients.length + 1} people in this conversation` : `@${escapeHtml(recipients[0]?.username ?? "unknown")}`}</p>
        <button class="btn btn-sm btn-outline-light" type="button" data-action="toggle-detail" data-panel="details"><i class="bi bi-info-circle"></i> Details</button>
      </div>
      <section class="member-group">
        <h3 class="member-group__title">In this conversation — ${people.length}</h3>
        ${people
          .map((user) =>
            renderMemberRow(state, user, {
              role: null,
            }),
          )
          .join("")}
      </section>
    </div>
    <div class="member-panel__footer">
      <i class="bi bi-shield-check"></i>
      <span>Only participants can see this conversation.</span>
    </div>
  `;
}

function renderHomeMembers(state) {
  const onlineFriends = state.data.friends.friends
    .map((userId) => state.data.users[userId])
    .filter((user) => user && getVisibleStatus(user) !== "offline");
  return `
    <div class="member-panel__header">
      <div>
        <span class="eyebrow">Your circle</span>
        <h2>Active Now <span>${onlineFriends.length}</span></h2>
      </div>
      <button class="icon-button icon-button--sm mobile-member-close" type="button" data-action="toggle-members" aria-label="Close members"><i class="bi bi-x-lg"></i></button>
    </div>
    <div class="member-panel__scroll">
      ${
        onlineFriends.length
          ? `<section class="member-group">
              <h3 class="member-group__title">Online now</h3>
              ${onlineFriends.map((user) => renderMemberRow(state, user)).join("")}
            </section>`
          : emptyStateMarkup({
              icon: "bi-moon-stars",
              title: "A quiet moment",
              description: "No friends are online right now.",
            })
      }
      <div class="member-tip-card">
        <span class="member-tip-card__icon"><i class="bi bi-command"></i></span>
        <div><strong>Quick switcher</strong><p>Press <kbd>Ctrl</kbd> <kbd>K</kbd> to jump to a channel or conversation.</p></div>
      </div>
    </div>
    <div class="member-panel__footer">
      <span class="connection-orb ${state.runtime.socketConnected ? "is-live" : ""}"></span>
      <span>${state.runtime.connectionMode === "socket" ? "Live presence gateway" : "Presence is simulated locally"}</span>
    </div>
  `;
}

export class MemberList {
  constructor(store) {
    this.store = store;
    this.root = document.getElementById("member-panel");
    this.backdrop = document.getElementById("panel-backdrop");
  }

  render() {
    const state = this.store.state;
    const conversation =
      state.ui.view === "server" || state.ui.view === "dm"
        ? resolveConversation(
            state,
            state.ui.view === "server" ? state.ui.activeChannelId : state.ui.activeDmId,
          )
        : null;

    this.root.classList.toggle("is-hidden", !state.ui.memberListOpen);
    this.root.classList.toggle("is-mobile-open", state.ui.mobileMembersOpen);
    this.backdrop.classList.toggle("is-visible", state.ui.mobileMembersOpen);
    document.body.classList.toggle("has-member-drawer", state.ui.mobileMembersOpen);

    if (state.ui.view === "server" && conversation?.server) {
      this.root.innerHTML = renderServerMembers(state, conversation.server);
      return;
    }
    if (state.ui.view === "dm" && conversation?.dm) {
      this.root.innerHTML = renderDmMembers(state, conversation);
      return;
    }
    this.root.innerHTML = renderHomeMembers(state);
  }
}
