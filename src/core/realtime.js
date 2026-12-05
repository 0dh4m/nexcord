import { io } from "socket.io-client";
import { store } from "./store.js";
import { chooseRandom, createId, stripMarkdown, truncate } from "./utils.js";

const FORWARDED_SOCKET_EVENTS = [
  "connection:ready",
  "presence:update",
  "message:new",
  "message:ack",
  "message:edit",
  "message:delete",
  "typing:start",
  "typing:stop",
  "reaction:toggle",
  "reaction:update",
  "message:pin",
  "voice:peers",
  "voice:peer-joined",
  "voice:peer-left",
  "webrtc:offer",
  "webrtc:answer",
  "webrtc:ice-candidate",
  "system:notice",
];

function resolveMode() {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("realtime") || import.meta.env.VITE_REALTIME || "mock";
  return requested === "socket" ? "socket" : "mock";
}

function resolveSocketUrl() {
  const explicit = import.meta.env.VITE_SOCKET_URL;
  return explicit && explicit.trim() ? explicit.trim() : undefined;
}

function conversationDescriptor(payload) {
  return payload?.conversationId || payload?.channelId || payload?.dmId;
}

class MockAdapter {
  constructor(service) {
    this.service = service;
    this.mode = "mock";
    this.connected = false;
    this.timers = new Set();
    this.lastReplyAt = new Map();
  }

  connect() {
    this.connected = true;
    this.service.dispatch("connection:state", { connected: true, mode: "mock" });
    window.setTimeout(() => {
      this.service.dispatch("connection:ready", {
        mode: "mock",
        online: 7,
        message: "Local simulation active",
      });
    }, 320);
  }

  disconnect() {
    this.connected = false;
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers.clear();
  }

  send(event, payload = {}) {
    if (!this.connected) return false;
    if (event === "message:send") {
      const conversationId =
        payload.conversationId || payload.channelId || payload.dmId || null;
      if (!conversationId || !payload.id) return false;
      this.scheduleTimer(() => {
        this.service.dispatch("message:ack", {
          conversationId,
          messageId: payload.id,
          createdAt: payload.createdAt ?? Date.now(),
        });
      }, 260);
      this.scheduleResponse(payload);
    }
    return true;
  }

  scheduleTimer(callback, delay) {
    const timer = window.setTimeout(() => {
      this.timers.delete(timer);
      callback();
    }, delay);
    this.timers.add(timer);
  }

  scheduleResponse(payload) {
    const state = this.service.getState();
    const conversation = conversationDescriptor(payload);
    if (!conversation) return;
    const now = Date.now();
    if (now - (this.lastReplyAt.get(conversation) ?? 0) < 5_500) return;

    const descriptor = this.describeConversation(state, conversation);
    if (!descriptor) return;

    const content = String(payload.content ?? "");
    const isDirect = descriptor.kind === "dm";
    const isBotConversation = descriptor.isBot;
    const probability = isBotConversation ? 1 : isDirect ? 0.9 : content.includes("?") ? 0.72 : 0.42;
    if (Math.random() > probability) return;

    const author = this.pickResponder(state, descriptor);
    if (!author) return;
    this.lastReplyAt.set(conversation, now);

    this.scheduleTimer(() => {
      this.service.dispatch("typing:start", {
        conversationId: conversation,
        channelId: descriptor.kind === "channel" ? conversation : null,
        dmId: descriptor.kind === "dm" ? conversation : null,
        userId: author.id,
      });
    }, 700 + Math.random() * 450);

    const typingDuration = 1_350 + Math.random() * 1_200;
    this.scheduleTimer(() => {
      this.service.dispatch("typing:stop", {
        conversationId: conversation,
        channelId: descriptor.kind === "channel" ? conversation : null,
        dmId: descriptor.kind === "dm" ? conversation : null,
        userId: author.id,
      });

      const replyContent = this.buildReply(author, content, descriptor);
      const outgoing = {
        id: createId("m"),
        authorId: author.id,
        content: replyContent,
        createdAt: Date.now(),
        editedAt: null,
        replyToId: null,
        attachments: [],
        reactions:
          Math.random() > 0.58
            ? [{ emoji: chooseRandom(["💜", "✨", "👀", "👍"]), userIds: [author.id] }]
            : [],
        pinned: false,
        threadCount: 0,
        pending: false,
        mentionsEveryone: false,
      };
      if (descriptor.kind === "channel") outgoing.channelId = conversation;
      else outgoing.dmId = conversation;
      this.service.dispatch("message:new", outgoing);
    }, 700 + typingDuration);
  }

  describeConversation(state, conversationId) {
    for (const server of state.data.servers) {
      const channel = server.channels.find((candidate) => candidate.id === conversationId);
      if (channel) {
        return { kind: "channel", server, channel, isBot: false };
      }
    }
    const dm = state.data.dms.find((candidate) => candidate.id === conversationId);
    if (!dm) return null;
    const others = dm.userIds
      .filter((userId) => userId !== state.data.currentUserId)
      .map((userId) => state.data.users[userId])
      .filter(Boolean);
    return {
      kind: "dm",
      dm,
      recipients: others,
      isBot: others.some((user) => user.isBot),
    };
  }

