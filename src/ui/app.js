import { realtime } from "../core/realtime.js";
import {
  getActiveConversation,
  getDmTitle,
  resolveConversation,
  store,
} from "../core/store.js";
import { PERMISSIONS } from "../core/permissions.js";
import { sanitizeMediaUrl } from "../core/validation.js";
import { copyText, truncate } from "../core/utils.js";
import { voiceClient } from "../core/webrtc.js";
import { FloatingManager } from "./Overlays.js";
import { ServerRail } from "./components/ServerRail.js";
import { Sidebar } from "./components/Sidebar.js";
import { ChatHeader } from "./components/ChatHeader.js";
import { ChatStage } from "./components/ChatStage.js";
import { FriendsHub } from "./components/FriendsHub.js";
import { MemberList } from "./components/MemberList.js";
import { DetailDrawer } from "./components/DetailDrawer.js";
import { VoiceDock } from "./components/VoiceDock.js";
import { Toasts } from "./components/Toasts.js";
import { modalManager } from "./modals/ModalManager.js";
import { openConfirmModal } from "./modals/ConfirmModal.js";
import {
  openCreateCategoryModal,
  openCreateChannelModal,
  openCreateServerModal,
  openExploreModal,
  openInstallInfoModal,
  openInviteModal,
} from "./modals/ServerModals.js";
import { openServerSettingsModal } from "./modals/ServerSettingsModal.js";
import { openUserSettingsModal } from "./modals/UserSettingsModal.js";
import {
  openGroupDmModal,
  openImageViewer,
  openMarkdownHelpModal,
  openQuickSwitcherModal,
  openShortcutsModal,
} from "./modals/UtilityModals.js";

const TYPING_PRUNE_INTERVAL = 4_000;
const VOICE_CLOCK_INTERVAL = 1_000;
const RENDER_DOMAINS = [
  "rail",
  "sidebar",
  "header",
  "main",
  "messages",
  "composer",
  "typing",
  "members",
  "drawer",
  "voice",
  "toasts",
];

export class NexCordApp {
  constructor() {
    this.frame = 0;
    this.frameTimer = 0;
    this.pendingDomains = new Set();
    this.lastMeta = {};
    this.lastConversationId = null;
    this.lastSidebarDrawerOpen = false;
    this.lastMemberDrawerOpen = false;
    this.lastDetailPanel = null;
    this.startedAt = Date.now();
    this.overlays = null;
    this.rail = null;
    this.sidebar = null;
    this.header = null;
    this.chatStage = null;
    this.friendsHub = null;
    this.memberList = null;
    this.detailDrawer = null;
    this.voiceDock = null;
    this.toasts = null;
    this.unsubscribe = null;
    this.intervals = [];
    this.handleDocumentClick = this.handleDocumentClick.bind(this);
    this.handleDocumentKeydown = this.handleDocumentKeydown.bind(this);
    this.handleDocumentKeyup = this.handleDocumentKeyup.bind(this);
  }

  init() {
    this.overlays = new FloatingManager(store);
    this.rail = new ServerRail(store);
    this.sidebar = new Sidebar(store);
    this.header = new ChatHeader(store);
    this.chatStage = new ChatStage(store, realtime, voiceClient);
    this.friendsHub = new FriendsHub(store);
    this.memberList = new MemberList(store);
    this.detailDrawer = new DetailDrawer(store);
    this.voiceDock = new VoiceDock(store, voiceClient);
    this.toasts = new Toasts(store);

    this.unsubscribe = store.subscribe((_state, meta) => this.scheduleRender(meta));
    this.bindGlobalEvents();
    this.bindRealtime();
    this.startLoops();

    this.applyAppearance();
    this.renderAll();

    realtime.connect();

    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      const boot = document.getElementById("boot-screen");
      const app = document.getElementById("app");
      if (app) app.hidden = false;
      document.body.classList.add("app-ready");
      if (boot) {
        boot.classList.add("is-dismissed");
        window.setTimeout(() => boot.remove(), 520);
      }
      this.chatStage.focusComposer();
    };

