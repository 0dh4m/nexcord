import { store } from "../../core/store.js";
import {
  copyText,
  escapeHtml,
  formatFullDate,
  formatRelative,
  getStatusMeta,
} from "../../core/utils.js";
import {
  avatarMarkup,
  serverIconMarkup,
} from "../components/common.js";
import {
  closeButtonMarkup,
  modalManager,
} from "./ModalManager.js";
import { openConfirmModal } from "./ConfirmModal.js";
import {
  PERMISSIONS,
  canManageMember,
  canManageRole,
  hasPermission,
} from "../../core/permissions.js";
import { normalizeHexColor } from "../../core/validation.js";

const SETTINGS_SECTIONS = [
  { id: "overview", label: "Overview", icon: "bi-sliders2" },
  { id: "roles", label: "Roles", icon: "bi-shield-shaded" },
  { id: "members", label: "Members", icon: "bi-people" },
  { id: "invites", label: "Invites", icon: "bi-link-45deg" },
];

function sectionHeading(eyebrow, title, description = "") {
  return `<div class="settings-section-heading">
    <span class="eyebrow">${eyebrow}</span>
    <h2>${title}</h2>
    ${description ? `<p>${description}</p>` : ""}
  </div>`;
}

function inviteLink(code) {
  return `${window.location.origin}/invite/${code}`;
}