  pickResponder(state, descriptor) {
    const currentUserId = state.data.currentUserId;
    if (descriptor.kind === "dm") {
      const humans = descriptor.recipients.filter((user) => !user.isBot);
      if (descriptor.isBot) return descriptor.recipients.find((user) => user.isBot);
      return chooseRandom(humans.length ? humans : descriptor.recipients) ?? null;
    }
    const members = descriptor.server.members
      .map((entry) => state.data.users[entry.userId])
      .filter(
        (user) =>
          user &&
          user.id !== currentUserId &&
          !user.isBot &&
          ["online", "idle"].includes(user.status),
      );
    return chooseRandom(members) ?? null;
  }

  buildReply(author, content, descriptor) {
    const normalized = content.toLowerCase();
    if (descriptor.isBot) {
      if (/hello|hey|hi\b/.test(normalized)) {
        return "Hey Aria — good to see you. I can help test messages, reactions, attachments, and search. What would you like to try?";
      }
      if (/voice|call|screen/.test(normalized)) {
        return "Voice controls live in the bottom-left user bar. Join **Voice Lounge**, then try mute, camera, and screen share. In restricted environments the preview gracefully falls back to a mock tile.";
      }
      if (/design|color|theme/.test(normalized)) {
        return "The design tokens use three surfaces and one accent. Try switching themes from **User Settings → Appearance** — the workspace should keep the same contrast hierarchy.";
      }
      if (/code|markdown|syntax/.test(normalized)) {
        return "Markdown supports **bold**, *italic*, `inline code`, ~~strikethrough~~, quotes, and fenced code blocks. Paste a block with triple backticks to see the copy button.";
      }
      if (/pin|pin/.test(normalized)) {
        return "Pin a message from its hover action menu, then open the pin icon in the channel header. Pinned messages can be jumped to or unpinned from the drawer.";
      }
      return `I received: “${truncate(stripMarkdown(content), 80)}”. I'm running in local simulation mode, so I'll keep you company while you test the interface.`;
    }

    if (/\?$/.test(content.trim())) {
      return chooseRandom([
        "Good question. I'd start with the smallest version that proves the interaction, then add the edge cases once the rhythm feels right.",
        "I have a strong opinion here, but let me look at it once more before I pretend it's a considered one.",
        "Yes — with one caveat: the transition needs to respect reduced motion. Otherwise it reads as decoration rather than hierarchy.",
        "That's the exact tension. I'd keep the visual treatment quiet and let the behavior carry the personality.",
      ]);
    }
    if (/thank|thanks|appreciate/.test(normalized)) {
      return chooseRandom(["Anytime.", "Of course — glad it helped.", "Happy to. Send the next one when you're ready."]);
    }
    if (/ship|launch|release|deploy/.test(normalized)) {
      return chooseRandom([
        "I'd ship the narrow version first and watch where people hesitate. That tells us more than another week of polish.",
        "The staging pass looks solid. My only pre-ship note is making sure the empty states carry the same tone as the rest of the product.",
      ]);
    }
    if (/design|layout|spacing|ui|ux/.test(normalized)) {
      return chooseRandom([
        "The spacing rhythm feels close. I'd tighten the gap between the secondary text and the action row by one step.",
        "Agreed on the direction. The hierarchy is doing the work now — we don't need another border.",
        "That reads well at desktop size. I want to check the same frame at 390px before we call it done.",
      ]);
    }
    if (/code|bug|error|build|test|api|socket/.test(normalized)) {
      return chooseRandom([
        "I can reproduce it locally. My hunch is that the optimistic event arrives after the socket echo and the dedupe key isn't stable.",
        "That's a clean fix. I'd add one test around reconnect ordering so we don't rediscover it later.",
        "The event contract looks right. Let's keep the payload small and put the source of truth on the server.",
      ]);
    }
    return chooseRandom([
      "That's a good note. I'll pull it into the pass I'm doing this afternoon.",
      "I see it. The current version is close, but the rhythm still feels a little polite. Let's give it one more beat.",
      "Totally fair. I'd rather solve that now than teach everyone a workaround.",
      "Adding this to the critique board. It connects nicely to the conversation we had yesterday.",
      `That lands. Especially after the ${author.displayName === "Maya Chen" ? "spatial" : "latest"} pass.`,
    ]);
  }
}

class SocketAdapter {
  constructor(service) {
    this.service = service;
    this.mode = "socket";
    this.socket = null;
    this.connected = false;
    this.fallbackTimer = 0;
    this.outbox = [];
    this.maxOutbox = 40;
    this.outboxTtl = 30_000;
  }

