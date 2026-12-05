/**
 * Server permission model.
 *
 * Roles are intentionally evaluated on the client in this local-first build.
 * The functions are pure and can be reused by a server once account sessions
 * are moved to an authoritative backend. `administrator` implies every
 * permission, matching the convention used by Discord-style role systems.
 */

export const PERMISSIONS = Object.freeze({
  administrator: "administrator",
  manageServer: "manage_server",
  manageRoles: "manage_roles",
  manageChannels: "manage_channels",
  manageMessages: "manage_messages",
  kickMembers: "kick_members",
  timeoutMembers: "timeout_members",
  sendMessages: "send_messages",
  addReactions: "add_reactions",
  attachFiles: "attach_files",
  embedLinks: "embed_links",
  mentionEveryone: "mention_everyone",
});

export const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));

export const PERMISSION_LABELS = Object.freeze({
  [PERMISSIONS.administrator]: "Administrator",
  [PERMISSIONS.manageServer]: "Manage server",
  [PERMISSIONS.manageRoles]: "Manage roles",
  [PERMISSIONS.manageChannels]: "Manage channels",
  [PERMISSIONS.manageMessages]: "Manage messages",
  [PERMISSIONS.kickMembers]: "Kick members",
  [PERMISSIONS.timeoutMembers]: "Timeout members",
  [PERMISSIONS.sendMessages]: "Send messages",
  [PERMISSIONS.addReactions]: "Add reactions",
  [PERMISSIONS.attachFiles]: "Attach files",
  [PERMISSIONS.embedLinks]: "Embed links",
  [PERMISSIONS.mentionEveryone]: "Mention everyone",
});

const PROTECTED_ROLE_IDS = new Set(["role-founder", "role-admin", "role-member", "role-bot"]);
const OWNER_ROLE_SUFFIX = "-owner";

function memberRoles(server, userId) {
  const member = server?.members?.find((entry) => entry.userId === userId);
  if (!member) return [];
  const roleMap = new Map((server.roles ?? []).map((role) => [role.id, role]));
  return (member.roleIds ?? []).map((roleId) => roleMap.get(roleId)).filter(Boolean);
}

export function getHighestRole(server, userId) {
  return memberRoles(server, userId).reduce(
    (highest, role) => (!highest || role.position > highest.position ? role : highest),
    null,
  );
}

export function getMemberPermissions(server, userId) {
  const permissions = new Set();
  if (!server || !userId) return permissions;
  if (server.ownerId === userId) {
    for (const permission of ALL_PERMISSIONS) permissions.add(permission);
    return permissions;
  }
  for (const role of memberRoles(server, userId)) {
    for (const permission of role.permissions ?? []) {
      if (ALL_PERMISSIONS.includes(permission)) permissions.add(permission);
    }
  }
  if (permissions.has(PERMISSIONS.administrator)) {
    for (const permission of ALL_PERMISSIONS) permissions.add(permission);
  }
  return permissions;
}

export function hasPermission(server, userId, permission) {
  if (!permission) return false;
  return getMemberPermissions(server, userId).has(permission);
}

export function hasAnyPermission(server, userId, permissions = []) {
  return permissions.some((permission) => hasPermission(server, userId, permission));
}

export function isProtectedRole(roleId) {
  return PROTECTED_ROLE_IDS.has(roleId) || String(roleId ?? "").endsWith(OWNER_ROLE_SUFFIX);
}

export function canManageRole(server, actorId, role) {
  if (!server || !role) return false;
  if (!hasPermission(server, actorId, PERMISSIONS.manageRoles)) return false;
  if (isProtectedRole(role.id)) return false;
  if (server.ownerId === actorId) return true;
  const actorRole = getHighestRole(server, actorId);
  return Boolean(actorRole && actorRole.position > role.position);
}

export function canManageMember(server, actorId, targetId) {
  if (!server || !targetId) return false;
  if (actorId === targetId) return false;
  if (server.ownerId === targetId) return false;
  if (server.ownerId === actorId) return true;
  const actorRole = getHighestRole(server, actorId);
  const targetRole = getHighestRole(server, targetId);
  if (!actorRole) return false;
  if (!targetRole) return true;
  return actorRole.position > targetRole.position;
}

export function permissionDeniedMessage(permission) {
  const label = PERMISSION_LABELS[permission] ?? permission.replaceAll("_", " ");
  return `You need the “${label}” permission to do that.`;
}

/**
 * Returns a result object so store methods can fail predictably without
 * throwing. UI callers can surface `message` in a toast or form error.
 */
export function requirePermission(server, userId, permission) {
  if (hasPermission(server, userId, permission)) return { ok: true };
  return { ok: false, message: permissionDeniedMessage(permission) };
}

export function requireMemberManagement(server, actorId, targetId) {
  if (!canManageMember(server, actorId, targetId)) {
    return {
      ok: false,
      message: "You cannot manage a member whose highest role is equal to or above yours.",
    };
  }
  return { ok: true };
}
