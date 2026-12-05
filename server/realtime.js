import { randomUUID } from "node:crypto";
import { messages as seedMessages } from "../src/core/mockData.js";

const MAX_MESSAGE_LENGTH = 4_000;
const MAX_ATTACHMENTS = 8;
const MAX_HISTORY = 250;
const MAX_NAME_LENGTH = 120;
const TYPING_WINDOW_MS = 5_000;
const SOCKET_EVENT_WINDOW_MS = 5_000;
const RATE_LIMITS = {
  message: 8,
  typing: 16,
  reaction: 18,
  voice: 12,
  signal: 80,
};

const CONVERSATION_ROOM = (conversationId) => `conversation:${conversationId}`;
const VOICE_ROOM = (channelId) => `voice:${channelId}`;

function cleanText(value, maxLength = MAX_MESSAGE_LENGTH) {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

function cleanName(value, fallback = "NexCord member") {
  const name = cleanText(value, MAX_NAME_LENGTH);
  return name || fallback;
}

function validId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{2,80}$/.test(value);
}

function sanitizeUrl(value, options = {}) {
  const input = String(value ?? "").trim();
  if (!input) return "";
  if (input.startsWith("//")) return "";
  if (input.startsWith("/") || input.startsWith("./")) return input.slice(0, 4_000);
  try {
    const url = new URL(input, "https://nexcord.local");
    if (["http:", "https:", "blob:"].includes(url.protocol)) {
      return input.slice(0, 4_000);
    }
    if (options.allowDataImage && /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(input)) {
      return input.slice(0, 4_000);
    }
  } catch {
    // Relative or malformed URLs are dropped rather than echoed back.
  }
  return "";
}

function sanitizeAttachment(attachment = {}) {
  const name = cleanName(attachment.name, "Attachment");
  const type = ["image", "video", "audio", "file"].includes(attachment.type)
    ? attachment.type
    : "file";
  const url = sanitizeUrl(attachment.url, { allowDataImage: type === "image" });
  return {
    id: validId(attachment.id) ? attachment.id : `att-${randomUUID()}`,
    type,
    name,
    alt: cleanName(attachment.alt, name),
    size: Number.isFinite(Number(attachment.size)) ? Math.max(0, Number(attachment.size)) : 0,
    mimeType: cleanText(attachment.mimeType, 120),
    url,
  };
}

function conversationDescriptor(payload = {}) {
  return (
    payload.conversationId ||
    payload.channelId ||
    payload.dmId ||
    ""
  );
}

function normalizeReactions(reactions = []) {
  if (!Array.isArray(reactions)) return [];
  const merged = new Map();
  for (const entry of reactions.slice(0, 24)) {
    const emoji = cleanText(entry?.emoji, 24);
    if (!emoji) continue;
    if (!merged.has(emoji)) merged.set(emoji, new Set());
    const userIds = Array.isArray(entry.userIds) ? entry.userIds.slice(0, 200) : [];
    for (const userId of userIds) {
      if (validId(userId)) merged.get(emoji).add(userId);
    }
  }
  return [...merged.entries()].map(([emoji, userIds]) => ({
    emoji,
    userIds: [...userIds],
  }));
}

function createGatewayState() {
  const messages = new Map();
  for (const [conversationId, entries] of Object.entries(seedMessages)) {
    messages.set(conversationId, structuredClone(entries));
  }
  return {
    messages,
    presence: new Map(),
    sockets: new Map(),
    voiceRooms: new Map(),
    startedAt: Date.now(),
    counters: {
      messagesReceived: 0,
      reactions: 0,
      voiceJoins: 0,
      signals: 0,
    },
  };
}

