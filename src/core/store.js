import { createInitialData, createAccountWorkspace } from "./mockData.js";
import {
  getSessionAccount,
  logout as endAuthSession,
  updateAccount,
  changePassword as changeAuthPassword,
  deleteAccount as deleteAuthAccount,
} from "./auth.js";
import {
  clamp,
  createId,
  debounce,
  getStatusMeta,
  stripMarkdown,
  truncate,
} from "./utils.js";
import {
  PERMISSIONS,
  canManageMember,
  canManageRole,
  getMemberPermissions,
  hasPermission,
  permissionDeniedMessage,
  requireMemberManagement,
  requirePermission,
} from "./permissions.js";
import { searchMessages } from "./search.js";
import {
  LIMITS,
  cleanSingleLine,
  cleanText,
  normalizeHexColor,
  normalizeReactionSnapshot,
  normalizeUsername,
  sanitizeAttachment,
  sanitizeMediaUrl,
  validId,
} from "./validation.js";
import {
  clearPreferences,
  clearSnapshot,
  loadPreferences,
  loadSnapshot,
  savePreferences,
  saveSnapshot,
} from "./persistence.js";

const THEMES = ["midnight", "obsidian", "nebula"];
const ACCENTS = ["violet", "teal", "rose", "amber", "blue"];
const FONT_SCALES = [90, 100, 110];
const MAX_MESSAGE_LENGTH = LIMITS.messageLength;

const TEMPLATE_DEFINITIONS = {
  community: {
    label: "Community",
    categories: [
      {
        name: "Start Here",
        channels: [
          ["welcome", "announcement", "A warm welcome and the first things to know."],
          ["rules", "text", "How we keep this place thoughtful."],
        ],
      },
      {
        name: "Conversation",
        channels: [
          ["general", "text", "The front porch. Start anywhere."],
          ["introductions", "text", "Say hello and share what you're making."],
          ["Voice Lounge", "voice", "Drop in for a conversation."],
        ],
      },
    ],
  },
  gaming: {
    label: "Gaming",
    categories: [
      {
        name: "The Lobby",
        channels: [
          ["announcements", "announcement", "Schedules, events, and squad news."],
          ["general", "text", "Find your people."],
          ["looking-for-group", "text", "Post a game, a time, and a vibe."],
        ],
      },
      {
        name: "Play",
        channels: [
          ["Squad Alpha", "voice", "First voice room."],
          ["Squad Bravo", "voice", "Second voice room."],
        ],
      },
    ],
  },
  study: {
    label: "Study group",
    categories: [
      {
        name: "Study Hall",
        channels: [
          ["welcome", "announcement", "Plans, resources, and quiet encouragement."],
          ["general", "text", "Share goals and progress."],
          ["resources", "text", "Links worth keeping."],
        ],
      },
      {
        name: "Focus Rooms",
        channels: [
          ["Silent Library", "voice", "Microphones off. Cameras optional."],
          ["Accountability Room", "voice", "Check in, then get to work."],
        ],
      },
    ],
  },
  creator: {
    label: "Creator studio",
    categories: [
      {
        name: "Studio",
        channels: [
          ["announcements", "announcement", "Drops, sessions, and studio news."],
          ["general", "text", "Talk shop with other makers."],
          ["showcase", "text", "Finished pieces and curious experiments."],
        ],
      },
      {
        name: "Workshop",
        channels: [
          ["feedback", "text", "Specific, generous critique."],
          ["Studio Room", "voice", "Live co-working and critiques."],
        ],
      },
    ],
  },
  empty: {
    label: "Blank canvas",
    categories: [
      {
        name: "General",
        channels: [
          ["general", "text", "This is where it begins."],
          ["Voice Lounge", "voice", "A room for spontaneous conversation."],
        ],
      },
    ],
  },
};

function channel(id, categoryId, name, type, topic) {
  return {
    id,
    categoryId,
    name,
    type,
    topic,
    unread: 0,
    mentions: 0,
    voiceUserIds: [],
    slowmode: 0,
    isPrivate: false,
    createdAt: Date.now(),
  };
}

function createPreferencesSnapshot(state) {
  return {
    theme: state.ui.theme,
    accent: state.ui.accent,
    fontScale: state.ui.fontScale,
    compact: state.ui.compact,
    reducedMotion: state.ui.reducedMotion,
    notifications: { ...state.ui.notifications },
  };
}

function initialState(account = null) {
  const scope = account && !account.demo ? account.id : null;
  const snapshot = loadSnapshot(scope);
  let data;
  if (account && !account.demo) {
    data = snapshot ?? createAccountWorkspace(account);
    data.users[account.id] = {
      ...(data.users[account.id] ?? {}),
      id: account.id,
      username: account.username,
      displayName: account.displayName,
      email: account.email,
      accent: account.accent ?? data.users[account.id]?.accent ?? "#8b7cff",
      accentAlt: account.accentAlt ?? data.users[account.id]?.accentAlt ?? "#35d6c5",
      status: account.status ?? data.users[account.id]?.status ?? "online",
      customStatus: account.customStatus ?? data.users[account.id]?.customStatus ?? "",
      bio: account.bio ?? data.users[account.id]?.bio ?? "",
      pronouns: account.pronouns ?? data.users[account.id]?.pronouns ?? "",
      bannerColor: account.bannerColor ?? data.users[account.id]?.bannerColor ?? "#4b3ca8",
      createdAt: account.createdAt ?? data.users[account.id]?.createdAt ?? Date.now(),
      isBot: false,
      badges: data.users[account.id]?.badges ?? ["New member"],
    };
    data.currentUserId = account.id;
  } else {
    data = snapshot ?? createInitialData();
  }
  const preferences = loadPreferences(scope);
  const theme = THEMES.includes(preferences.theme) ? preferences.theme : "midnight";
  const fontScale = FONT_SCALES.includes(preferences.fontScale) ? preferences.fontScale : 100;
  const currentServer =
    data.servers.find((server) => server.id === "s-neon") ?? data.servers[0] ?? null;
  const initialChannel =
    currentServer?.channels.find((channel) => channel.type === "text") ?? currentServer?.channels[0];

  const firstChannelByServer = {};
  for (const server of data.servers) {
    const first = server.channels.find((channel) => channel.type === "text") ?? server.channels[0];
    if (first) firstChannelByServer[server.id] = first.id;
  }

  return {
    data,
    ui: {
      view: "server",
      activeServerId: currentServer?.id ?? null,
      activeChannelId: initialChannel?.id ?? null,
      activeDmId: null,
      lastChannelByServer: firstChannelByServer,
      friendsTab: "online",
      memberListOpen: typeof window === "undefined" ? true : window.innerWidth >= 1180,
      detailPanel: null,
      searchQuery: "",
      replyToId: null,
      editingMessageId: null,
      sidebarOpen: false,
      mobileMembersOpen: false,
      theme,
      accent: preferences.accent ?? "violet",
      fontScale,
      compact: Boolean(preferences.compact),
      reducedMotion: Boolean(preferences.reducedMotion),
      notifications: {
        sounds: true,
        desktop: false,
        mentionsOnly: true,
        ...(preferences.notifications ?? {}),
      },
      mutedConversationIds: [],
      serverSettingsSection: "overview",
      userSettingsSection: "account",
      connectionTone: "calm",
      voiceDockCollapsed: false,
    },
    voice: {
      connected: false,
      connecting: false,
      channelId: null,
      serverId: null,
      muted: false,
      deafened: false,
      camera: false,
      screen: false,
      screenUnavailable: false,
      cameraUnavailable: false,
      participants: [],
      speakingUserId: null,
      latency: 36,
      roomStartedAt: null,
      captureMode: "mock",
    },
    runtime: {
      typing: {},
      toasts: [],
      connectionMode: "mock",
      socketConnected: false,
      jumpingMessageId: null,
      lastError: null,
    },
  };
}