    requestAnimationFrame(reveal);
    // Background tabs and some embedded webviews throttle animation frames.
    // Reveal the shell on a timer as well so the app never stays on the loader.
    window.setTimeout(reveal, 400);
  }

  bindGlobalEvents() {
    document.addEventListener("click", this.handleDocumentClick);
    document.addEventListener("keydown", this.handleDocumentKeydown);
    document.addEventListener("keyup", this.handleDocumentKeyup);
    document.addEventListener("keydown", this.handleActionKeydown);
    this.handleUnhandledError = (event) => {
      const error = event.reason ?? event.error ?? event.message;
      console.error("Unhandled NexCord error", error);
      if (this.lastRuntimeErrorAt && Date.now() - this.lastRuntimeErrorAt < 4_000) return;
      this.lastRuntimeErrorAt = Date.now();
      store.addToast({
        title: "Something went wrong",
        message: "NexCord recovered from an unexpected error. Your local data is still available.",
        type: "error",
        icon: "bi-exclamation-triangle",
        duration: 4_600,
      });
    };
    window.addEventListener("unhandledrejection", this.handleUnhandledError);
    window.addEventListener("error", this.handleUnhandledError);
    window.addEventListener("pagehide", () => {
      this.unsubscribe?.();
      realtime.disconnect();
      voiceClient.destroy();
    });
  }

  bindRealtime() {
    realtime.on("message:new", (payload) => {
      const result = store.receiveMessage(payload);
      if (result?.active) {
        this.playNotificationCue("message");
      }
      this.subscribeToConversation(result?.conversationId ?? payload.channelId ?? payload.dmId);
    });

    realtime.on("message:ack", (payload) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      if (conversationId && payload.messageId) {
        store.markMessageSettled(conversationId, payload.messageId);
      }
    });

    realtime.on("message:edit", (payload) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      if (conversationId && payload.messageId) {
        store.receiveEdit(conversationId, payload.messageId, payload.content);
      }
    });

    realtime.on("message:delete", (payload) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      if (conversationId && payload.messageId) {
        store.receiveDelete(conversationId, payload.messageId);
      }
    });

    realtime.on("typing:start", (payload) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      if (conversationId && payload.userId) {
        store.setTypingUser(conversationId, payload.userId, true);
      }
    });

    realtime.on("typing:stop", (payload) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      if (conversationId && payload.userId) {
        store.setTypingUser(conversationId, payload.userId, false);
      }
    });

    realtime.on("reaction:toggle", (payload) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      if (conversationId && payload.messageId && payload.emoji && payload.userId) {
        store.receiveReaction(
          conversationId,
          payload.messageId,
          payload.emoji,
          payload.userId,
        );
      }
    });

    realtime.on("reaction:update", (payload) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      if (conversationId && payload.messageId && Array.isArray(payload.reactions)) {
        store.receiveReactions(conversationId, payload.messageId, payload.reactions);
      }
    });

    realtime.on("message:pin", (payload) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      if (conversationId && payload.messageId) {
        store.receivePin(conversationId, payload.messageId, payload.pinned);
      }
    });

    realtime.on("presence:update", (payload) => {
      if (payload?.userId) {
        store.receivePresence(payload.userId, payload.status, payload.customStatus);
      }
    });

    realtime.on("system:notice", (payload = {}) => {
      if (!payload.message) return;
      store.addToast({
        title: payload.tone === "error" ? "Gateway notice" : "Connection notice",
        message: String(payload.message).slice(0, 220),
        type: payload.tone === "error" ? "error" : "warning",
        icon: payload.tone === "error" ? "bi-exclamation-octagon" : "bi-broadcast",
        duration: 4_600,
      });
    });

    realtime.on("connection:error", (payload = {}) => {
      store.addToast({
        title: "Realtime connection issue",
        message: String(payload.error ?? "The gateway is unavailable. Retrying automatically.").slice(0, 220),
        type: "warning",
        icon: "bi-wifi-off",
        duration: 4_200,
      });
    });
  }

  subscribeToConversation(conversationId) {
    if (conversationId) realtime.subscribeConversation(conversationId);
  }

  startLoops() {
    const typingTimer = window.setInterval(() => store.pruneTyping(), TYPING_PRUNE_INTERVAL);
    const voiceTimer = window.setInterval(() => {
      if (store.state.voice.connected) this.voiceDock.tick();
    }, VOICE_CLOCK_INTERVAL);
    this.intervals.push(typingTimer, voiceTimer);
  }

  playNotificationCue(kind) {
    if (!store.state.ui.notifications.sounds) return;
    if (!(window.AudioContext || window.webkitAudioContext)) return;
    try {
      const context = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      const base = kind === "message" ? 640 : 520;
      oscillator.frequency.setValueAtTime(base, context.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(base * 1.32, context.currentTime + 0.09);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.04, context.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.18);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.2);
      oscillator.addEventListener("ended", () => context.close().catch(() => {}));
    } catch {
      // Audio hints are optional and never block interaction.
    }
  }

  scheduleRender(meta = {}) {
    const domains = meta.domains ?? new Set(["all"]);
    for (const domain of domains) this.pendingDomains.add(domain);
    this.lastMeta = { ...this.lastMeta, ...meta, domains: new Set(this.pendingDomains) };
    if (this.frame || this.frameTimer) return;

    const flush = () => {
      if (this.frame) {
        cancelAnimationFrame(this.frame);
        this.frame = 0;
      }
      if (this.frameTimer) {
        window.clearTimeout(this.frameTimer);
        this.frameTimer = 0;
      }
      const pending = this.pendingDomains;
      const mergedMeta = this.lastMeta;
      this.pendingDomains = new Set();
      this.lastMeta = {};
      if (!pending.size) return;
      this.renderDomains(pending, mergedMeta);
    };

    this.frame = requestAnimationFrame(flush);
    // Some embedded browsers and background tabs pause animation frames.
    // A short timer keeps state changes responsive in those environments.
    this.frameTimer = window.setTimeout(flush, 90);
  }

  renderAll() {
    this.renderDomains(new Set(["all"]), { domains: new Set(["all"]) });
  }

  renderDomains(domains, meta = {}) {
    const state = store.state;
    const hasAll = domains.has("all");
    const should = (domain) => hasAll || domains.has(domain);

    if (hasAll) {
      for (const domain of RENDER_DOMAINS) domains.add(domain);
    }

    this.applyAppearance();

    if (should("rail")) this.rail.render();
    if (should("sidebar")) this.sidebar.render();

    const isChatView = state.ui.view === "server" || state.ui.view === "dm";
    const mainRendered = should("main");

    if (mainRendered) {
      if (isChatView) this.chatStage.render();
      else this.friendsHub.render();
    } else if (should("messages") && isChatView) {
      this.chatStage.renderMessages({
        source: meta.source,
        forceBottom: Boolean(meta.forceBottom),
      });
    } else if (should("composer") && isChatView) {
      this.chatStage.updateComposerContext();
      this.chatStage.updateSendButton();
    } else if (should("typing") && isChatView) {
      this.chatStage.renderTyping();
    }

    if (should("members")) this.memberList.render();
    if (should("drawer")) this.detailDrawer.render();
    if (should("voice")) this.voiceDock.render();
    if (should("toasts")) this.toasts.render();

    if (should("header")) {
      this.header.render();
      this.updateDocumentTitle();
    }

    this.updateChrome();
  }

  applyAppearance() {
    const state = store.state;
    const root = document.documentElement;
    root.dataset.theme = state.ui.theme;
    root.dataset.accent = state.ui.accent;
    root.dataset.compact = String(Boolean(state.ui.compact));
    root.dataset.reducedMotion = String(Boolean(state.ui.reducedMotion));
    root.style.fontSize = `${state.ui.fontScale}%`;
    const themeColor = getComputedStyle(root).getPropertyValue("--bg-app").trim();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && themeColor) meta.setAttribute("content", themeColor);
  }

  updateChrome() {
    const state = store.state;
    const isChatView = state.ui.view === "server" || state.ui.view === "dm";
    document.body.classList.toggle("is-home-view", !isChatView);
    document.body.classList.toggle("has-sidebar-drawer", state.ui.sidebarOpen);
    document.body.classList.toggle("has-member-drawer", state.ui.mobileMembersOpen);
    document.body.classList.toggle("has-detail-drawer", Boolean(state.ui.detailPanel));

    const sidebarBackdrop = document.getElementById("sidebar-backdrop");
    sidebarBackdrop?.classList.toggle("is-visible", state.ui.sidebarOpen);

    const navToggle = document.querySelector('[data-action="open-sidebar"]');
    navToggle?.setAttribute("aria-expanded", String(Boolean(state.ui.sidebarOpen)));
    const compactMembers = window.matchMedia("(max-width: 1180px)").matches;
    const memberToggle = document.querySelector('[data-action="toggle-members"]');
    memberToggle?.setAttribute(
      "aria-expanded",
      String(
        compactMembers
          ? Boolean(state.ui.mobileMembersOpen)
          : Boolean(state.ui.memberListOpen),
      ),
    );
    for (const button of document.querySelectorAll(
      '[data-action="toggle-detail"][data-panel]',
    )) {
      button.setAttribute(
        "aria-expanded",
        String(state.ui.detailPanel === button.dataset.panel),
      );
    }

    const app = document.getElementById("app");
    if (app) app.dataset.view = state.ui.view;

    const conversation = getActiveConversation(state);
    if (conversation && this.lastConversationId !== conversation.id) {
      this.lastConversationId = conversation.id;
      this.subscribeToConversation(conversation.id);
    }

    this.syncDrawerFocus(state);
  }

  focusVisible(selector) {
    const node = document.querySelector(selector);
    if (!node) return;
    const style = window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return;
    node.focus({ preventScroll: true });
  }

  syncDrawerFocus(state) {
    const sidebarChanged = state.ui.sidebarOpen !== this.lastSidebarDrawerOpen;
    if (sidebarChanged) {
      if (window.matchMedia("(max-width: 1040px)").matches) {
        this.focusVisible(
          state.ui.sidebarOpen ? "#sidebar .sidebar-close" : '[data-action="open-sidebar"]',
        );
      }
      this.lastSidebarDrawerOpen = state.ui.sidebarOpen;
    }

    const membersChanged = state.ui.mobileMembersOpen !== this.lastMemberDrawerOpen;
    if (membersChanged) {
      if (window.matchMedia("(max-width: 1180px)").matches) {
        this.focusVisible(
          state.ui.mobileMembersOpen
            ? "#member-panel .mobile-member-close"
            : '[data-action="toggle-members"]',
        );
      }
      this.lastMemberDrawerOpen = state.ui.mobileMembersOpen;
    }

    const detailChanged = state.ui.detailPanel !== this.lastDetailPanel;
    if (detailChanged) {
      if (window.matchMedia("(max-width: 1360px)").matches) {
        const previous = this.lastDetailPanel;
        this.focusVisible(
          state.ui.detailPanel
            ? "#detail-panel button"
            : `[data-action="toggle-detail"][data-panel="${previous ?? "details"}"]`,
        );
      }
      this.lastDetailPanel = state.ui.detailPanel;
    }
  }

  updateDocumentTitle() {
    const state = store.state;
    if (state.ui.view === "server") {
      const conversation = resolveConversation(state, state.ui.activeChannelId);
      const serverName = conversation?.server?.name;
      document.title = conversation
        ? `${conversation.channel.type === "announcement" ? "" : "#"}${conversation.channel.name} · ${serverName} — NexCord`
        : "NexCord — Your people, in sync.";
      return;
    }
    if (state.ui.view === "dm") {
      const dm = store.getDm();
      document.title = dm ? `${getDmTitle(state, dm)} — NexCord` : "NexCord — Your people, in sync.";
      return;
    }
    const labels = { friends: "Friends", activity: "Activity", requests: "Message Requests" };
    document.title = `${labels[state.ui.view] ?? "Home"} — NexCord`;
  }

  handleActionKeydown = (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const actionable = event.target.closest(
      '[data-action][role="button"], [data-action][role="menuitem"]',
    );
    if (!actionable || event.target.closest("button, a, input, textarea, select")) return;
    event.preventDefault();
    actionable.click();
  };

  async handleDocumentClick(event) {
    const trigger = event.target.closest("[data-action]");
    if (!trigger) return;
    const action = trigger.dataset.action;
    if (!action) return;

    if (trigger.tagName === "A" && trigger.getAttribute("href") !== "#") return;
    if (trigger.tagName === "BUTTON" || trigger.tagName === "A" || trigger.getAttribute("role") === "button") {
      event.preventDefault();
    }

    const floatingContext = this.overlays.getContext();
    if (action !== "close-floating") this.overlays.close();

    const state = store.state;
    const activeConversationId = store.getActiveConversationId();
    const dataset = trigger.dataset;

    try {
      switch (action) {
        case "select-server":
          store.selectServer(dataset.serverId);
          break;
        case "select-channel":
          store.selectChannel(dataset.channelId);
          break;
        case "select-home":
          store.selectHome(dataset.view ?? "friends");
          break;
        case "set-friends-tab":
          store.setFriendsTab(dataset.tab);
          break;
        case "open-dm":
          store.selectDm(dataset.dmId);
          break;
        case "message-user":
          store.createDmWithUser(dataset.userId);
          break;
        case "open-create-server":
          openCreateServerModal();
          break;
        case "open-explore":
          openExploreModal();
          break;
        case "show-download-info":
          openInstallInfoModal();
          break;
        case "open-create-channel": {
          const serverId = dataset.serverId || state.ui.activeServerId;
          if (!store.requireServerPermission(serverId, PERMISSIONS.manageChannels).ok) break;
          openCreateChannelModal(serverId, dataset.categoryId || null);
          break;
        }
        case "open-create-category": {
          const serverId = dataset.serverId || state.ui.activeServerId;
          if (!store.requireServerPermission(serverId, PERMISSIONS.manageChannels).ok) break;
          openCreateCategoryModal(serverId);
          break;
        }
        case "open-invite": {
          const serverId = dataset.serverId || state.ui.activeServerId;
          if (!store.requireServerPermission(serverId, PERMISSIONS.manageServer).ok) break;
          openInviteModal(serverId);
          break;
        }
        case "open-server-settings": {
          const serverId = dataset.serverId || state.ui.activeServerId;
          if (!store.canOpenServerSettings(serverId)) {
            store.deny(PERMISSIONS.manageServer);
            break;
          }
          openServerSettingsModal(serverId, state.ui.serverSettingsSection);
          break;
        }
        case "open-user-settings":
          openUserSettingsModal(dataset.section ?? state.ui.userSettingsSection);
          break;
        case "open-shortcuts":
          openShortcutsModal();
          break;
        case "open-group-dm":
          openGroupDmModal();
          break;
        case "create-group-with":
          openGroupDmModal(dataset.userId);
          break;
        case "open-quick-switcher":
          openQuickSwitcherModal();
          break;
        case "profile-add-friend": {
          const user = store.getUser(dataset.userId);
          if (user) {
            const result = store.sendFriendRequest(user.username);
            store.addToast({
              title: result.ok ? "Friend request sent" : "Could not send request",
              message: result.message,
              type: result.ok ? "success" : "warning",
              icon: result.ok ? "bi-person-check" : "bi-person-exclamation",
              duration: 3_200,
            });
          }
          break;
        }
        case "accept-friend":
          store.acceptFriendRequest(dataset.requestId);
          break;
        case "ignore-friend":
          store.ignoreFriendRequest(dataset.requestId);
          break;
        case "cancel-friend":
          store.cancelFriendRequest(dataset.requestId);
          break;
        case "remove-friend": {
          const user = store.getUser(dataset.userId);
          openConfirmModal({
            eyebrow: "Friends list",
            title: `Remove ${user?.displayName ?? "this friend"}?`,
            message:
              "You will need to send a new friend request to reconnect. Existing conversations remain available.",
            confirmLabel: "Remove friend",
            danger: true,
            icon: "bi-person-dash",
            onConfirm: () => store.removeFriend(dataset.userId),
          });
          break;
        }
        case "accept-message-request":
          store.respondToMessageRequest(dataset.requestId, true);
          break;
        case "ignore-message-request":
          store.respondToMessageRequest(dataset.requestId, false);
          break;
        case "open-profile":
          if (dataset.userId) this.overlays.openProfile(dataset.userId, trigger);
          break;
        case "open-emoji-picker":
          if (dataset.target === "composer") {
            this.overlays.openEmojiPicker(trigger, { mode: "composer" });
          } else {
            this.overlays.openEmojiPicker(trigger, {
              mode: "reaction",
              messageId: dataset.messageId,
              conversationId: dataset.conversationId ?? activeConversationId,
            });
          }
          break;
        case "add-reaction":
          this.overlays.openEmojiPicker(trigger, {
            mode: "reaction",
            messageId: dataset.messageId,
            conversationId: dataset.conversationId ?? activeConversationId,
          });
          break;
        case "pick-emoji": {
          const emoji = dataset.emoji;
          if (!emoji) break;
          if (floatingContext?.mode === "composer") {
            this.chatStage.insertEmoji(emoji);
          } else if (floatingContext?.messageId) {
            const reactionConversationId = floatingContext.conversationId ?? activeConversationId;
            const result = store.toggleReaction(
              reactionConversationId,
              floatingContext.messageId,
              emoji,
            );
            if (result) {
              realtime.send("reaction:toggle", {
                conversationId: reactionConversationId,
                messageId: floatingContext.messageId,
                emoji,
                added: result.added,
                userId: state.data.currentUserId,
              });
            }
          }
          break;
        }
        case "open-message-menu":
          this.overlays.openMessageMenu(dataset.messageId, trigger);
          break;
        case "reply-message":
          store.setReplyTo(dataset.messageId);
          this.chatStage.focusComposer();
          break;
        case "edit-message": {
          const message = store.findMessage(activeConversationId, dataset.messageId);
          if (!message || message.authorId !== state.data.currentUserId) {
            store.addToast({
              title: "Cannot edit this message",
              message: "You can only edit your own messages.",
              type: "warning",
              icon: "bi-pencil-square",
            });
            break;
          }
          store.setEditingMessage(dataset.messageId);
          break;
        }
        case "pin-message": {
          if (!store.canPinMessages(activeConversationId)) {
            store.deny(PERMISSIONS.manageMessages, "You need permission to manage messages before pinning.");
            break;
          }
          const pinned = store.togglePin(activeConversationId, dataset.messageId);
          if (typeof pinned === "boolean") {
            realtime.send("message:pin", {
              conversationId: activeConversationId,
              messageId: dataset.messageId,
              pinned,
              userId: state.data.currentUserId,
            });
          }
          break;
        }
        case "toggle-reaction": {
          const reactionConversationId = dataset.conversationId ?? activeConversationId;
          const result = store.toggleReaction(
            reactionConversationId,
            dataset.messageId,
            dataset.emoji,
          );
          if (result) {
            realtime.send("reaction:toggle", {
              conversationId: reactionConversationId,
              messageId: dataset.messageId,
              emoji: dataset.emoji,
              added: result.added,
              userId: state.data.currentUserId,
            });
          }
          break;
        }
        case "delete-message": {
          const message = store.findMessage(activeConversationId, dataset.messageId);
          if (!message) break;
          const canDelete =
            message.authorId === state.data.currentUserId ||
            store.canManageMessages(activeConversationId);
          if (!canDelete) {
            store.deny(PERMISSIONS.manageMessages, "You can only delete your own messages in this channel.");
            break;
          }
          if (
            message.authorId !== state.data.currentUserId &&
            realtime.mode === "socket"
          ) {
            store.addToast({
              title: "Moderation needs a verified session",
              message:
                "This gateway only allows authors to delete messages until account sessions are verified server-side.",
              type: "warning",
              icon: "bi-shield-lock",
              duration: 4_400,
            });
            break;
          }
          openConfirmModal({
            eyebrow: "Delete message",
            title: "Delete this message?",
            message: `“${truncate(message.content || "Attachment", 120)}” will be removed for everyone in this conversation.`,
            confirmLabel: "Delete message",
            danger: true,
            icon: "bi-trash3",
            onConfirm: () => {
              store.deleteMessage(activeConversationId, dataset.messageId);
              realtime.send("message:delete", {
                conversationId: activeConversationId,
                messageId: dataset.messageId,
              });
            },
          });
          break;
        }
        case "copy-message": {
          const message = store.findMessage(activeConversationId, dataset.messageId);
          if (message) {
            await copyText(message.content || "");
            store.addToast({
              title: "Copied to clipboard",
              message: "The message text is ready to paste.",
              type: "success",
              icon: "bi-clipboard-check",
              duration: 2_000,
            });
          }
          break;
        }
        case "copy-message-id":
          await copyText(dataset.messageId ?? "");
          store.addToast({
            title: "Message ID copied",
            message: "Useful for debugging realtime events.",
            type: "info",
            icon: "bi-hash",
            duration: 2_000,
          });
          break;
        case "copy-code": {
          const raw = decodeURIComponent(dataset.code ?? "");
          await copyText(raw);
          break;
        }
        case "jump-to-message": {
          const conversationId = dataset.conversationId ?? activeConversationId;
          if (conversationId && conversationId !== activeConversationId) {
            const channelServer = store.getServerForChannel(conversationId);
            if (channelServer) store.selectChannel(conversationId);
            else store.selectDm(conversationId);
            window.setTimeout(() => store.setJumpingMessage(dataset.messageId), 90);
          } else {
            store.setJumpingMessage(dataset.messageId);
            this.chatStage.scrollToMessage(dataset.messageId);
          }
          break;
        }
        case "toggle-detail":
          store.setDetailPanel(dataset.panel ?? "details");
          break;
        case "toggle-members":
          store.toggleMemberList();
          break;
        case "close-member-panel":
          store.closeMobilePanels();
          break;
        case "open-sidebar":
          store.openSidebar();
          break;
        case "close-sidebar":
          store.closeSidebar();
          break;
        case "toggle-category":
          store.toggleCategory(dataset.categoryId);
          break;
        case "toggle-conversation-mute":
          store.toggleConversationMute(dataset.conversationId ?? activeConversationId);
          break;
        case "toggle-voice-dock":
          store.toggleVoiceDock();
          break;
        case "join-voice": {
          const serverId = dataset.serverId;
          const channelId = dataset.channelId;
          if (!serverId || !channelId) break;
          if (state.voice.connected && state.voice.channelId === channelId) {
            if (state.ui.voiceDockCollapsed) store.toggleVoiceDock();
          } else {
            voiceClient.join(serverId, channelId);
          }
          break;
        }
        case "leave-voice":
          voiceClient.leave();
          break;
        case "toggle-mute":
          if (state.voice.connected) voiceClient.toggleMute();
          else store.toggleVoiceMute();
          break;
        case "toggle-deafen":
          if (state.voice.connected) voiceClient.toggleDeafen();
          else store.toggleVoiceDeafen();
          break;
        case "toggle-camera":
          if (!state.voice.connected) {
            store.addToast({
              title: "Join a voice channel first",
              message: "Camera controls become available inside a voice room.",
              type: "info",
              icon: "bi-camera-video",
              duration: 2_600,
            });
            break;
          }
          voiceClient.toggleCamera();
          break;
        case "toggle-screen":
          if (!state.voice.connected) {
            store.addToast({
              title: "Join a voice channel first",
              message: "Screen sharing is available inside a voice room.",
              type: "info",
              icon: "bi-display",
              duration: 2_600,
            });
            break;
          }
          voiceClient.toggleScreenShare();
          break;
        case "leave-server": {
          const server = store.getServer(dataset.serverId || state.ui.activeServerId);
          if (!server) break;
          openConfirmModal({
            eyebrow: "Leave server",
            title: `Leave ${server.name}?`,
            message:
              server.ownerId === state.data.currentUserId
                ? "Ownership transfers to an admin if one exists. If no admin is available, this action is blocked."
                : "You will need a new invite to return. Your messages will remain.",
            confirmLabel: "Leave server",
            danger: true,
            icon: "bi-box-arrow-right",
            onConfirm: () => {
              const result = store.leaveServer(server.id);
              if (result && !result.ok) {
                store.addToast({
                  title: "Could not leave server",
                  message: result.message,
                  type: "warning",
                  icon: "bi-exclamation-circle",
                });
              }
            },
          });
          break;
        }
        case "mute-server":
          store.addToast({
            title: "Server notification controls",
            message:
              "Mute individual channels from the channel header. Server-level defaults live in Server Settings.",
            type: "info",
            icon: "bi-bell-slash",
            duration: 3_400,
          });
          break;
        case "send-message":
          this.chatStage.handleSend();
          break;
        case "scroll-bottom":
          this.chatStage.scrollToBottom(true);
          break;
        case "attach-file":
          document.getElementById("composer-file-input")?.click();
          break;
        case "remove-attachment":
          this.chatStage.removeAttachment(dataset.attachmentId);
          break;
        case "cancel-edit":
          store.clearEditingMessage();
          break;
        case "cancel-reply":
          store.clearReply();
          this.chatStage.focusComposer();
          break;
        case "clear-search": {
          store.setSearchQuery("");
          const search = document.getElementById("channel-search");
          if (search) {
            search.value = "";
            search.focus();
          }
          break;
        }
        case "show-markdown-help":
          openMarkdownHelpModal((snippet) => this.chatStage.insertSnippet(snippet));
          break;
        case "retry-message":
          this.chatStage.retryMessage(dataset.messageId);
          break;
        case "discard-message": {
          const message = store.findMessage(activeConversationId, dataset.messageId);
          if (message && message.authorId === state.data.currentUserId) {
            store.deleteMessage(activeConversationId, dataset.messageId);
          }
          break;
        }
        case "open-image": {
          const safeUrl = sanitizeMediaUrl(dataset.url, { allowDataImage: true });
          if (!safeUrl) {
            store.addToast({
              title: "Preview unavailable",
              message: "That attachment URL is not allowed to render in this app.",
              type: "warning",
              icon: "bi-shield-exclamation",
            });
            break;
          }
          openImageViewer(safeUrl, dataset.name);
          break;
        }
        case "dismiss-toast":
          store.removeToast(dataset.toastId);
          break;
        case "close-floating":
          this.overlays.close();
          break;
        case "close-floating-modal":
          modalManager.close();
          break;
        default:
          break;
      }
    } catch (error) {
      console.error(`Action "${action}" failed`, error);
      store.addToast({
        title: "Something went wrong",
        message: "The action could not be completed. Check the console for details.",
        type: "error",
        icon: "bi-exclamation-triangle",
        duration: 4_000,
      });
    }
  }

  handleDocumentKeydown = (event) => {
    const target = event.target;
    const isEditable =
      target instanceof HTMLElement &&
      (target.matches("input, textarea, select") || target.isContentEditable);
    const modifier = event.ctrlKey || event.metaKey;

    if (modifier && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openQuickSwitcherModal();
      return;
    }

    if (modifier && event.key === ",") {
      event.preventDefault();
      openUserSettingsModal(store.state.ui.userSettingsSection);
      return;
    }

    if (modifier && event.shiftKey && event.key.toLowerCase() === "m") {
      event.preventDefault();
      if (store.state.voice.connected) voiceClient.toggleMute();
      else store.toggleVoiceMute();
      return;
    }

    if (modifier && event.shiftKey && event.key.toLowerCase() === "d") {
      event.preventDefault();
      if (store.state.voice.connected) voiceClient.toggleDeafen();
      else store.toggleVoiceDeafen();
      return;
    }

    if (modifier && event.shiftKey && event.key.toLowerCase() === "q") {
      if (!store.state.voice.connected) return;
      event.preventDefault();
      voiceClient.leave();
      return;
    }

    if (modifier && event.shiftKey && event.key.toLowerCase() === "c") {
      event.preventDefault();
      this.chatStage.focusComposer();
      return;
    }

    if (event.shiftKey && event.key === "PageDown" && !isEditable) {
      event.preventDefault();
      this.chatStage.scrollToBottom(true);
      return;
    }

    if (event.key === "Escape") {
      if (this.overlays.getContext()) {
        this.overlays.close();
        return;
      }
      if (modalManager.isOpen) {
        event.preventDefault();
        modalManager.close();
        return;
      }
      if (store.state.ui.sidebarOpen || store.state.ui.mobileMembersOpen) {
        event.preventDefault();
        store.closeMobilePanels();
      }
      return;
    }

    if (!isEditable && event.key === "?") {
      event.preventDefault();
      openShortcutsModal();
    }
  };

  handleDocumentKeyup = () => {};

  destroy() {
    document.removeEventListener("click", this.handleDocumentClick);
    document.removeEventListener("keydown", this.handleDocumentKeydown);
    document.removeEventListener("keyup", this.handleDocumentKeyup);
    document.removeEventListener("keydown", this.handleActionKeydown);
    if (this.frame) cancelAnimationFrame(this.frame);
    if (this.frameTimer) window.clearTimeout(this.frameTimer);
    for (const timer of this.intervals) window.clearInterval(timer);
    this.unsubscribe?.();
    realtime.disconnect();
    voiceClient.destroy();
  }
}

export function bootstrapApp() {
  const app = new NexCordApp();
  app.init();
  window.__nexcord = { app, store };
  return app;
}