export function registerRealtime(io) {
  const state = createGatewayState();

  function emitToSocket(socketId, event, payload) {
    io.to(socketId).emit(event, payload);
  }

  function notifyError(socket, error, context = "request") {
    emitToSocket(socket.id, "system:notice", {
      tone: "error",
      context,
      message: error,
      at: Date.now(),
    });
  }

  function allow(socket, bucket, limit = RATE_LIMITS[bucket], windowMs = SOCKET_EVENT_WINDOW_MS) {
    const now = Date.now();
    const key = `${socket.id}:${bucket}`;
    const stamps = (socket.data.rateLimits ??= new Map());
    const recent = (stamps.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
    if (recent.length >= limit) {
      socket.data.rateLimitHits = (socket.data.rateLimitHits ?? 0) + 1;
      return false;
    }
    recent.push(now);
    stamps.set(key, recent);
    return true;
  }

  function messageBucket(conversationId) {
    if (!state.messages.has(conversationId)) state.messages.set(conversationId, []);
    return state.messages.get(conversationId);
  }

  function trimHistory(bucket) {
    if (bucket.length > MAX_HISTORY) {
      bucket.splice(0, bucket.length - MAX_HISTORY);
    }
  }

  function broadcastPresence(userId) {
    const record = state.presence.get(userId);
    if (!record) return;
    io.emit("presence:update", {
      userId,
      status: record.status,
      customStatus: record.customStatus,
      displayName: record.displayName,
    });
  }

  function participantList(channelId) {
    const room = state.voiceRooms.get(channelId);
    if (!room) return [];
    return [...room.values()].map((participant) => ({
      socketId: participant.socketId,
      userId: participant.userId,
      displayName: participant.displayName,
      muted: participant.muted,
      deafened: participant.deafened,
      camera: participant.camera,
      screen: participant.screen,
      joinedAt: participant.joinedAt,
    }));
  }

  function leaveVoice(socket, options = {}) {
    const channelId = socket.data.voiceChannelId;
    if (!channelId) return;
    const room = state.voiceRooms.get(channelId);
    const participant = room?.get(socket.id);
    if (room) {
      room.delete(socket.id);
      if (!room.size) state.voiceRooms.delete(channelId);
    }
    socket.data.voiceChannelId = null;
    socket.leave(VOICE_ROOM(channelId));
    socket.to(VOICE_ROOM(channelId)).emit("voice:peer-left", {
      channelId,
      socketId: socket.id,
      userId: participant?.userId ?? socket.data.userId,
      reason: options.reason ?? "left",
    });
  }

  function sameVoiceRoom(socket, targetSocketId) {
    const channelId = socket.data.voiceChannelId;
    if (!channelId) return false;
    const room = state.voiceRooms.get(channelId);
    return Boolean(room?.has(socket.id) && room?.has(targetSocketId));
  }

  io.on("connection", (socket) => {
    const auth = socket.handshake.auth ?? {};
    const fallbackId = `guest-${socket.id.slice(0, 8)}`;
    const userId = validId(auth.userId) ? auth.userId : fallbackId;
    const displayName = cleanName(auth.displayName, `Member ${socket.id.slice(0, 4)}`);
    const status = ["online", "idle", "dnd", "offline"].includes(auth.status)
      ? auth.status
      : "online";

    socket.data.userId = userId;
    socket.data.displayName = displayName;
    socket.data.connectedAt = Date.now();
    socket.data.voiceChannelId = null;
    state.sockets.set(socket.id, socket);

    const existing = state.presence.get(userId);
    state.presence.set(userId, {
      userId,
      displayName,
      status,
      customStatus: existing?.customStatus ?? "",
      sockets: (existing?.sockets ?? 0) + 1,
      updatedAt: Date.now(),
    });

    emitToSocket(socket.id, "connection:ready", {
      mode: "socket",
      socketId: socket.id,
      userId,
      online: [...state.presence.values()].filter((record) => record.status !== "offline").length,
      message: "Realtime gateway connected",
      heartbeatInterval: 25_000,
    });
    broadcastPresence(userId);

    socket.on("presence:update", (payload = {}) => {
      const record = state.presence.get(userId);
      if (!record) return;
      if (["online", "idle", "dnd", "offline"].includes(payload.status)) {
        record.status = payload.status;
      }
      if (typeof payload.customStatus === "string") {
        record.customStatus = cleanText(payload.customStatus, 140);
      }
      record.updatedAt = Date.now();
      broadcastPresence(userId);
    });

    socket.on("channel:subscribe", (payload = {}) => {
      const conversationId = conversationDescriptor(payload);
      if (!validId(conversationId)) return;
      socket.join(CONVERSATION_ROOM(conversationId));
      emitToSocket(socket.id, "channel:subscribed", {
        conversationId,
        historyCount: (state.messages.get(conversationId) ?? []).length,
      });
    });

    socket.on("channel:unsubscribe", (payload = {}) => {
      const conversationId = conversationDescriptor(payload);
      if (!validId(conversationId)) return;
      socket.leave(CONVERSATION_ROOM(conversationId));
    });

    socket.on("message:send", (payload = {}) => {
      if (!allow(socket, "message")) {
        notifyError(socket, "You are sending messages too quickly.", "message:send");
        return;
      }
      const conversationId = conversationDescriptor(payload);
      if (!validId(conversationId)) {
        notifyError(socket, "That conversation could not be identified.", "message:send");
        return;
      }
      const content = cleanText(payload.content);
      const attachments = Array.isArray(payload.attachments)
        ? payload.attachments.slice(0, MAX_ATTACHMENTS).map(sanitizeAttachment)
        : [];
      if (!content && !attachments.length) {
        notifyError(socket, "Messages need text or an attachment.", "message:send");
        return;
      }

      const message = {
        id: validId(payload.id) ? payload.id : `m-${randomUUID()}`,
        authorId: userId,
        content,
        createdAt: Number.isFinite(Number(payload.createdAt)) ? Number(payload.createdAt) : Date.now(),
        editedAt: null,
        replyToId: validId(payload.replyToId) ? payload.replyToId : null,
        attachments,
        reactions: normalizeReactions(payload.reactions),
        pinned: false,
        threadCount: 0,
        pending: false,
        mentionsEveryone: /@everyone\b|@here\b/.test(content),
      };
      if (payload.channelId) message.channelId = conversationId;
      else if (payload.dmId) message.dmId = conversationId;

      const bucket = messageBucket(conversationId);
      const existingIndex = bucket.findIndex((entry) => entry.id === message.id);
      if (existingIndex >= 0) bucket[existingIndex] = message;
      else bucket.push(message);
      trimHistory(bucket);
      state.counters.messagesReceived += 1;

      io.to(CONVERSATION_ROOM(conversationId)).emit("message:new", {
        ...message,
        conversationId,
        channelId: payload.channelId ? conversationId : null,
        dmId: payload.dmId ? conversationId : null,
      });
      emitToSocket(socket.id, "message:ack", {
        conversationId,
        messageId: message.id,
        createdAt: message.createdAt,
      });
    });

    socket.on("message:edit", (payload = {}) => {
      if (!allow(socket, "message")) return;
      const conversationId = conversationDescriptor(payload);
      const messageId = payload.messageId;
      if (!validId(conversationId) || !validId(messageId)) return;
      const bucket = state.messages.get(conversationId);
      const message = bucket?.find((entry) => entry.id === messageId);
      if (!message) return;
      if (message.authorId !== userId) {
        notifyError(socket, "Only the author can edit this message.", "message:edit");
        return;
      }
      const content = cleanText(payload.content);
      if (!content) return;
      message.content = content;
      message.editedAt = Date.now();
      io.to(CONVERSATION_ROOM(conversationId)).emit("message:edit", {
        conversationId,
        messageId,
        content,
        editedAt: message.editedAt,
        userId,
      });
    });

    socket.on("message:delete", (payload = {}) => {
      if (!allow(socket, "message")) return;
      const conversationId = conversationDescriptor(payload);
      const messageId = payload.messageId;
      if (!validId(conversationId) || !validId(messageId)) return;
      const bucket = state.messages.get(conversationId);
      if (!bucket) return;
      const index = bucket.findIndex((entry) => entry.id === messageId);
      if (index < 0) return;
      if (bucket[index].authorId !== userId) {
        notifyError(socket, "Only the author can delete this message.", "message:delete");
        return;
      }
      bucket.splice(index, 1);
      io.to(CONVERSATION_ROOM(conversationId)).emit("message:delete", {
        conversationId,
        messageId,
        userId,
      });
    });

    socket.on("message:pin", (payload = {}) => {
      if (!allow(socket, "message")) return;
      const conversationId = conversationDescriptor(payload);
      const messageId = payload.messageId;
      if (!validId(conversationId) || !validId(messageId)) return;
      const bucket = state.messages.get(conversationId);
      const message = bucket?.find((entry) => entry.id === messageId);
      if (!message) return;
      message.pinned = Boolean(payload.pinned);
      io.to(CONVERSATION_ROOM(conversationId)).emit("message:pin", {
        conversationId,
        messageId,
        pinned: message.pinned,
        userId,
      });
    });

    socket.on("reaction:toggle", (payload = {}) => {
      if (!allow(socket, "reaction")) return;
      const conversationId = conversationDescriptor(payload);
      const messageId = payload.messageId;
      const emoji = cleanText(payload.emoji, 24);
      if (!validId(conversationId) || !validId(messageId) || !emoji) return;
      const bucket = state.messages.get(conversationId);
      const message = bucket?.find((entry) => entry.id === messageId);
      if (!message) return;

      let entry = message.reactions.find((candidate) => candidate.emoji === emoji);
      if (!entry) {
        entry = { emoji, userIds: [] };
        message.reactions.push(entry);
      }
      const index = entry.userIds.indexOf(userId);
      const added = index < 0;
      if (added) entry.userIds.push(userId);
      else {
        entry.userIds.splice(index, 1);
        if (!entry.userIds.length) {
          message.reactions = message.reactions.filter((candidate) => candidate.emoji !== emoji);
        }
      }
      state.counters.reactions += 1;
      io.to(CONVERSATION_ROOM(conversationId)).emit("reaction:update", {
        conversationId,
        messageId,
        reactions: message.reactions,
        emoji,
        added,
        userId,
      });
    });

    socket.on("typing:start", (payload = {}) => {
      if (!allow(socket, "typing")) return;
      const conversationId = conversationDescriptor(payload);
      if (!validId(conversationId)) return;
      socket.to(CONVERSATION_ROOM(conversationId)).emit("typing:start", {
        conversationId,
        userId,
        displayName,
        expiresAt: Date.now() + TYPING_WINDOW_MS,
      });
    });

    socket.on("typing:stop", (payload = {}) => {
      const conversationId = conversationDescriptor(payload);
      if (!validId(conversationId)) return;
      socket.to(CONVERSATION_ROOM(conversationId)).emit("typing:stop", {
        conversationId,
        userId,
      });
    });

    socket.on("voice:join", (payload = {}) => {
      if (!allow(socket, "voice")) return;
      const channelId = payload.channelId;
      if (!validId(channelId)) {
        notifyError(socket, "That voice channel could not be identified.", "voice:join");
        return;
      }
      if (socket.data.voiceChannelId === channelId) {
        emitToSocket(socket.id, "voice:peers", {
          channelId,
          peers: participantList(channelId).filter((peer) => peer.socketId !== socket.id),
        });
        return;
      }
      if (socket.data.voiceChannelId) leaveVoice(socket, { reason: "switched" });

      let room = state.voiceRooms.get(channelId);
      if (!room) {
        room = new Map();
        state.voiceRooms.set(channelId, room);
      }
      socket.join(VOICE_ROOM(channelId));
      socket.data.voiceChannelId = channelId;
      room.set(socket.id, {
        socketId: socket.id,
        userId,
        displayName,
        muted: false,
        deafened: false,
        camera: false,
        screen: false,
        joinedAt: Date.now(),
      });
      state.counters.voiceJoins += 1;

      emitToSocket(socket.id, "voice:peers", {
        channelId,
        peers: [...room.values()]
          .filter((peer) => peer.socketId !== socket.id)
          .map((peer) => ({
            socketId: peer.socketId,
            userId: peer.userId,
            displayName: peer.displayName,
            muted: peer.muted,
            deafened: peer.deafened,
            joinedAt: peer.joinedAt,
          })),
      });
      socket.to(VOICE_ROOM(channelId)).emit("voice:peer-joined", {
        channelId,
        socketId: socket.id,
        userId,
        displayName,
        joinedAt: Date.now(),
      });
    });

    socket.on("voice:leave", () => {
      leaveVoice(socket, { reason: "left" });
    });

    socket.on("voice:state", (payload = {}) => {
      const channelId = socket.data.voiceChannelId;
      if (!channelId) return;
      const room = state.voiceRooms.get(channelId);
      const participant = room?.get(socket.id);
      if (!participant) return;
      participant.muted = Boolean(payload.muted);
      participant.deafened = Boolean(payload.deafened);
      participant.camera = Boolean(payload.camera);
      participant.screen = Boolean(payload.screen);
      socket.to(VOICE_ROOM(channelId)).emit("voice:state", {
        channelId,
        socketId: socket.id,
        userId,
        muted: participant.muted,
        deafened: participant.deafened,
        camera: participant.camera,
        screen: participant.screen,
      });
    });

    for (const eventName of ["webrtc:offer", "webrtc:answer", "webrtc:ice-candidate"]) {
      socket.on(eventName, (payload = {}) => {
        if (!allow(socket, "signal", RATE_LIMITS.signal)) return;
        const targetSocketId = payload.targetSocketId;
        if (!targetSocketId || !state.sockets.has(targetSocketId)) return;
        if (!sameVoiceRoom(socket, targetSocketId)) {
          notifyError(socket, "Voice peers must share a channel before signaling.", eventName);
          return;
        }
        const expectedType =
          eventName === "webrtc:ice-candidate" ? "candidate" : "description";
        if (!payload[expectedType]) return;
        state.counters.signals += 1;
        emitToSocket(targetSocketId, eventName, {
          [expectedType]: payload[expectedType],
          fromSocketId: socket.id,
          fromUserId: userId,
          channelId: socket.data.voiceChannelId,
        });
      });
    }

    socket.on("disconnect", () => {
      leaveVoice(socket, { reason: "disconnected" });
      state.sockets.delete(socket.id);
      const record = state.presence.get(userId);
      if (record) {
        record.sockets = Math.max(0, (record.sockets ?? 1) - 1);
        if (!record.sockets) {
          record.status = "offline";
          record.updatedAt = Date.now();
        }
      }
      broadcastPresence(userId);
      socket.data.rateLimits?.clear();
    });
  });

  return {
    state,
    getMessages(conversationId, limit = 50) {
      const bucket = state.messages.get(conversationId) ?? [];
      return bucket.slice(-Math.max(1, Math.min(limit, MAX_HISTORY)));
    },
    getStats() {
      return {
        uptimeSeconds: Math.round((Date.now() - state.startedAt) / 1000),
        connectedSockets: state.sockets.size,
        uniquePresences: [...state.presence.values()].filter(
          (record) => record.status !== "offline",
        ).length,
        conversations: state.messages.size,
        voiceRooms: state.voiceRooms.size,
        voiceParticipants: [...state.voiceRooms.values()].reduce(
          (total, room) => total + room.size,
          0,
        ),
        counters: { ...state.counters },
      };
    },
    getPresence() {
      return [...state.presence.values()].map((record) => ({
        userId: record.userId,
        displayName: record.displayName,
        status: record.status,
        customStatus: record.customStatus,
        updatedAt: record.updatedAt,
      }));
    },
  };
}