export class Store {
  constructor(account = getSessionAccount()) {
    this.account = account;
    this.storageScope = account && !account.demo ? account.id : null;
    this.state = initialState(account);
    this.listeners = new Set();
    this.persistSnapshot = debounce(
      () => saveSnapshot(this.state.data, this.storageScope),
      280,
    );
    this.persistPreferences = debounce(
      () => savePreferences(createPreferencesSnapshot(this.state), this.storageScope),
      180,
    );
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(domains = ["all"], options = {}) {
    const domainSet = new Set(domains);
    const meta = { domains: domainSet, ...options };
    for (const listener of this.listeners) {
      listener(this.state, meta);
    }
    if (options.persist !== false) {
      this.persistSnapshot();
      this.persistPreferences();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Selectors                                                          */
  /* ------------------------------------------------------------------ */

  getUser(userId) {
    return this.state.data.users[userId] ?? null;
  }

  getCurrentUser() {
    return this.getUser(this.state.data.currentUserId);
  }

  getServer(serverId = this.state.ui.activeServerId) {
    return this.state.data.servers.find((server) => server.id === serverId) ?? null;
  }

  getChannel(channelId = this.state.ui.activeChannelId, serverId = null) {
    if (serverId) {
      return this.getServer(serverId)?.channels.find((channel) => channel.id === channelId) ?? null;
    }
    for (const server of this.state.data.servers) {
      const channel = server.channels.find((candidate) => candidate.id === channelId);
      if (channel) return channel;
    }
    return null;
  }

  getServerForChannel(channelId) {
    return (
      this.state.data.servers.find((server) =>
        server.channels.some((channel) => channel.id === channelId),
      ) ?? null
    );
  }

  getDm(dmId = this.state.ui.activeDmId) {
    return this.state.data.dms.find((dm) => dm.id === dmId) ?? null;
  }

  getActiveConversationId() {
    if (this.state.ui.view === "server") return this.state.ui.activeChannelId;
    if (this.state.ui.view === "dm") return this.state.ui.activeDmId;
    return null;
  }

  getMessages(conversationId) {
    return this.state.data.messages[conversationId] ?? [];
  }

  getMember(serverId, userId) {
    return this.getServer(serverId)?.members.find((member) => member.userId === userId) ?? null;
  }

  getRole(serverId, roleId) {
    return this.getServer(serverId)?.roles.find((role) => role.id === roleId) ?? null;
  }

  getTopRole(serverId, userId) {
    const server = this.getServer(serverId);
    const member = this.getMember(serverId, userId);
    if (!server || !member) return null;
    return (
      [...server.roles]
        .filter((role) => member.roleIds.includes(role.id))
        .sort((first, second) => second.position - first.position)[0] ?? null
    );
  }

  getPermissions(serverId = this.state.ui.activeServerId, userId = this.state.data.currentUserId) {
    return getMemberPermissions(this.getServer(serverId), userId);
  }

  can(serverId, permission, userId = this.state.data.currentUserId) {
    return hasPermission(this.getServer(serverId), userId, permission);
  }

  canManageMember(serverId, targetId, actorId = this.state.data.currentUserId) {
    return canManageMember(this.getServer(serverId), actorId, targetId);
  }

  canOpenServerSettings(serverId = this.state.ui.activeServerId, userId = this.state.data.currentUserId) {
    const server = this.getServer(serverId);
    return [
      PERMISSIONS.manageServer,
      PERMISSIONS.manageRoles,
      PERMISSIONS.kickMembers,
      PERMISSIONS.timeoutMembers,
    ].some((permission) => hasPermission(server, userId, permission));
  }

  getConversationServer(conversationId) {
    if (!conversationId) return null;
    return this.getServerForChannel(conversationId);
  }

  canSendMessage(conversationId) {
    const server = this.getConversationServer(conversationId);
    if (!server) return true;
    return hasPermission(server, this.state.data.currentUserId, PERMISSIONS.sendMessages);
  }

  canManageMessages(conversationId) {
    const server = this.getConversationServer(conversationId);
    if (!server) return true;
    return hasPermission(server, this.state.data.currentUserId, PERMISSIONS.manageMessages);
  }

  canPinMessages(conversationId) {
    return this.canManageMessages(conversationId);
  }

  canAttachFiles(conversationId) {
    const server = this.getConversationServer(conversationId);
    if (!server) return true;
    return hasPermission(server, this.state.data.currentUserId, PERMISSIONS.attachFiles);
  }

  deny(permission, message = null) {
    this.addToast({
      title: "Permission required",
      message: message ?? permissionDeniedMessage(permission),
      type: "warning",
      icon: "bi-shield-lock",
      duration: 3_800,
    });
    return false;
  }

  requireServerPermission(serverId, permission, userId = this.state.data.currentUserId) {
    const result = requirePermission(this.getServer(serverId), userId, permission);
    if (!result.ok) this.deny(permission, result.message);
    return result;
  }

  isConversationMuted(conversationId) {
    return this.state.ui.mutedConversationIds.includes(conversationId);
  }

  findMessage(conversationId, messageId) {
    return this.getMessages(conversationId).find((message) => message.id === messageId) ?? null;
  }

  findMessageAcrossConversations(messageId) {
    for (const [conversationId, conversationMessages] of Object.entries(this.state.data.messages)) {
      const message = conversationMessages.find((candidate) => candidate.id === messageId);
      if (message) return { conversationId, message };
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Navigation                                                         */
  /* ------------------------------------------------------------------ */

  selectServer(serverId) {
    const server = this.getServer(serverId);
    if (!server) return;

    if (this.state.ui.view === "server" && this.state.ui.activeServerId) {
      this.state.ui.lastChannelByServer[this.state.ui.activeServerId] = this.state.ui.activeChannelId;
    }

    const remembered = this.state.ui.lastChannelByServer[serverId];
    const channel =
      server.channels.find((candidate) => candidate.id === remembered && candidate.type !== "voice") ??
      server.channels.find((candidate) => candidate.type === "text") ??
      server.channels[0];

    this.state.ui.view = "server";
    this.state.ui.activeServerId = server.id;
    this.state.ui.activeChannelId = channel?.id ?? null;
    this.state.ui.activeDmId = null;
    this.state.ui.searchQuery = "";
    this.state.ui.replyToId = null;
    this.state.ui.editingMessageId = null;
    this.state.ui.detailPanel = null;
    this.state.ui.sidebarOpen = false;
    this.state.ui.mobileMembersOpen = false;
    if (channel) this.markChannelRead(channel.id);
    this.notify(["rail", "sidebar", "header", "main", "members", "drawer", "voice"]);
  }

  selectChannel(channelId) {
    const server = this.getServerForChannel(channelId);
    const channel = this.getChannel(channelId);
    if (!server || !channel || ["voice", "stage"].includes(channel.type)) return;

    this.state.ui.view = "server";
    this.state.ui.activeServerId = server.id;
    this.state.ui.activeChannelId = channelId;
    this.state.ui.activeDmId = null;
    this.state.ui.lastChannelByServer[server.id] = channelId;
    this.state.ui.searchQuery = "";
    this.state.ui.replyToId = null;
    this.state.ui.editingMessageId = null;
    this.state.ui.detailPanel = null;
    this.state.ui.sidebarOpen = false;
    this.state.ui.mobileMembersOpen = false;
    this.markChannelRead(channelId);
    this.notify(["rail", "sidebar", "header", "main", "members", "drawer"]);
  }

  selectHome(view = "friends") {
    const allowedViews = ["friends", "activity", "requests"];
    this.state.ui.view = allowedViews.includes(view) ? view : "friends";
    this.state.ui.activeDmId = null;
    this.state.ui.searchQuery = "";
    this.state.ui.replyToId = null;
    this.state.ui.editingMessageId = null;
    this.state.ui.detailPanel = null;
    this.state.ui.sidebarOpen = false;
    this.state.ui.mobileMembersOpen = false;
    this.notify(["rail", "sidebar", "header", "main", "members", "drawer"]);
  }

  selectDm(dmId) {
    const dm = this.getDm(dmId);
    if (!dm) return;
    this.state.ui.view = "dm";
    this.state.ui.activeDmId = dmId;
    this.state.ui.searchQuery = "";
    this.state.ui.replyToId = null;
    this.state.ui.editingMessageId = null;
    this.state.ui.detailPanel = null;
    this.state.ui.sidebarOpen = false;
    this.state.ui.mobileMembersOpen = false;
    dm.unread = 0;
    dm.mentions = 0;
    this.notify(["rail", "sidebar", "header", "main", "members", "drawer"]);
  }

  setFriendsTab(tab) {
    if (!["online", "all", "pending"].includes(tab)) return;
    this.state.ui.friendsTab = tab;
    this.notify(["main"], { persist: false });
  }

  setDetailPanel(panel) {
    const allowedPanels = ["pinned", "threads", "details"];
    this.state.ui.detailPanel =
      this.state.ui.detailPanel === panel ? null : allowedPanels.includes(panel) ? panel : null;
    this.notify(["drawer", "members"], { persist: false });
  }

  toggleMemberList() {
    const compactLayout =
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1180px)").matches;
    if (compactLayout) {
      const next = !this.state.ui.mobileMembersOpen;
      this.state.ui.memberListOpen = next;
      this.state.ui.mobileMembersOpen = next;
    } else {
      this.state.ui.memberListOpen = !this.state.ui.memberListOpen;
      this.state.ui.mobileMembersOpen = false;
    }
    this.notify(["members"], { persist: false });
  }

  openSidebar() {
    this.state.ui.sidebarOpen = true;
    this.notify(["sidebar"], { persist: false });
  }

  closeSidebar() {
    this.state.ui.sidebarOpen = false;
    this.notify(["sidebar"], { persist: false });
  }

  closeMobilePanels() {
    this.state.ui.sidebarOpen = false;
    this.state.ui.mobileMembersOpen = false;
    this.notify(["sidebar", "members"], { persist: false });
  }

  setSearchQuery(query) {
    this.state.ui.searchQuery = cleanText(String(query ?? ""), LIMITS.searchQuery).replace(/\s+/g, " ");
    this.notify(["messages"], { persist: false });
  }

  setReplyTo(messageId) {
    this.state.ui.replyToId = messageId;
    this.state.ui.editingMessageId = null;
    this.notify(["composer", "messages"], { persist: false });
  }

  clearReply() {
    this.state.ui.replyToId = null;
    this.notify(["composer"], { persist: false });
  }

  setEditingMessage(messageId) {
    this.state.ui.editingMessageId = messageId;
    this.state.ui.replyToId = null;
    this.notify(["messages", "composer"], { persist: false });
  }

  clearEditingMessage() {
    this.state.ui.editingMessageId = null;
    this.notify(["messages"], { persist: false });
  }

  toggleCategory(categoryId) {
    const server = this.getServer();
    const category = server?.categories.find((candidate) => candidate.id === categoryId);
    if (!category) return;
    category.collapsed = !category.collapsed;
    this.notify(["sidebar"]);
  }

  markChannelRead(channelId) {
    const channel = this.getChannel(channelId);
    if (!channel) return;
    channel.unread = 0;
    channel.mentions = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Messaging                                                          */
  /* ------------------------------------------------------------------ */

  sendMessage({ content = "", attachments = [], replyToId = null, conversationId = null }) {
    const currentUser = this.getCurrentUser();
    const targetConversation = conversationId ?? this.getActiveConversationId();
    if (!targetConversation || !currentUser) return null;

    const conversation = resolveConversation(this.state, targetConversation);
    if (!conversation) return null;

    const server = conversation.kind === "channel" ? conversation.server : null;
    if (server && !hasPermission(server, currentUser.id, PERMISSIONS.sendMessages)) {
      this.deny(PERMISSIONS.sendMessages);
      return null;
    }

    const member = server ? this.getMember(server.id, currentUser.id) : null;
    if (member?.timeoutUntil && member.timeoutUntil > Date.now()) {
      this.addToast({
        title: "You are timed out",
        message: "A moderator has paused your messages in this server. Try again later.",
        type: "warning",
        icon: "bi-hourglass-split",
        duration: 4_000,
      });
      return null;
    }

    const cleanContent = cleanText(content, MAX_MESSAGE_LENGTH);
    const safeAttachments = attachments
      .slice(0, LIMITS.messageAttachments)
      .map((attachment) => sanitizeAttachment(attachment))
      .filter((attachment) => attachment.url);
    if (!cleanContent && !safeAttachments.length) return null;

    if (safeAttachments.length && server && !hasPermission(server, currentUser.id, PERMISSIONS.attachFiles)) {
      this.deny(PERMISSIONS.attachFiles);
      return null;
    }

    let safeContent = cleanContent;
    const mentionsEveryone = /@everyone\b|@here\b/i.test(cleanContent);
    if (mentionsEveryone && server && !hasPermission(server, currentUser.id, PERMISSIONS.mentionEveryone)) {
      safeContent = cleanContent.replace(/@(everyone|here)\b/gi, "@\u200b$1");
      this.addToast({
        title: "Mass mention blocked",
        message: "You do not have permission to mention everyone in this server.",
        type: "warning",
        icon: "bi-at",
        duration: 3_400,
      });
    }

    const message = {
      id: createId("m"),
      authorId: currentUser.id,
      content: safeContent,
      createdAt: Date.now(),
      editedAt: null,
      replyToId: replyToId ?? this.state.ui.replyToId,
      attachments: safeAttachments,
      reactions: [],
      pinned: false,
      threadCount: 0,
      pending: true,
      failed: false,
      error: null,
      mentionsEveryone: mentionsEveryone && safeContent === cleanContent,
    };

    if (!this.state.data.messages[targetConversation]) {
      this.state.data.messages[targetConversation] = [];
    }
    this.state.data.messages[targetConversation].push(message);
    if (conversation.kind === "dm") {
      conversation.dm.lastActivityAt = message.createdAt;
    }

    this.state.ui.replyToId = null;
    this.state.ui.editingMessageId = null;
    this.notify(["messages", "composer", "sidebar", "header"], { source: "local-message" });

    return message;
  }

  receiveMessage(incoming, options = {}) {
    if (!incoming?.id || !incoming?.authorId) return null;
    const conversationId = incoming.channelId ?? incoming.dmId;
    if (!conversationId) return null;

    if (!this.state.data.messages[conversationId]) {
      this.state.data.messages[conversationId] = [];
    }

    const conversation = resolveConversation(this.state, conversationId);
    if (!conversation) return null;

    const existingIndex = this.state.data.messages[conversationId].findIndex(
      (message) => message.id === incoming.id,
    );
    const normalized = {
      ...incoming,
      content: cleanText(incoming.content, MAX_MESSAGE_LENGTH),
      createdAt: Number.isFinite(Number(incoming.createdAt)) ? Number(incoming.createdAt) : Date.now(),
      pending: false,
      failed: false,
      error: null,
      reactions: normalizeReactionSnapshot(incoming.reactions ?? []),
      attachments: Array.isArray(incoming.attachments)
        ? incoming.attachments
            .slice(0, LIMITS.messageAttachments)
            .map((attachment) => sanitizeAttachment(attachment))
        : [],
      threadCount: Math.max(0, Number(incoming.threadCount) || 0),
    };

    if (existingIndex >= 0) {
      this.state.data.messages[conversationId][existingIndex] = {
        ...this.state.data.messages[conversationId][existingIndex],
        ...normalized,
      };
    } else {
      this.state.data.messages[conversationId].push(normalized);
    }

    if (conversation.kind === "dm") {
      conversation.dm.lastActivityAt = normalized.createdAt ?? Date.now();
    }

    const isActive = this.getActiveConversationId() === conversationId && this.state.ui.view !== "friends";
    const fromCurrentUser = normalized.authorId === this.state.data.currentUserId;
    const currentUser = this.getCurrentUser();
    const mentionsCurrentUser =
      conversation.kind === "dm" ||
      Boolean(currentUser && new RegExp(`@${String(currentUser.username).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(normalized.content)) ||
      /@everyone\b|@here\b/.test(normalized.content);

    if (!isActive && !fromCurrentUser && !options.silent) {
      if (conversation.kind === "channel") {
        conversation.channel.unread = (conversation.channel.unread ?? 0) + 1;
        if (mentionsCurrentUser) conversation.channel.mentions = (conversation.channel.mentions ?? 0) + 1;
      } else {
        conversation.dm.unread = (conversation.dm.unread ?? 0) + 1;
        if (mentionsCurrentUser) conversation.dm.mentions = (conversation.dm.mentions ?? 0) + 1;
      }

      if (!this.isConversationMuted(conversationId)) {
        const author = this.getUser(normalized.authorId);
        const preview = truncate(
          stripMarkdown(normalized.content || (normalized.attachments.length ? "Sent an attachment" : "")),
          88,
        );
        this.addToast({
          title: conversation.title,
          message: `${author?.displayName ?? "Someone"}: ${preview}`,
          type: "message",
          icon: "bi-chat-left-text",
          duration: 4200,
        });
      }
    }

    this.clearTypingUser(conversationId, normalized.authorId, false);
    this.notify(["messages", "sidebar", "rail", "header"], {
      source: "remote-message",
      skipAutoscroll: !isActive,
    });
    return { message: normalized, active: isActive, conversationId };
  }

  markMessageSettled(conversationId, messageId) {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return;
    message.pending = false;
    message.failed = false;
    message.error = null;
    this.notify(["messages"], { persist: false });
  }

  markMessageFailed(conversationId, messageId, error = "The message could not be delivered.") {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return false;
    message.pending = false;
    message.failed = true;
    message.error = String(error).slice(0, 180);
    this.notify(["messages"], { persist: true });
    return true;
  }

  markMessagePending(conversationId, messageId) {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return false;
    message.pending = true;
    message.failed = false;
    message.error = null;
    this.notify(["messages"], { persist: false });
    return true;
  }

  editMessage(conversationId, messageId, content) {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return null;
    if (message.authorId !== this.state.data.currentUserId) {
      this.deny(PERMISSIONS.manageMessages, "You can only edit your own messages.");
      return null;
    }
    const cleanContent = cleanText(content, MAX_MESSAGE_LENGTH);
    if (!cleanContent) return null;
    message.content = cleanContent;
    message.editedAt = Date.now();
    this.state.ui.editingMessageId = null;
    this.notify(["messages", "composer"], { source: "message-edit" });
    return message;
  }

  receiveEdit(conversationId, messageId, content) {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return;
    message.content = cleanText(content, MAX_MESSAGE_LENGTH);
    message.editedAt = Date.now();
    this.notify(["messages"], { persist: true });
  }

  deleteMessage(conversationId, messageId) {
    const messages = this.state.data.messages[conversationId];
    if (!messages) return false;
    const index = messages.findIndex((message) => message.id === messageId);
    if (index < 0) return false;
    const message = messages[index];
    const canModerate = this.canManageMessages(conversationId);
    if (message.authorId !== this.state.data.currentUserId && !canModerate) {
      this.deny(PERMISSIONS.manageMessages, "You can only delete your own messages in this channel.");
      return false;
    }
    messages.splice(index, 1);
    if (this.state.ui.replyToId === messageId) this.state.ui.replyToId = null;
    if (this.state.ui.editingMessageId === messageId) this.state.ui.editingMessageId = null;
    this.notify(["messages", "composer", "drawer"], { source: "message-delete" });
    return true;
  }

  receiveDelete(conversationId, messageId) {
    const messages = this.state.data.messages[conversationId];
    if (!messages) return;
    const index = messages.findIndex((message) => message.id === messageId);
    if (index < 0) return;
    messages.splice(index, 1);
    this.notify(["messages", "drawer"]);
  }

  toggleReaction(conversationId, messageId, emoji) {
    const message = this.findMessage(conversationId, messageId);
    const currentUserId = this.state.data.currentUserId;
    if (!message) return null;
    const cleanEmoji = cleanText(emoji, LIMITS.reactionEmoji);
    if (!cleanEmoji) return null;
    const server = this.getConversationServer(conversationId);
    if (server && !hasPermission(server, currentUserId, PERMISSIONS.addReactions)) {
      this.deny(PERMISSIONS.addReactions);
      return null;
    }

    message.reactions ??= [];
    let reactionEntry = message.reactions.find((entry) => entry.emoji === cleanEmoji);
    if (!reactionEntry) {
      reactionEntry = { emoji: cleanEmoji, userIds: [] };
      message.reactions.push(reactionEntry);
    }
    const index = reactionEntry.userIds.indexOf(currentUserId);
    const added = index < 0;
    if (added) {
      reactionEntry.userIds.push(currentUserId);
    } else {
      reactionEntry.userIds.splice(index, 1);
      if (!reactionEntry.userIds.length) {
        message.reactions = message.reactions.filter((entry) => entry.emoji !== cleanEmoji);
      }
    }
    this.notify(["messages"], { source: "reaction", persist: true });
    return { emoji: cleanEmoji, added, messageId: messageId, conversationId };
  }

  receiveReaction(conversationId, messageId, emoji, userId) {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return;
    const cleanEmoji = cleanText(emoji, LIMITS.reactionEmoji);
    if (!cleanEmoji || !validId(userId)) return;
    message.reactions ??= [];
    let reactionEntry = message.reactions.find((entry) => entry.emoji === cleanEmoji);
    if (!reactionEntry) {
      reactionEntry = { emoji: cleanEmoji, userIds: [] };
      message.reactions.push(reactionEntry);
    }
    if (!reactionEntry.userIds.includes(userId)) reactionEntry.userIds.push(userId);
    this.notify(["messages"]);
  }

  receiveReactions(conversationId, messageId, reactions = []) {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return;
    message.reactions = normalizeReactionSnapshot(reactions);
    this.notify(["messages"], { source: "reaction", persist: true });
  }

  receivePin(conversationId, messageId, pinned) {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return;
    message.pinned = Boolean(pinned);
    this.notify(["messages", "drawer"]);
  }

  togglePin(conversationId, messageId) {
    const message = this.findMessage(conversationId, messageId);
    if (!message) return false;
    if (!this.canPinMessages(conversationId)) {
      this.deny(PERMISSIONS.manageMessages, "You need permission to manage messages before pinning.");
      return false;
    }
    message.pinned = !message.pinned;
    this.addToast({
      title: message.pinned ? "Message pinned" : "Message unpinned",
      message: message.pinned ? "It is now available in Pinned Messages." : "Removed from Pinned Messages.",
      type: "success",
      icon: message.pinned ? "bi-pin-angle-fill" : "bi-pin-angle",
      duration: 2600,
    });
    this.notify(["messages", "drawer"]);
    return message.pinned;
  }

  /* ------------------------------------------------------------------ */
  /* Typing                                                             */
  /* ------------------------------------------------------------------ */

  setTypingUser(conversationId, userId, isTyping) {
    if (userId === this.state.data.currentUserId) return;
    if (!this.state.runtime.typing[conversationId]) {
      this.state.runtime.typing[conversationId] = {};
    }
    if (isTyping) {
      this.state.runtime.typing[conversationId][userId] = Date.now() + 5_000;
    } else {
      delete this.state.runtime.typing[conversationId][userId];
    }
    this.notify(["typing"], { persist: false });
  }

  clearTypingUser(conversationId, userId, notify = true) {
    const typing = this.state.runtime.typing[conversationId];
    if (!typing || !typing[userId]) return;
    delete typing[userId];
    if (notify) this.notify(["typing"], { persist: false });
  }

  getTypingUsers(conversationId) {
    const typing = this.state.runtime.typing[conversationId] ?? {};
    const now = Date.now();
    return Object.entries(typing)
      .filter(([, expiresAt]) => expiresAt > now)
      .map(([userId]) => this.getUser(userId))
      .filter(Boolean);
  }

  pruneTyping() {
    const now = Date.now();
    let changed = false;
    for (const typing of Object.values(this.state.runtime.typing)) {
      for (const [userId, expiresAt] of Object.entries(typing)) {
        if (expiresAt <= now) {
          delete typing[userId];
          changed = true;
        }
      }
    }
    if (changed) this.notify(["typing"], { persist: false });
  }

  /* ------------------------------------------------------------------ */
  /* Friends and direct messages                                        */
  /* ------------------------------------------------------------------ */

  sendFriendRequest(handle) {
    const normalized = normalizeUsername(handle);
    if (!normalized) return { ok: false, message: "Enter a username to send a request." };
    if (normalized === this.getCurrentUser()?.username.toLowerCase()) {
      return { ok: false, message: "You are already your own best friend." };
    }

    const user = Object.values(this.state.data.users).find(
      (candidate) =>
        candidate.username.toLowerCase() === normalized ||
        candidate.displayName.toLowerCase() === normalized,
    );
    if (!user) return { ok: false, message: "No NexCord user matches that username." };
    if (this.state.data.friends.friends.includes(user.id)) {
      return { ok: false, message: `${user.displayName} is already your friend.` };
    }
    if (this.state.data.friends.incoming.some((request) => request.userId === user.id)) {
      return {
        ok: false,
        message: `${user.displayName} already sent you a request. Check Pending.`,
      };
    }
    if (this.state.data.friends.outgoing.some((request) => request.userId === user.id)) {
      return { ok: false, message: `A request to ${user.displayName} is already pending.` };
    }

    this.state.data.friends.outgoing.push({
      id: createId("fr-out"),
      userId: user.id,
      createdAt: Date.now(),
      note: "",
    });
    this.notify(["main", "sidebar"]);
    return { ok: true, message: `Friend request sent to ${user.displayName}.`, user };
  }

  acceptFriendRequest(requestId) {
    const request = this.state.data.friends.incoming.find((entry) => entry.id === requestId);
    if (!request) return null;
    const user = this.getUser(request.userId);
    this.state.data.friends.incoming = this.state.data.friends.incoming.filter(
      (entry) => entry.id !== requestId,
    );
    if (!this.state.data.friends.friends.includes(request.userId)) {
      this.state.data.friends.friends.push(request.userId);
    }
    this.state.ui.friendsTab = "online";
    this.addToast({
      title: "Friend request accepted",
      message: `${user?.displayName ?? "Your new friend"} is now in your friends list.`,
      type: "success",
      icon: "bi-person-check",
    });
    this.notify(["main", "sidebar"]);
    return user;
  }

  ignoreFriendRequest(requestId) {
    this.state.data.friends.incoming = this.state.data.friends.incoming.filter(
      (entry) => entry.id !== requestId,
    );
    this.notify(["main"]);
  }

  cancelFriendRequest(requestId) {
    this.state.data.friends.outgoing = this.state.data.friends.outgoing.filter(
      (entry) => entry.id !== requestId,
    );
    this.notify(["main"]);
  }

  removeFriend(userId) {
    this.state.data.friends.friends = this.state.data.friends.friends.filter((id) => id !== userId);
    this.addToast({
      title: "Friend removed",
      message: `${this.getUser(userId)?.displayName ?? "The user"} was removed from your friends.`,
      type: "info",
      icon: "bi-person-dash",
    });
    this.notify(["main", "sidebar"]);
  }

  createDmWithUser(userId) {
    if (!userId || userId === this.state.data.currentUserId) return null;
    const existing = this.state.data.dms.find(
      (dm) =>
        dm.type === "dm" &&
        dm.userIds.length === 2 &&
        dm.userIds.includes(this.state.data.currentUserId) &&
        dm.userIds.includes(userId),
    );
    if (existing) {
      this.selectDm(existing.id);
      return existing;
    }
    const user = this.getUser(userId);
    const dm = {
      id: createId("dm"),
      type: "dm",
      name: null,
      userIds: [this.state.data.currentUserId, userId],
      unread: 0,
      mentions: 0,
      lastActivityAt: Date.now(),
      accent: user?.accent ?? "#8b7cff",
    };
    this.state.data.dms.unshift(dm);
    this.state.data.messages[dm.id] = [];
    this.selectDm(dm.id);
    return dm;
  }

  createGroupDm({ name = "", userIds = [] }) {
    const uniqueRecipients = [...new Set(userIds)].filter(
      (userId) => userId !== this.state.data.currentUserId && this.state.data.users[userId],
    );
    if (uniqueRecipients.length < 2) {
      return { ok: false, message: "Choose at least two people for a group conversation." };
    }
    const cleanedName = name.trim();
    const labels = uniqueRecipients
      .slice(0, 3)
      .map((userId) => this.getUser(userId)?.displayName.split(" ")[0])
      .filter(Boolean);
    const dm = {
      id: createId("dm-group"),
      type: "group",
      name: cleanedName || `${labels.join(", ")}${uniqueRecipients.length > 3 ? " +" : ""}`,
      userIds: [this.state.data.currentUserId, ...uniqueRecipients],
      unread: 0,
      mentions: 0,
      lastActivityAt: Date.now(),
      accent: "#b58cff",
    };
    this.state.data.dms.unshift(dm);
    this.state.data.messages[dm.id] = [
      {
        id: createId("m-system"),
        authorId: this.state.data.currentUserId,
        content: `Created **${dm.name}** with ${uniqueRecipients.length + 1} members.`,
        createdAt: Date.now(),
        editedAt: null,
        replyToId: null,
        attachments: [],
        reactions: [],
        pinned: false,
        threadCount: 0,
        pending: false,
        mentionsEveryone: false,
        system: true,
      },
    ];
    this.selectDm(dm.id);
    return { ok: true, dm };
  }

  respondToMessageRequest(requestId, accept) {
    const request = this.state.data.messageRequests.find((entry) => entry.id === requestId);
    if (!request) return;
    this.state.data.messageRequests = this.state.data.messageRequests.filter(
      (entry) => entry.id !== requestId,
    );
    if (!accept) {
      this.notify(["main", "sidebar"]);
      return;
    }
    const user = this.getUser(request.userId);
    if (user && !this.state.data.friends.friends.includes(user.id)) {
      this.state.data.friends.friends.push(user.id);
    }
    const dm = this.createDmWithUser(request.userId);
    if (dm) {
      this.state.data.messages[dm.id] = [
        {
          id: createId("m"),
          authorId: request.userId,
          content: request.preview,
          createdAt: request.createdAt,
          editedAt: null,
          replyToId: null,
          attachments: [],
          reactions: [],
          pinned: false,
          threadCount: 0,
          pending: false,
          mentionsEveryone: false,
        },
      ];
      this.selectDm(dm.id);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Servers, channels and roles                                        */
  /* ------------------------------------------------------------------ */

  createServer({ name, template = "community", color = "#7c6cff", icon = null }) {
    const cleanName = String(name).trim().slice(0, 60);
    if (!cleanName) return { ok: false, message: "Give your server a name." };

    const definition = TEMPLATE_DEFINITIONS[template] ?? TEMPLATE_DEFINITIONS.community;
    const serverId = createId("s");
    const baseRoles = this.state.data.servers[0]?.roles ?? [];
    const shortName = cleanName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("");

    const categories = definition.categories.map((category, categoryIndex) => ({
      id: `${serverId}-cat-${categoryIndex}`,
      name: category.name,
      collapsed: false,
    }));

    const channels = definition.categories.flatMap((category, categoryIndex) =>
      category.channels.map(([channelName, type, topic], channelIndex) =>
        channel(
          `${serverId}-c-${categoryIndex}-${channelIndex}-${channelName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")}`,
          categories[categoryIndex].id,
          channelName,
          type,
          topic,
        ),
      ),
    );

    const server = {
      id: serverId,
      name: cleanName,
      shortName,
      color,
      accentAlt: "#35d6c5",
      description: `${cleanName} is a new community on NexCord.`,
      ownerId: this.state.data.currentUserId,
      createdAt: Date.now(),
      boostLevel: 0,
      categories,
      channels,
      roles: structuredClone(baseRoles),
      members: [
        {
          userId: this.state.data.currentUserId,
          roleIds: ["role-founder"],
          joinedAt: Date.now(),
          timeoutUntil: null,
        },
        {
          userId: "u-nexbot",
          roleIds: ["role-bot"],
          joinedAt: Date.now(),
          timeoutUntil: null,
        },
      ],
      invites: [
        {
          code: `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20)}-${Math.random()
            .toString(36)
            .slice(2, 6)}`,
          createdBy: this.state.data.currentUserId,
          uses: 0,
          expiresAt: null,
        },
      ],
      settings: {
        systemChannelId: channels[0]?.id ?? null,
        welcomeChannelId: channels.find((candidate) => candidate.type === "text")?.id ?? null,
        defaultNotifications: "mentions",
      },
      icon,
      isNew: true,
    };

    this.state.data.servers.push(server);
    this.state.ui.view = "server";
    this.state.ui.activeServerId = server.id;
    this.state.ui.activeChannelId =
      server.channels.find((candidate) => candidate.type === "text")?.id ??
      server.channels[0]?.id ??
      null;
    this.state.ui.activeDmId = null;
    this.state.ui.detailPanel = null;
    this.state.ui.lastChannelByServer[server.id] = this.state.ui.activeChannelId;
    this.notify(["rail", "sidebar", "header", "main", "members", "drawer"]);
    this.addToast({
      title: "Server created",
      message: `${cleanName} is ready. Invite a few good people.`,
      type: "success",
      icon: "bi-stars",
    });
    return { ok: true, server };
  }

  joinExploreServer(exploreId) {
    const explore = this.state.data.exploreServers.find((server) => server.id === exploreId);
    if (!explore) return { ok: false, message: "That community could not be found." };
    const result = this.createServer({
      name: explore.name,
      template: explore.tags.includes("Focus") ? "study" : "community",
      color: explore.color,
    });
    return result;
  }

  joinServer(code) {
    const cleaned = String(code)
      .trim()
      .replace(/^https?:\/\/[^/]+\//i, "")
      .replace(/^\/?/, "")
      .replace(/\/$/, "");
    if (!cleaned) return { ok: false, message: "Enter an invite code or link." };

    for (const server of this.state.data.servers) {
      const invite = server.invites.find((entry) => entry.code.toLowerCase() === cleaned.toLowerCase());
      if (!invite) continue;
      if (server.members.some((member) => member.userId === this.state.data.currentUserId)) {
        this.selectServer(server.id);
        return { ok: true, server, alreadyMember: true };
      }
      server.members.push({
        userId: this.state.data.currentUserId,
        roleIds: ["role-member"],
        joinedAt: Date.now(),
        timeoutUntil: null,
      });
      invite.uses += 1;
      this.selectServer(server.id);
      this.addToast({
        title: "Welcome aboard",
        message: `You joined ${server.name}.`,
        type: "success",
        icon: "bi-door-open",
      });
      return { ok: true, server };
    }
    return { ok: false, message: "That invite is invalid or has expired." };
  }

  createChannel({ serverId, categoryId, name, type = "text", topic = "", isPrivate = false }) {
    const server = this.getServer(serverId);
    if (!server) return { ok: false, message: "Select a server first." };
    const permission = this.requireServerPermission(server.id, PERMISSIONS.manageChannels);
    if (!permission.ok) return permission;
    const cleanName = cleanSingleLine(name, LIMITS.channelName)
      .replace(/#/g, "")
      .replace(/\s+/g, "-")
      .replace(/[^a-zA-Z0-9-_]/g, "")
      .slice(0, LIMITS.channelName);
    if (!cleanName) return { ok: false, message: "Give the channel a name." };
    if (server.channels.some((channel) => channel.name.toLowerCase() === cleanName.toLowerCase())) {
      return { ok: false, message: "A channel with that name already exists." };
    }
    const category =
      server.categories.find((candidate) => candidate.id === categoryId) ?? server.categories[0];
    if (!category) return { ok: false, message: "Create a category before adding a channel." };
    if (!["text", "announcement", "voice", "stage", "forum"].includes(type)) {
      return { ok: false, message: "That channel type is not supported." };
    }

    const channelEntry = {
      id: createId("c"),
      categoryId: category.id,
      name: cleanName,
      type,
      topic: cleanText(topic, 240),
      unread: 0,
      mentions: 0,
      voiceUserIds: [],
      slowmode: 0,
      isPrivate: Boolean(isPrivate),
      createdAt: Date.now(),
    };
    server.channels.push(channelEntry);
    this.state.data.messages[channelEntry.id] = [];
    this.notify(["sidebar", "header", "main", "members"]);
    this.addToast({
      title: "Channel created",
      message: `#${channelEntry.name} is ready for conversation.`,
      type: "success",
      icon: "bi-hash",
    });
    return { ok: true, channel: channelEntry, server };
  }

  createCategory({ serverId, name }) {
    const server = this.getServer(serverId);
    if (!server) return { ok: false, message: "Select a server first." };
    const permission = this.requireServerPermission(server.id, PERMISSIONS.manageChannels);
    if (!permission.ok) return permission;
    const cleanName = cleanSingleLine(name, LIMITS.categoryName);
    if (!cleanName) return { ok: false, message: "Give the category a name." };
    if (server.categories.some((category) => category.name.toLowerCase() === cleanName.toLowerCase())) {
      return { ok: false, message: "A category with that name already exists." };
    }
    const category = { id: createId("cat"), name: cleanName, collapsed: false };
    server.categories.push(category);
    this.notify(["sidebar"]);
    this.addToast({
      title: "Category created",
      message: `${cleanName} is ready for channels.`,
      type: "success",
      icon: "bi-folder2-open",
    });
    return { ok: true, category };
  }

  updateServer(serverId, patch = {}) {
    const server = this.getServer(serverId);
    if (!server) return false;
    const permission = this.requireServerPermission(server.id, PERMISSIONS.manageServer);
    if (!permission.ok) return false;
    const allowed = ["name", "description", "color", "accentAlt", "icon"];
    for (const key of allowed) {
      if (patch[key] === undefined) continue;
      if (key === "icon") {
        server.icon = sanitizeMediaUrl(patch.icon, { allowDataImage: true });
        continue;
      }
      if (key === "color" || key === "accentAlt") {
        server[key] = normalizeHexColor(patch[key], server[key] ?? "#7c6cff");
        continue;
      }
      server[key] = cleanText(patch[key], key === "name" ? LIMITS.serverName : 240);
    }
    if (!server.name) server.name = "Untitled server";
    if (patch.name) {
      server.shortName = server.name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join("");
    }
    this.notify(["rail", "sidebar", "header"]);
    return true;
  }

  createInvite(serverId, expiresInDays = 7) {
    const server = this.getServer(serverId);
    if (!server) return null;
    const permission = this.requireServerPermission(server.id, PERMISSIONS.manageServer);
    if (!permission.ok) return null;
    const invite = {
      code: `${server.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 18)}-${Math.random()
        .toString(36)
        .slice(2, 7)}`,
      createdBy: this.state.data.currentUserId,
      uses: 0,
      expiresAt: expiresInDays ? Date.now() + expiresInDays * 86_400_000 : null,
    };
    server.invites.push(invite);
    this.notify(["main"]);
    return invite;
  }

  revokeInvite(serverId, code) {
    const server = this.getServer(serverId);
    if (!server) return false;
    const permission = this.requireServerPermission(server.id, PERMISSIONS.manageServer);
    if (!permission.ok) return false;
    server.invites = server.invites.filter((invite) => invite.code !== code);
    this.notify(["main"]);
    return true;
  }

  leaveServer(serverId) {
    const server = this.getServer(serverId);
    if (!server) return { ok: false, message: "Server not found." };
    const currentUserId = this.state.data.currentUserId;
    const member = server.members.find((entry) => entry.userId === currentUserId);
    if (!member) return { ok: false, message: "You are not a member of this server." };

    if (server.ownerId === currentUserId) {
      const successor = server.members.find(
        (entry) => entry.userId !== currentUserId && entry.roleIds.includes("role-admin"),
      );
      if (successor) {
        server.ownerId = successor.userId;
      } else {
        return {
          ok: false,
          message: "Transfer ownership or promote an admin before leaving your own server.",
        };
      }
    }

    server.members = server.members.filter((entry) => entry.userId !== currentUserId);
    this.state.data.servers = this.state.data.servers.filter((candidate) => candidate.id !== serverId);
    if (this.state.ui.activeServerId === serverId) {
      this.selectHome("friends");
    } else {
      this.notify(["rail", "sidebar", "header", "main"]);
    }
    this.addToast({
      title: "Left server",
      message: `You are no longer a member of ${server.name}.`,
      type: "info",
      icon: "bi-box-arrow-right",
    });
    return { ok: true };
  }

  kickMember(serverId, userId) {
    const server = this.getServer(serverId);
    const member = server?.members.find((entry) => entry.userId === userId);
    if (!server || !member || userId === server.ownerId) return false;
    const permission = this.requireServerPermission(server.id, PERMISSIONS.kickMembers);
    if (!permission.ok) return false;
    const hierarchy = requireMemberManagement(server, this.state.data.currentUserId, userId);
    if (!hierarchy.ok) {
      this.deny(PERMISSIONS.kickMembers, hierarchy.message);
      return false;
    }
    server.members = server.members.filter((entry) => entry.userId !== userId);
    this.notify(["members", "sidebar"]);
    this.addToast({
      title: "Member removed",
      message: `${this.getUser(userId)?.displayName ?? "The member"} was removed from ${server.name}.`,
      type: "info",
      icon: "bi-person-dash",
    });
    return true;
  }

  timeoutMember(serverId, userId, minutes = 10) {
    const server = this.getServer(serverId);
    const member = this.getMember(serverId, userId);
    if (!server || !member) return false;
    const permission = this.requireServerPermission(server.id, PERMISSIONS.timeoutMembers);
    if (!permission.ok) return false;
    const hierarchy = requireMemberManagement(server, this.state.data.currentUserId, userId);
    if (!hierarchy.ok) {
      this.deny(PERMISSIONS.timeoutMembers, hierarchy.message);
      return false;
    }
    member.timeoutUntil = minutes > 0 ? Date.now() + minutes * 60_000 : null;
    this.notify(["members"]);
    this.addToast({
      title: minutes > 0 ? "Member timed out" : "Timeout cleared",
      message: minutes > 0 ? `${this.getUser(userId)?.displayName} is muted for ${minutes} minutes.` : "The member can speak again.",
      type: "warning",
      icon: "bi-hourglass-split",
    });
    return true;
  }

  assignRole(serverId, userId, roleId) {
    const server = this.getServer(serverId);
    const member = this.getMember(serverId, userId);
    const role = this.getRole(serverId, roleId);
    if (!server || !member || !role) return false;
    const permission = this.requireServerPermission(server.id, PERMISSIONS.manageRoles);
    if (!permission.ok) return false;
    if (!canManageMember(server, this.state.data.currentUserId, userId)) {
      this.deny(PERMISSIONS.manageRoles, "You cannot change the role of a member at or above your level.");
      return false;
    }
    if (!canManageRole(server, this.state.data.currentUserId, role)) {
      this.deny(PERMISSIONS.manageRoles, "You cannot assign a role at or above your own level.");
      return false;
    }
    member.roleIds = [role.id];
    this.notify(["members", "messages"]);
    return true;
  }

  createRole(serverId, { name, color = "#8b7cff", permissions = null }) {
    const server = this.getServer(serverId);
    if (!server) return { ok: false, message: "Server not found." };
    const permission = this.requireServerPermission(server.id, PERMISSIONS.manageRoles);
    if (!permission.ok) return permission;
    const cleanRoleName = cleanSingleLine(name, LIMITS.roleName);
    if (!cleanRoleName) return { ok: false, message: "Give the role a name." };
    const requested = Array.isArray(permissions)
      ? permissions.filter((entry) => Object.values(PERMISSIONS).includes(entry))
      : [];
    const safePermissions = requested.length
      ? requested
      : [PERMISSIONS.sendMessages, PERMISSIONS.addReactions];
    const role = {
      id: createId("role"),
      name: cleanRoleName,
      color: normalizeHexColor(color, "#8b7cff"),
      position: Math.max(15, ...server.roles.map((entry) => entry.position)) - 1,
      hoist: true,
      mentionable: false,
      permissions: safePermissions,
    };
    server.roles.push(role);
    this.notify(["members"]);
    return { ok: true, role };
  }

  deleteRole(serverId, roleId) {
    const server = this.getServer(serverId);
    if (!server) return false;
    const permission = this.requireServerPermission(server.id, PERMISSIONS.manageRoles);
    if (!permission.ok) return false;
    const role = this.getRole(serverId, roleId);
    if (!role || !canManageRole(server, this.state.data.currentUserId, role)) {
      this.deny(PERMISSIONS.manageRoles, "This role is protected or above your highest role.");
      return false;
    }
    server.roles = server.roles.filter((candidate) => candidate.id !== roleId);
    for (const member of server.members) {
      member.roleIds = member.roleIds.filter((id) => id !== roleId);
      if (!member.roleIds.length) member.roleIds = ["role-member"];
    }
    this.notify(["members", "messages"]);
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* User settings and presence                                         */
  /* ------------------------------------------------------------------ */

  updateCurrentUser(patch) {
    const user = this.getCurrentUser();
    if (!user) return false;
    const clean = {};
    if (patch.displayName !== undefined) {
      clean.displayName = cleanSingleLine(patch.displayName, LIMITS.displayName);
    }
    if (patch.username !== undefined) {
      clean.username = normalizeUsername(patch.username);
    }
    const textFields = {
      bio: LIMITS.bio,
      pronouns: LIMITS.pronouns,
      customStatus: LIMITS.customStatus,
    };
    for (const [key, maxLength] of Object.entries(textFields)) {
      if (patch[key] !== undefined) clean[key] = cleanText(patch[key], maxLength);
    }
    for (const key of ["accent", "accentAlt", "bannerColor"]) {
      if (patch[key] !== undefined) {
        clean[key] = normalizeHexColor(patch[key], user[key] ?? "#8b7cff");
      }
    }

    if (this.account && !this.account.demo) {
      const result = updateAccount(user.id, clean);
      if (!result.ok) {
        this.addToast({
          title: "Account not updated",
          message: result.error,
          type: "warning",
          icon: "bi-exclamation-circle",
        });
        return false;
      }
      this.account = { ...this.account, ...result.account };
    }

    for (const [key, value] of Object.entries(clean)) {
      user[key] = value;
    }
    this.notify(["rail", "sidebar", "header", "main", "members"]);
    return true;
  }

  setPresence(status) {
    if (!["online", "idle", "dnd", "invisible", "offline"].includes(status)) return;
    const user = this.getCurrentUser();
    if (!user) return;
    user.status = status;
    if (this.account && !this.account.demo) {
      const result = updateAccount(user.id, { status });
      if (result.ok) this.account = { ...this.account, ...result.account };
    }
    this.notify(["rail", "sidebar", "header", "main", "members"]);
    this.addToast({
      title: "Presence updated",
      message: `You are now ${getStatusMeta(status).label.toLowerCase()}.`,
      type: "success",
      icon: "bi-broadcast",
      duration: 2200,
    });
  }

  receivePresence(userId, status, customStatus) {
    const user = this.getUser(userId);
    if (!user) return;
    if (["online", "idle", "dnd", "invisible", "offline"].includes(status)) {
      user.status = status;
    }
    if (customStatus !== undefined) {
      user.customStatus = String(customStatus).slice(0, 80);
    }
    this.notify(["members", "sidebar", "header"], { persist: false });
  }

  setTheme(theme) {
    if (!THEMES.includes(theme)) return;
    this.state.ui.theme = theme;
    this.notify(["all"], { persist: true });
  }

  setAccent(accent) {
    if (!ACCENTS.includes(accent)) return;
    this.state.ui.accent = accent;
    this.notify(["all"], { persist: true });
  }

  setFontScale(scale) {
    const value = Number(scale);
    if (!FONT_SCALES.includes(value)) return;
    this.state.ui.fontScale = value;
    this.notify(["all"], { persist: true });
  }

  setCompact(compact) {
    this.state.ui.compact = Boolean(compact);
    this.notify(["all"], { persist: true });
  }

  setReducedMotion(reduced) {
    this.state.ui.reducedMotion = Boolean(reduced);
    this.notify(["all"], { persist: true });
  }

  setNotifications(patch) {
    this.state.ui.notifications = { ...this.state.ui.notifications, ...patch };
    this.notify(["main"], { persist: true });
  }

  setServerSettingsSection(section) {
    this.state.ui.serverSettingsSection = section;
    this.notify(["modal"], { persist: false });
  }

  setUserSettingsSection(section) {
    this.state.ui.userSettingsSection = section;
    this.notify(["modal"], { persist: false });
  }

  toggleConversationMute(conversationId) {
    const muted = this.state.ui.mutedConversationIds;
    if (muted.includes(conversationId)) {
      this.state.ui.mutedConversationIds = muted.filter((id) => id !== conversationId);
    } else {
      this.state.ui.mutedConversationIds = [...muted, conversationId];
    }
    const nowMuted = this.isConversationMuted(conversationId);
    this.addToast({
      title: nowMuted ? "Notifications muted" : "Notifications restored",
      message: nowMuted ? "You will still see mentions in the sidebar." : "Message notifications are back on.",
      type: "info",
      icon: nowMuted ? "bi-bell-slash" : "bi-bell",
      duration: 2400,
    });
    this.notify(["header", "sidebar"]);
  }

  resetDemo() {
    clearSnapshot(this.storageScope);
    clearPreferences(this.storageScope);
    window.location.reload();
  }

  logout() {
    endAuthSession();
    window.location.reload();
  }

  async changePassword(currentPassword, newPassword) {
    if (!this.account || this.account.demo) {
      return { ok: false, error: "The demo workspace does not have a password." };
    }
    return changeAuthPassword(this.account.id, currentPassword, newPassword);
  }

  async deleteCurrentAccount(password) {
    if (!this.account || this.account.demo) {
      return { ok: false, error: "The demo workspace cannot be deleted." };
    }
    const result = await deleteAuthAccount(this.account.id, password);
    if (result.ok) {
      clearSnapshot(this.storageScope);
      clearPreferences(this.storageScope);
      window.location.reload();
    }
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Voice session                                                      */
  /* ------------------------------------------------------------------ */

  startVoiceSession(serverId, channelId) {
    const server = this.getServer(serverId);
    const channel = server?.channels.find((candidate) => candidate.id === channelId);
    if (!server || !channel) return false;
    if (this.state.voice.connected) this.endVoiceSession({ silent: true });

    const channelUserIds = [...new Set(channel.voiceUserIds ?? [])];
    if (!channelUserIds.includes(this.state.data.currentUserId)) {
      channelUserIds.push(this.state.data.currentUserId);
    }
    channel.voiceUserIds = channelUserIds;

    this.state.voice = {
      ...this.state.voice,
      connected: true,
      connecting: true,
      channelId,
      serverId,
      participants: channelUserIds.map((userId) => ({
        userId,
        muted: userId !== this.state.data.currentUserId,
        speaking: false,
        video: false,
      })),
      roomStartedAt: Date.now(),
      speakingUserId: null,
    };
    this.notify(["voice", "sidebar", "header", "members"]);
    window.setTimeout(() => {
      if (this.state.voice.channelId !== channelId) return;
      this.state.voice.connecting = false;
      this.notify(["voice"], { persist: false });
    }, 780);
    return true;
  }

  endVoiceSession(options = {}) {
    const { channelId, serverId } = this.state.voice;
    if (channelId) {
      const server = this.getServer(serverId);
      const channel = server?.channels.find((candidate) => candidate.id === channelId);
      if (channel) {
        channel.voiceUserIds = (channel.voiceUserIds ?? []).filter(
          (userId) => userId !== this.state.data.currentUserId,
        );
      }
    }
    this.state.voice = {
      ...this.state.voice,
      connected: false,
      connecting: false,
      channelId: null,
      serverId: null,
      camera: false,
      screen: false,
      screenUnavailable: false,
      cameraUnavailable: false,
      participants: [],
      speakingUserId: null,
      roomStartedAt: null,
    };
    this.notify(["voice", "sidebar", "header", "members"], { persist: false });
    if (!options.silent) {
      this.addToast({
        title: "Voice disconnected",
        message: "Your camera and screen share have been stopped.",
        type: "info",
        icon: "bi-telephone-x",
        duration: 2600,
      });
    }
  }

  setVoiceControls(patch) {
    this.state.voice = { ...this.state.voice, ...patch };
    this.notify(["voice", "sidebar"], { persist: false });
  }

  toggleVoiceMute() {
    const next = !this.state.voice.muted;
    this.state.voice.muted = next;
    if (!next) this.state.voice.deafened = false;
    this.notify(["voice", "sidebar"], { persist: false });
    return next;
  }

  toggleVoiceDeafen() {
    const next = !this.state.voice.deafened;
    this.state.voice.deafened = next;
    if (next) this.state.voice.muted = true;
    else this.state.voice.muted = false;
    this.notify(["voice", "sidebar"], { persist: false });
    return next;
  }

  setVoiceParticipants(participants) {
    this.state.voice.participants = participants;
    this.notify(["voice"], { persist: false });
  }

  setVoiceSpeaking(userId) {
    if (this.state.voice.speakingUserId === userId) return;
    this.state.voice.speakingUserId = userId;
    this.state.voice.participants = this.state.voice.participants.map((participant) => ({
      ...participant,
      speaking: participant.userId === userId,
    }));
    this.notify(["voice"], { persist: false });
  }

  toggleVoiceDock() {
    this.state.ui.voiceDockCollapsed = !this.state.ui.voiceDockCollapsed;
    this.notify(["voice"], { persist: false });
  }

  setConnectionMode(mode, connected = false) {
    this.state.runtime.connectionMode = mode;
    this.state.runtime.socketConnected = connected;
    this.notify(["sidebar"], { persist: false });
  }

  /* ------------------------------------------------------------------ */
  /* Notifications                                                      */
  /* ------------------------------------------------------------------ */

  addToast({ title, message, type = "info", icon = "bi-info-circle", duration = 3800 }) {
    const toast = {
      id: createId("toast"),
      title,
      message,
      type,
      icon,
      duration,
      createdAt: Date.now(),
    };
    this.state.runtime.toasts.push(toast);
    this.notify(["toasts"], { persist: false });
    window.setTimeout(() => this.removeToast(toast.id), duration);
    return toast;
  }

  removeToast(toastId) {
    const before = this.state.runtime.toasts.length;
    this.state.runtime.toasts = this.state.runtime.toasts.filter((toast) => toast.id !== toastId);
    if (before !== this.state.runtime.toasts.length) {
      this.notify(["toasts"], { persist: false });
    }
  }

  setJumpingMessage(messageId) {
    this.state.runtime.jumpingMessageId = messageId;
    this.notify(["messages", "drawer"], { persist: false });
    window.setTimeout(() => {
      if (this.state.runtime.jumpingMessageId !== messageId) return;
      this.state.runtime.jumpingMessageId = null;
      this.notify(["messages"], { persist: false });
    }, 2200);
  }
}

export const store = new Store();

/* -------------------------------------------------------------------- */
/* Pure state selectors used by the UI layer                            */
/* -------------------------------------------------------------------- */

export function getDmRecipients(state, dm) {
  if (!dm) return [];
  return dm.userIds
    .filter((userId) => userId !== state.data.currentUserId)
    .map((userId) => state.data.users[userId])
    .filter(Boolean);
}

export function getDmTitle(state, dm) {
  if (!dm) return "Direct message";
  if (dm.name) return dm.name;
  const recipients = getDmRecipients(state, dm);
  if (recipients.length === 1) return recipients[0].displayName;
  return recipients.map((user) => user.displayName).join(", ") || "Direct message";
}

export function resolveConversation(state, conversationId) {
  if (!conversationId) return null;
  for (const server of state.data.servers) {
    const channel = server.channels.find((candidate) => candidate.id === conversationId);
    if (channel) {
      return {
        kind: "channel",
        id: channel.id,
        title: channel.name,
        topic: channel.topic,
        type: channel.type,
        server,
        channel,
        dm: null,
        userIds: [],
      };
    }
  }
  const dm = state.data.dms.find((candidate) => candidate.id === conversationId);
  if (dm) {
    const recipients = getDmRecipients(state, dm);
    return {
      kind: "dm",
      id: dm.id,
      title: getDmTitle(state, dm),
      topic:
        dm.type === "group"
          ? `${dm.userIds.length} members`
          : recipients[0]?.customStatus || `@${recipients[0]?.username ?? "unknown"}`,
      type: dm.type,
      server: null,
      channel: null,
      dm,
      userIds: dm.userIds,
    };
  }
  return null;
}

export function getActiveConversation(state) {
  if (state.ui.view === "server") return resolveConversation(state, state.ui.activeChannelId);
  if (state.ui.view === "dm") return resolveConversation(state, state.ui.activeDmId);
  return null;
}

export function getConversationMessages(state, conversationId) {
  return state.data.messages[conversationId] ?? [];
}

export function getServerUnread(state, serverId) {
  const server = state.data.servers.find((candidate) => candidate.id === serverId);
  if (!server) return { unread: 0, mentions: 0 };
  return server.channels.reduce(
    (total, channel) => ({
      unread: total.unread + (channel.unread ?? 0),
      mentions: total.mentions + (channel.mentions ?? 0),
    }),
    { unread: 0, mentions: 0 },
  );
}

export function getDmUnread(state) {
  return state.data.dms.reduce(
    (total, dm) => ({
      unread: total.unread + (dm.unread ?? 0),
      mentions: total.mentions + (dm.mentions ?? 0),
    }),
    { unread: 0, mentions: 0 },
  );
}

export function getTopRoleForUser(state, serverId, userId) {
  const server = state.data.servers.find((candidate) => candidate.id === serverId);
  const member = server?.members.find((entry) => entry.userId === userId);
  if (!server || !member) return null;
  return (
    [...server.roles]
      .filter((role) => member.roleIds.includes(role.id))
      .sort((first, second) => second.position - first.position)[0] ?? null
  );
}

export function getMemberRoleNames(state, serverId, userId) {
  const server = state.data.servers.find((candidate) => candidate.id === serverId);
  const member = server?.members.find((entry) => entry.userId === userId);
  if (!server || !member) return [];
  return server.roles
    .filter((role) => member.roleIds.includes(role.id))
    .sort((first, second) => second.position - first.position)
    .map((role) => role.name);
}

export function getVisibleStatus(user) {
  if (!user || user.status === "invisible" || user.status === "offline") return "offline";
  return user.status;
}

export function getSearchMatches(messages, searchQuery, users) {
  const list = Array.isArray(messages) ? messages : [];
  const result = searchMessages(list, searchQuery, {
    users: users ?? {},
    currentUser: users?.[store.state.data.currentUserId] ?? null,
  });
  return result.matches;
}

export function getServerMemberCount(server) {
  return server?.members.length ?? 0;
}

export function getOnlineMembers(state, serverId) {
  const server = state.data.servers.find((candidate) => candidate.id === serverId);
  if (!server) return [];
  return server.members
    .map((member) => state.data.users[member.userId])
    .filter((user) => user && getVisibleStatus(user) !== "offline");
}

export function getUnreadMentionTotal(state) {
  const servers = state.data.servers.reduce(
    (count, server) => count + getServerUnread(state, server.id).mentions,
    0,
  );
  return servers + getDmUnread(state).mentions;
}

export function clampMessageLength(value) {
  return clamp(value.length, 0, MAX_MESSAGE_LENGTH);
}

export function getThemeList() {
  return [
    {
      id: "midnight",
      name: "Midnight",
      description: "Deep slate with violet light.",
      swatches: ["#0b0e16", "#151a27", "#8b7cff"],
    },
    {
      id: "obsidian",
      name: "Obsidian",
      description: "True black, maximum contrast.",
      swatches: ["#000000", "#0a0a0c", "#b5aaff"],
    },
    {
      id: "nebula",
      name: "Nebula",
      description: "Plum-tinted surfaces and cool teal.",
      swatches: ["#0d0b16", "#181329", "#a68cff"],
    },
  ];
}