  queue(event, payload) {
    const now = Date.now();
    this.outbox = this.outbox.filter((entry) => now - entry.queuedAt < this.outboxTtl);
    if (this.outbox.length >= this.maxOutbox) {
      this.outbox.shift();
      this.service.dispatch("system:notice", {
        tone: "warning",
        context: "outbox",
        message: "A queued message expired before the gateway reconnected.",
        at: now,
      });
    }
    this.outbox.push({ event, payload, queuedAt: now });
  }

  flushOutbox() {
    if (!this.connected || !this.socket) return;
    const queued = this.outbox;
    this.outbox = [];
    for (const entry of queued) {
      if (Date.now() - entry.queuedAt > this.outboxTtl) continue;
      this.socket.emit(entry.event, entry.payload);
    }
  }

  connect() {
    const state = this.service.getState();
    const currentUser = state.data.users[state.data.currentUserId];
    this.socket = io(resolveSocketUrl(), {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 900,
      timeout: 4_500,
      auth: {
        userId: currentUser.id,
        displayName: currentUser.displayName,
        username: currentUser.username,
        status: currentUser.status,
      },
    });

    for (const eventName of FORWARDED_SOCKET_EVENTS) {
      this.socket.on(eventName, (payload) => {
        this.service.dispatch(eventName, payload);
      });
    }

    this.socket.on("connect", () => {
      this.connected = true;
      window.clearTimeout(this.fallbackTimer);
      this.service.dispatch("connection:state", { connected: true, mode: "socket" });
      store.setConnectionMode("socket", true);
      this.socket.emit("presence:update", {
        userId: currentUser.id,
        status: currentUser.status,
        customStatus: currentUser.customStatus,
        displayName: currentUser.displayName,
      });
      this.flushOutbox();
    });

    this.socket.on("disconnect", (reason) => {
      this.connected = false;
      this.service.dispatch("connection:state", {
        connected: false,
        mode: "socket",
        reason,
      });
      store.setConnectionMode("socket", false);
    });

    this.socket.on("connect_error", (error) => {
      if (this.service.hasFallenBack) return;
      this.service.dispatch("connection:error", { error: error?.message ?? "Connection failed" });
    });

    this.fallbackTimer = window.setTimeout(() => {
      if (this.connected || this.service.hasFallenBack) return;
      this.service.fallbackToMock("The realtime gateway did not respond.");
    }, 5_500);
  }

  disconnect() {
    window.clearTimeout(this.fallbackTimer);
    this.outbox = [];
    this.socket?.disconnect();
    this.socket = null;
    this.connected = false;
  }

  send(event, payload = {}) {
    if (!this.socket) return false;
    if (!this.connected) {
      if (event === "message:send") {
        this.queue(event, payload);
        return true;
      }
      return false;
    }
    this.socket.emit(event, payload);
    return true;
  }
}

class RealtimeService {
  constructor() {
    this.getState = () => store.state;
    this.handlers = new Map();
    this.adapter = null;
    this.mode = "mock";
    this.hasFallenBack = false;
  }

  connect() {
    const requested = resolveMode();
    this.mode = requested;
    this.adapter = requested === "socket" ? new SocketAdapter(this) : new MockAdapter(this);
    this.adapter.connect();
    return this.mode;
  }

  disconnect() {
    this.adapter?.disconnect();
  }

  fallbackToMock(reason) {
    if (this.hasFallenBack) return;
    this.hasFallenBack = true;
    this.adapter?.disconnect();
    this.mode = "mock";
    this.adapter = new MockAdapter(this);
    this.adapter.connect();
    store.setConnectionMode("mock", false);
    store.addToast({
      title: "Local simulation enabled",
      message: `${reason} NexCord is running with the built-in mock realtime layer.`,
      type: "warning",
      icon: "bi-broadcast-pin",
      duration: 5_200,
    });
  }

  on(eventName, handler) {
    if (!this.handlers.has(eventName)) this.handlers.set(eventName, new Set());
    this.handlers.get(eventName).add(handler);
    return () => this.handlers.get(eventName)?.delete(handler);
  }

  dispatch(eventName, payload) {
    if (eventName === "connection:state") {
      store.setConnectionMode(payload.mode, payload.connected);
      return;
    }
    if (eventName === "connection:ready") {
      store.setConnectionMode(payload.mode ?? this.mode, true);
      return;
    }
    const handlers = this.handlers.get(eventName);
    if (!handlers) return;
    for (const handler of handlers) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`Realtime handler failed for ${eventName}`, error);
        store.state.runtime.lastError = String(error);
      }
    }
  }

  send(eventName, payload) {
    if (!this.adapter) return false;
    return this.adapter.send(eventName, payload) !== false;
  }

  subscribeConversation(conversationId) {
    if (this.mode !== "socket" || !conversationId) return;
    this.send("channel:subscribe", { conversationId });
  }
}

export const realtime = new RealtimeService();