function renderOverviewSection(server) {
  const serverColor = normalizeHexColor(server.color, "#7c6cff");
  const serverAccentAlt = normalizeHexColor(server.accentAlt, "#35d6c5");
  return `
    <form id="server-overview-form">
      ${sectionHeading("Server settings", "Overview", "Shape the identity people see when they arrive.")}
      <div class="settings-banner-preview" style="--server-a:${serverColor};--server-b:${serverAccentAlt}">
        <div class="settings-banner-preview__glow"></div>
        <div class="settings-banner-preview__mark" id="settings-server-mark">${serverIconMarkup(server, "xl")}</div>
        <div class="settings-banner-preview__copy">
          <span class="eyebrow">Community preview</span>
          <h3>${escapeHtml(server.name)}</h3>
          <p>${escapeHtml(server.description)}</p>
        </div>
      </div>
      <div class="settings-form-grid">
        <div class="form-group">
          <label class="form-label" for="server-name-input">Server name</label>
          <input class="form-control" id="server-name-input" name="name" maxlength="60" value="${escapeHtml(server.name)}" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="server-color-input">Accent color</label>
          <div class="color-input-row">
            <input type="color" id="server-color-input" name="color" value="${escapeHtml(server.color)}" />
            <input class="form-control" name="colorText" value="${escapeHtml(server.color)}" maxlength="7" aria-label="Accent color hex" />
          </div>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="server-description-input">Description</label>
        <textarea class="form-control" id="server-description-input" name="description" rows="3" maxlength="240">${escapeHtml(server.description)}</textarea>
        <div class="form-hint">Appears beneath the server name in navigation and discovery.</div>
      </div>
      <div class="settings-form-grid">
        <div class="form-group">
          <label class="form-label" for="server-icon-upload">Server icon</label>
          <label class="file-drop file-drop--compact" for="server-icon-upload">
            <span class="file-drop__icon"><i class="bi bi-image"></i></span>
            <span><strong>Upload image</strong><small>PNG, JPG, GIF or WEBP · 2 MB max</small></span>
            <input id="server-icon-upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
          </label>
        </div>
        <div class="form-group">
          <label class="form-label" for="server-system-channel">System channel</label>
          <select class="form-select" id="server-system-channel" name="systemChannelId">
            ${server.channels
              .filter((channel) => ["text", "announcement"].includes(channel.type))
              .map(
                (channel) =>
                  `<option value="${channel.id}" ${server.settings.systemChannelId === channel.id ? "selected" : ""}>#${escapeHtml(channel.name)}</option>`,
              )
              .join("")}
          </select>
        </div>
      </div>
      <div class="settings-save-row">
        <span>Changes apply instantly across the workspace.</span>
        <button class="btn btn-accent" type="submit"><i class="bi bi-check2"></i> Save changes</button>
      </div>
    </form>
  `;
}

function renderRolesSection(server, actorId) {
  const sortedRoles = [...server.roles].sort((first, second) => second.position - first.position);
  const canCreate = hasPermission(server, actorId, PERMISSIONS.manageRoles);
  return `
    ${sectionHeading("Permissions", "Roles", "Role hierarchy determines how members are grouped and which actions they can take.")}
    <div class="roles-list">
      ${sortedRoles
        .map((role) => {
          const memberCount = server.members.filter((member) => member.roleIds.includes(role.id)).length;
          const removable = canCreate && canManageRole(server, actorId, role);
          return `<div class="role-row">
            <span class="role-row__color" style="--role-color:${normalizeHexColor(role.color, "#a8b1c8")}"></span>
            <div class="role-row__copy">
              <strong>${escapeHtml(role.name)} ${!removable ? '<i class="bi bi-lock-fill" title="Protected role"></i>' : ""}</strong>
              <span>${memberCount} ${memberCount === 1 ? "member" : "members"} · position ${role.position}</span>
            </div>
            <div class="role-row__permissions">
              ${(role.permissions ?? []).slice(0, 3).map((permission) => `<span>${escapeHtml(permission.replaceAll("_", " "))}</span>`).join("")}
            </div>
            ${removable ? `<button class="icon-button icon-button--xs icon-button--danger" type="button" data-delete-role="${role.id}" aria-label="Delete ${escapeHtml(role.name)}"><i class="bi bi-trash3"></i></button>` : '<span class="role-locked-chip">Protected</span>'}
          </div>`;
        })
        .join("")}
    </div>
    ${
      canCreate
        ? `<form id="create-role-form" class="role-create-form">
      <div class="form-group">
        <label class="form-label" for="new-role-name">New role</label>
        <input class="form-control" id="new-role-name" name="name" maxlength="40" placeholder="Community Guide" required />
      </div>
      <div class="form-group form-group--compact">
        <label class="form-label" for="new-role-color">Color</label>
        <input type="color" id="new-role-color" name="color" value="#8b7cff" />
      </div>
      <button class="btn btn-accent" type="submit"><i class="bi bi-plus-lg"></i> Create role</button>
    </form>`
        : '<div class="settings-note"><i class="bi bi-shield-lock"></i><p>You do not have permission to create or edit roles in this server.</p></div>'
    }
    <div class="settings-note"><i class="bi bi-info-circle"></i><p>New roles start with send-message and reaction permissions. Role assignment is available in the Members section.</p></div>
  `;
}

function renderMembersSection(server, pendingKickUserId, actorId) {
  const canAssignRoles = hasPermission(server, actorId, PERMISSIONS.manageRoles);
  const canKick = hasPermission(server, actorId, PERMISSIONS.kickMembers);
  const canTimeout = hasPermission(server, actorId, PERMISSIONS.timeoutMembers);
  return `
    ${sectionHeading("People", "Members", "Assign roles, pause participation, or remove someone from the server.")}
    <div class="settings-member-list">
      ${server.members
        .map((member) => {
          const user = store.state.data.users[member.userId];
          if (!user) return "";
          const isOwner = server.ownerId === user.id;
          const timeoutActive = member.timeoutUntil && member.timeoutUntil > Date.now();
          const manageable = canManageMember(server, actorId, user.id);
          return `<div class="settings-member-row">
            ${avatarMarkup(user, { size: "sm" })}
            <div class="settings-member-row__identity">
              <strong>${escapeHtml(user.displayName)} ${isOwner ? '<span class="owner-chip">Owner</span>' : ""}</strong>
              <span>@${escapeHtml(user.username)} · ${escapeHtml(getStatusMeta(user.status).label)}${timeoutActive ? ` · timed out until ${escapeHtml(new Date(member.timeoutUntil).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}` : ""}</span>
            </div>
            <select class="form-select form-select-sm settings-role-select" data-member-role="${user.id}" aria-label="Role for ${escapeHtml(user.displayName)}" ${isOwner || !canAssignRoles || !manageable ? "disabled" : ""}>
              ${[...server.roles]
                .sort((first, second) => second.position - first.position)
                .map(
                  (role) =>
                    `<option value="${role.id}" ${member.roleIds.includes(role.id) ? "selected" : ""}>${escapeHtml(role.name)}</option>`,
                )
                .join("")}
            </select>
            ${
              pendingKickUserId === user.id
                ? `<div class="inline-confirm">
                    <button class="btn btn-xs btn-danger-soft" type="button" data-confirm-kick="${user.id}">Confirm</button>
                    <button class="btn btn-xs btn-ghost" type="button" data-cancel-kick>Cancel</button>
                  </div>`
                : `<div class="settings-member-actions">
                    <button class="btn btn-xs btn-ghost" type="button" data-timeout-member="${user.id}" ${isOwner || !canTimeout || !manageable ? "disabled" : ""}><i class="bi bi-hourglass-split"></i> ${timeoutActive ? "Clear timeout" : "Timeout 10m"}</button>
                    <button class="icon-button icon-button--xs icon-button--danger" type="button" data-kick-member="${user.id}" aria-label="Kick ${escapeHtml(user.displayName)}" ${isOwner || !canKick || !manageable ? "disabled" : ""}><i class="bi bi-person-dash"></i></button>
                  </div>`
            }
          </div>`;
        })
        .join("")}
    </div>
    <div class="settings-note"><i class="bi bi-shield-check"></i><p>Owners cannot be kicked or timed out. Role changes are applied immediately and follow the role hierarchy.</p></div>
  `;
}

function renderInvitesSection(server) {
  return `
    ${sectionHeading("Access", "Invites", "Create, copy, and revoke links that bring people into the server.")}
    <form id="create-invite-form" class="invite-generator">
      <div class="form-group">
        <label class="form-label" for="settings-invite-expiry">Expires</label>
        <select class="form-select" id="settings-invite-expiry" name="expiry">
          <option value="1">In 1 day</option>
          <option value="7" selected>In 7 days</option>
          <option value="30">In 30 days</option>
          <option value="0">Never</option>
        </select>
      </div>
      <button class="btn btn-accent" type="submit"><i class="bi bi-plus-lg"></i> Create invite</button>
    </form>
    <div class="settings-invite-list">
      ${server.invites
        .map(
          (invite) => `<div class="settings-invite-row">
            <span class="settings-invite-row__code"><i class="bi bi-link-45deg"></i> ${escapeHtml(inviteLink(invite.code))}</span>
            <span class="settings-invite-row__meta">${invite.uses} uses · ${invite.expiresAt ? `expires ${escapeHtml(new Date(invite.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}` : "never expires"}</span>
            <button class="icon-button icon-button--xs" type="button" data-settings-copy-invite="${escapeHtml(invite.code)}" aria-label="Copy invite"><i class="bi bi-clipboard"></i></button>
            <button class="icon-button icon-button--xs icon-button--danger" type="button" data-settings-revoke-invite="${escapeHtml(invite.code)}" aria-label="Revoke invite"><i class="bi bi-x-lg"></i></button>
          </div>`,
        )
        .join("")}
    </div>
    <div class="settings-note"><i class="bi bi-info-circle"></i><p>Invites are stateless in local mode. The Socket.IO gateway and database roadmap in the README describe how to make them durable.</p></div>
  `;
}

export function openServerSettingsModal(serverId, initialSection = null) {
  const server = store.getServer(serverId);
  if (!server) return;
  const actorId = store.state.data.currentUserId;
  const availableSections = SETTINGS_SECTIONS.filter((section) => {
    if (section.id === "overview" || section.id === "invites") {
      return hasPermission(server, actorId, PERMISSIONS.manageServer);
    }
    if (section.id === "roles") {
      return hasPermission(server, actorId, PERMISSIONS.manageRoles);
    }
    return (
      hasPermission(server, actorId, PERMISSIONS.kickMembers) ||
      hasPermission(server, actorId, PERMISSIONS.timeoutMembers) ||
      hasPermission(server, actorId, PERMISSIONS.manageRoles)
    );
  });
  if (!availableSections.length) {
    store.deny(PERMISSIONS.manageServer);
    return;
  }
  const allowedSections = new Set(availableSections.map((section) => section.id));
  let activeSection = allowedSections.has(initialSection)
    ? initialSection
    : availableSections[0].id;
  if (!allowedSections.has(activeSection)) activeSection = availableSections[0].id;
  let pendingKickUserId = null;

  const content = `
    <div class="settings-modal server-settings-modal">
      <header class="settings-modal__header">
        <div class="settings-server-identity">
          <span class="settings-server-identity__mark">${serverIconMarkup(server, "md")}</span>
          <div><span class="eyebrow">Server settings</span><h2 data-settings-server-name>${escapeHtml(server.name)}</h2><p>${server.members.length} members · <span data-settings-server-category>${escapeHtml(server.categories[0]?.name ?? "General")}</span></p></div>
        </div>
        ${closeButtonMarkup()}
      </header>
      <div class="settings-modal__layout">
        <nav class="settings-nav" aria-label="Server settings sections">
          <span class="settings-nav__label">Server</span>
          ${availableSections.map(
            (section) => `<button class="settings-nav__item ${section.id === activeSection ? "is-active" : ""}" type="button" data-server-settings-section="${section.id}"><i class="bi ${section.icon}"></i><span>${section.label}</span><i class="bi bi-chevron-right"></i></button>`,
          ).join("")}
          <div class="settings-nav__spacer"></div>
          <button class="settings-nav__item settings-nav__item--danger" type="button" data-settings-leave-server><i class="bi bi-box-arrow-right"></i><span>Leave server</span></button>
          <div class="settings-nav__footer"><span class="connection-orb ${store.state.runtime.socketConnected ? "is-live" : ""}"></span><span>${store.state.runtime.connectionMode === "socket" ? "Live gateway" : "Local simulation"}</span></div>
        </nav>
        <div class="settings-content" id="server-settings-content"></div>
      </div>
    </div>
  `;

  const wrapper = modalManager.open(content, {
    size: "full",
    centered: false,
    scrollable: false,
    className: "full-settings-modal",
    onShown: (modal) => {
      const contentRoot = modal.querySelector("#server-settings-content");

      const renderSection = () => {
        const currentServer = store.getServer(serverId);
        if (!currentServer) {
          modalManager.close();
          return;
        }
        const actorId = store.state.data.currentUserId;
        if (activeSection === "overview") contentRoot.innerHTML = renderOverviewSection(currentServer);
        else if (activeSection === "roles") contentRoot.innerHTML = renderRolesSection(currentServer, actorId);
        else if (activeSection === "members") contentRoot.innerHTML = renderMembersSection(currentServer, pendingKickUserId, actorId);
        else contentRoot.innerHTML = renderInvitesSection(currentServer);
        modal.querySelectorAll("[data-server-settings-section]").forEach((button) => {
          button.classList.toggle(
            "is-active",
            button.dataset.serverSettingsSection === activeSection,
          );
        });
        bindSectionEvents();
      };

      const refreshIdentity = () => {
        const currentServer = store.getServer(serverId);
        if (!currentServer) return;
        const nameNode = modal.querySelector("[data-settings-server-name]");
        const markNode = modal.querySelector(".settings-server-identity__mark");
        if (nameNode) nameNode.textContent = currentServer.name;
        if (markNode) markNode.innerHTML = serverIconMarkup(currentServer, "md");
      };

      const bindSectionEvents = () => {
        const overviewForm = contentRoot.querySelector("#server-overview-form");
        if (overviewForm) {
          const colorPicker = overviewForm.querySelector('input[type="color"]');
          const colorText = overviewForm.querySelector('input[name="colorText"]');
          const colorSync = (source, target) => {
            source.addEventListener("input", () => {
              target.value = source.value;
              const preview = overviewForm.querySelector(".settings-banner-preview");
              if (preview) preview.style.setProperty("--server-a", source.value);
            });
          };
          colorSync(colorPicker, colorText);
          colorSync(colorText, colorPicker);

          overviewForm.querySelector("#server-icon-upload").addEventListener("change", (event) => {
            const [file] = event.target.files;
            if (!file) return;
            if (file.size > 2 * 1024 * 1024) {
              store.addToast({
                title: "Image is too large",
                message: "Choose an icon under 2 MB.",
                type: "warning",
                icon: "bi-image",
              });
              event.target.value = "";
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              store.updateServer(serverId, { icon: reader.result });
              const currentServer = store.getServer(serverId);
              const mark = contentRoot.querySelector("#settings-server-mark");
              if (mark && currentServer) mark.innerHTML = serverIconMarkup(currentServer, "xl");
              refreshIdentity();
              store.addToast({
                title: "Server icon updated",
                message: "The new mark is live in the server rail.",
                type: "success",
                icon: "bi-image",
                duration: 2400,
              });
            };
            reader.readAsDataURL(file);
          });

          overviewForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const data = new FormData(overviewForm);
            const color = String(data.get("colorText") || data.get("color") || server.color);
            store.updateServer(serverId, {
              name: data.get("name"),
              description: data.get("description"),
              color: /^#[0-9a-f]{6}$/i.test(color) ? color : server.color,
            });
            const currentServer = store.getServer(serverId);
            if (currentServer) currentServer.settings.systemChannelId = String(data.get("systemChannelId"));
            refreshIdentity();
            store.addToast({
              title: "Server updated",
              message: "Your changes are live.",
              type: "success",
              icon: "bi-check2-circle",
              duration: 2200,
            });
          });
        }

        const createRoleForm = contentRoot.querySelector("#create-role-form");
        if (createRoleForm) {
          createRoleForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const data = new FormData(createRoleForm);
            const result = store.createRole(serverId, {
              name: data.get("name"),
              color: data.get("color"),
            });
            if (result.ok) {
              store.addToast({
                title: "Role created",
                message: `${result.role.name} is ready to assign.`,
                type: "success",
                icon: "bi-shield-plus",
                duration: 2400,
              });
              renderSection();
            }
          });
        }

        const inviteForm = contentRoot.querySelector("#create-invite-form");
        if (inviteForm) {
          inviteForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const days = Number(new FormData(inviteForm).get("expiry"));
            store.createInvite(serverId, days);
            store.addToast({
              title: "Invite created",
              message: "The new link is ready to share.",
              type: "success",
              icon: "bi-link-45deg",
              duration: 2400,
            });
            renderSection();
          });
        }
      };

      modal.addEventListener("click", async (event) => {
        const navButton = event.target.closest("[data-server-settings-section]");
        if (navButton) {
          activeSection = navButton.dataset.serverSettingsSection;
          pendingKickUserId = null;
          store.setServerSettingsSection(activeSection);
          renderSection();
          return;
        }

        const deleteRoleButton = event.target.closest("[data-delete-role]");
        if (deleteRoleButton) {
          const roleId = deleteRoleButton.dataset.deleteRole;
          const success = store.deleteRole(serverId, roleId);
          if (success) {
            store.addToast({
              title: "Role deleted",
              message: "Members with that role were moved to Member.",
              type: "info",
              icon: "bi-shield-x",
              duration: 2600,
            });
            renderSection();
          }
          return;
        }

        const kickButton = event.target.closest("[data-kick-member]");
        if (kickButton) {
          pendingKickUserId = kickButton.dataset.kickMember;
          renderSection();
          return;
        }
        if (event.target.closest("[data-cancel-kick]")) {
          pendingKickUserId = null;
          renderSection();
          return;
        }
        const confirmKick = event.target.closest("[data-confirm-kick]");
        if (confirmKick) {
          const userId = confirmKick.dataset.confirmKick;
          store.kickMember(serverId, userId);
          pendingKickUserId = null;
          renderSection();
          return;
        }

        const timeoutButton = event.target.closest("[data-timeout-member]");
        if (timeoutButton) {
          const userId = timeoutButton.dataset.timeoutMember;
          const member = store.getMember(serverId, userId);
          const isTimedOut = member?.timeoutUntil && member.timeoutUntil > Date.now();
          store.timeoutMember(serverId, userId, isTimedOut ? 0 : 10);
          renderSection();
          return;
        }

        const copyInvite = event.target.closest("[data-settings-copy-invite]");
        if (copyInvite) {
          await copyText(inviteLink(copyInvite.dataset.settingsCopyInvite));
          store.addToast({
            title: "Invite copied",
            message: "The link is on your clipboard.",
            type: "success",
            icon: "bi-clipboard-check",
            duration: 2000,
          });
          return;
        }

        const revokeInvite = event.target.closest("[data-settings-revoke-invite]");
        if (revokeInvite) {
          store.revokeInvite(serverId, revokeInvite.dataset.settingsRevokeInvite);
          store.addToast({
            title: "Invite revoked",
            message: "The link can no longer be used.",
            type: "info",
            icon: "bi-link-45deg",
            duration: 2200,
          });
          renderSection();
          return;
        }

        if (event.target.closest("[data-settings-leave-server]")) {
          modalManager.close();
          openConfirmModal({
            eyebrow: "Leave server",
            title: `Leave ${server.name}?`,
            message:
              server.ownerId === store.state.data.currentUserId
                ? "You will leave this community. Ownership must transfer to an admin first; if no admin exists, the action is blocked."
                : "You will need a new invite to return. Your messages will remain.",
            confirmLabel: "Leave server",
            danger: true,
            icon: "bi-box-arrow-right",
            onConfirm: () => store.leaveServer(serverId),
          });
        }
      });

      modal.addEventListener("change", (event) => {
        const roleSelect = event.target.closest("[data-member-role]");
        if (roleSelect) {
          store.assignRole(serverId, roleSelect.dataset.memberRole, roleSelect.value);
          store.addToast({
            title: "Role updated",
            message: "The member's role hierarchy has changed.",
            type: "success",
            icon: "bi-shield-check",
            duration: 2200,
          });
          renderSection();
        }
      });

      renderSection();
    },
  });

  return wrapper;
}
