import {
  getActiveConversation,
  getSearchMatches,
  getDmRecipients,
  getTopRoleForUser,
  resolveConversation,
} from "../../core/store.js";
import { PERMISSIONS, hasPermission } from "../../core/permissions.js";
import {
  escapeHtml,
  escapeRegExp,
  formatBytes,
  formatDateHeading,
  formatFullDate,
  formatTime,
  getInitials,
  isSameDay,
  getMediaType,
  stripMarkdown,
  truncate,
} from "../../core/utils.js";
import {
  isEmojiOnly,
  renderMarkdown,
  renderMarkdownPreview,
} from "../../core/markdown.js";
import { sanitizeMediaUrl } from "../../core/validation.js";
import {
  avatarMarkup,
  channelIconMarkup,
  emptyStateMarkup,
  groupAvatarFromUsers,
  roleBadgeMarkup,
  typingTextMarkup,
} from "./common.js";

const MAX_ATTACHMENTS = 6;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const GROUP_WINDOW_MS = 7 * 60_000;

function conversationPayload(conversationId) {
  const isChannel = Boolean(document.querySelector(`[data-channel-id="${conversationId}"]`)) || /^c-/.test(conversationId);
  return {
    conversationId,
    channelId: isChannel ? conversationId : null,
    dmId: isChannel ? null : conversationId,
  };
}

function mentionsCurrentUser(content, currentUser) {
  if (!content || !currentUser) return false;
  if (/@everyone\b|@here\b/.test(content)) return true;
  const handles = [currentUser.username, currentUser.displayName].filter(Boolean);
  return handles.some((handle) =>
    new RegExp(`@${escapeRegExp(handle)}\\b`, "i").test(content),
  );
}

function buildDateDivider(timestamp) {
  return `<div class="date-divider"><span>${escapeHtml(formatDateHeading(timestamp))}</span></div>`;
}

function renderReplyReference(state, conversationId, message, messageMap) {
  if (!message.replyToId) return "";
  const parent = messageMap.get(message.replyToId);
  const author = parent ? state.data.users[parent.authorId] : null;
  if (!parent) {
    return `<button class="reply-reference reply-reference--missing" type="button" data-action="jump-to-message" data-message-id="${message.replyToId}" data-conversation-id="${conversationId}">
      <i class="bi bi-arrow-return-right"></i>
      <span>Original message was deleted</span>
    </button>`;
  }
  return `<button class="reply-reference" type="button" data-action="jump-to-message" data-message-id="${parent.id}" data-conversation-id="${conversationId}">
    <span class="reply-reference__line" aria-hidden="true"></span>
    ${avatarMarkup(author, { size: "xs", showStatus: false })}
    <strong style="color:${author ? getTopRoleForUser(state, state.ui.activeServerId, author.id)?.color ?? "var(--text-secondary)" : "var(--text-secondary)"}">${escapeHtml(author?.displayName ?? "Unknown")}</strong>
    <span>${escapeHtml(truncate(stripMarkdown(parent.content) || "Attachment", 90))}</span>
  </button>`;
}

function renderAttachments(attachments = []) {
  if (!attachments.length) return "";
  return `<div class="message-attachments">
    ${attachments
      .map((attachment) => {
        const safeUrl = sanitizeMediaUrl(attachment.url, {
          allowDataImage: attachment.type === "image",
        });
        if (!safeUrl) {
          return `<div class="file-attachment file-attachment--unavailable">
            <span class="file-attachment__icon"><i class="bi bi-exclamation-triangle"></i><small>N/A</small></span>
            <span class="file-attachment__copy"><strong>${escapeHtml(attachment.name)}</strong><span>Attachment unavailable in this session</span></span>
          </div>`;
        }
        if (attachment.type === "image") {
          return `<button class="message-image" type="button" data-action="open-image" data-url="${escapeHtml(safeUrl)}" data-name="${escapeHtml(attachment.name)}" aria-label="Open ${escapeHtml(attachment.name)}">
            <img src="${escapeHtml(safeUrl)}" alt="${escapeHtml(attachment.alt || attachment.name)}" loading="lazy" />
            <span class="message-image__overlay"><i class="bi bi-arrows-fullscreen"></i> Preview</span>
          </button>`;
        }
        if (attachment.type === "video") {
          return `<video class="message-video" controls src="${escapeHtml(safeUrl)}"></video>`;
        }
        if (attachment.type === "audio") {
          return `<audio class="message-audio" controls src="${escapeHtml(safeUrl)}"></audio>`;
        }
        const extension = attachment.name.split(".").pop()?.toUpperCase() ?? "FILE";
        return `<a class="file-attachment" href="${escapeHtml(safeUrl)}" download="${escapeHtml(attachment.name)}" rel="noreferrer noopener">
          <span class="file-attachment__icon"><i class="bi bi-file-earmark-arrow-down"></i><small>${escapeHtml(extension)}</small></span>
          <span class="file-attachment__copy"><strong>${escapeHtml(attachment.name)}</strong><span>${formatBytes(attachment.size)}</span></span>
          <i class="bi bi-download file-attachment__download"></i>
        </a>`;
      })
      .join("")}
  </div>`;
}

function renderReactions(state, message) {
  if (!message.reactions?.length) {
    return `<div class="message-reactions"><button class="reaction-add reaction-add--subtle" type="button" data-action="add-reaction" data-message-id="${message.id}" aria-label="Add reaction"><i class="bi bi-emoji-smile"></i></button></div>`;
  }
  return `<div class="message-reactions">
    ${message.reactions
      .map((reaction) => {
        const reacted = reaction.userIds.includes(state.data.currentUserId);
        const names = reaction.userIds
          .map((userId) => state.data.users[userId]?.displayName)
          .filter(Boolean)
          .join(", ");
        return `<button class="reaction-chip ${reacted ? "is-reacted" : ""}" type="button" data-action="toggle-reaction" data-message-id="${message.id}" data-emoji="${escapeHtml(reaction.emoji)}" title="${escapeHtml(names)}" aria-pressed="${reacted}">
          <span>${reaction.emoji}</span><span class="reaction-chip__count">${reaction.userIds.length}</span>
        </button>`;
      })
      .join("")}
    <button class="reaction-add" type="button" data-action="add-reaction" data-message-id="${message.id}" aria-label="Add reaction"><i class="bi bi-emoji-smile"></i></button>
  </div>`;
}

function canModerateMessages(state, conversation) {
  if (!conversation?.server) return true;
  return hasPermission(conversation.server, state.data.currentUserId, PERMISSIONS.manageMessages);
}

function renderMessageActions(state, conversation, message) {
  const isMine = message.authorId === state.data.currentUserId;
  const canModerate = canModerateMessages(state, conversation);
  return `<div class="message-actions" aria-label="Message actions">
    <button type="button" class="message-action" data-action="add-reaction" data-message-id="${message.id}" aria-label="React" data-tooltip="Add reaction"><i class="bi bi-emoji-smile"></i></button>
    <button type="button" class="message-action" data-action="reply-message" data-message-id="${message.id}" aria-label="Reply" data-tooltip="Reply"><i class="bi bi-reply"></i></button>
    ${isMine ? `<button type="button" class="message-action" data-action="edit-message" data-message-id="${message.id}" aria-label="Edit message" data-tooltip="Edit"><i class="bi bi-pencil"></i></button>` : ""}
    ${isMine || canModerate ? `<button type="button" class="message-action" data-action="delete-message" data-message-id="${message.id}" aria-label="Delete message" data-tooltip="Delete"><i class="bi bi-trash3"></i></button>` : ""}
    <button type="button" class="message-action" data-action="open-message-menu" data-message-id="${message.id}" aria-label="More actions" data-tooltip="More"><i class="bi bi-three-dots"></i></button>
  </div>`;
}

function renderSystemMessage(state, message) {
  const author = state.data.users[message.authorId];
  return `<div class="system-message" id="message-${message.id}" data-message-id="${message.id}">
    <i class="bi bi-stars" aria-hidden="true"></i>
    <p><strong>${escapeHtml(author?.displayName ?? "System")}</strong> ${renderMarkdown(message.content, {
      users: state.data.users,
      currentUserId: state.data.currentUserId,
    })}</p>
  </div>`;
}

function renderMessageRow(state, conversation, message, options = {}) {
  if (message.system) return renderSystemMessage(state, message);
  const { grouped = false, messageMap } = options;
  const author = state.data.users[message.authorId] ?? {
    id: message.authorId,
    displayName: "Unknown user",
    username: "unknown",
    accent: "#6f7890",
    accentAlt: "#a7b0c8",
    status: "offline",
  };
  const role =
    conversation.kind === "channel" ? getTopRoleForUser(state, conversation.server.id, author.id) : null;
  const mentioned = mentionsCurrentUser(message.content, state.data.users[state.data.currentUserId]);
  const editing = state.ui.editingMessageId === message.id;
  const jumping = state.runtime.jumpingMessageId === message.id;
  const markdownContext = {
    users: state.data.users,
    currentUserId: state.data.currentUserId,
    channels: conversation.server?.channels ?? [],
  };
  const contentHtml = renderMarkdown(message.content, markdownContext);
  const edited = message.editedAt
    ? ` <span class="message-edited" title="${escapeHtml(formatFullDate(message.editedAt))}">(edited)</span>`
    : "";
  const replies =
    message.threadCount > 0
      ? `<button class="thread-link" type="button" data-action="toggle-detail" data-panel="threads">
          <i class="bi bi-chat-square-text"></i>
          <span>${message.threadCount} ${message.threadCount === 1 ? "reply" : "replies"}</span>
          <i class="bi bi-arrow-right-short"></i>
        </button>`
      : "";

  return `<article
    class="message-row ${grouped ? "is-grouped" : ""} ${mentioned ? "is-mentioned" : ""} ${message.pending ? "is-pending" : ""} ${jumping ? "is-jumping" : ""}"
    id="message-${message.id}"
    data-message-id="${message.id}"
    data-author-id="${message.authorId}"
    tabindex="-1"
  >
    ${
      grouped
        ? `<span class="message-compact-time" aria-hidden="true">${formatTime(message.createdAt)}</span>`
        : `<button class="message-avatar-button" type="button" data-action="open-profile" data-user-id="${author.id}" aria-label="View ${escapeHtml(author.displayName)}'s profile">
            ${avatarMarkup(author, { size: "md" })}
          </button>`
    }
    <div class="message-body">
      ${
        grouped
          ? ""
          : `<div class="message-header">
              <button class="message-author" type="button" data-action="open-profile" data-user-id="${author.id}" style="color:${role?.color ?? "var(--text-primary)"}">
                ${escapeHtml(author.displayName)}
              </button>
              ${author.isBot ? '<span class="bot-tag"><i class="bi bi-robot"></i> BOT</span>' : ""}
              ${role ? roleBadgeMarkup(role) : ""}
              <time datetime="${new Date(message.createdAt).toISOString()}" title="${escapeHtml(formatFullDate(message.createdAt))}">${escapeHtml(formatTime(message.createdAt))}</time>
              ${message.pinned ? '<i class="bi bi-pin-angle-fill message-pin-indicator" title="Pinned message"></i>' : ""}
              ${edited}
            </div>`
      }
      ${renderReplyReference(state, conversation.id, message, messageMap)}
      ${
        editing
          ? `<form class="message-edit-form" data-message-id="${message.id}">
              <textarea class="message-edit-textarea" aria-label="Edit message">${escapeHtml(message.content)}</textarea>
              <div class="message-edit-actions">
                <span>Press <kbd>Esc</kbd> to cancel · <kbd>Enter</kbd> to save</span>
                <button class="btn btn-sm btn-ghost" type="button" data-action="cancel-edit">Cancel</button>
                <button class="btn btn-sm btn-accent" type="submit">Save changes</button>
              </div>
            </form>`
          : contentHtml
            ? `<div class="message-content ${isEmojiOnly(message.content) ? "message-content--emoji" : ""}">${contentHtml}</div>`
            : ""
      }
      ${renderAttachments(message.attachments)}
      ${message.reactions?.length || !editing ? renderReactions(state, message) : ""}
      ${replies}
      ${message.pending ? '<span class="message-pending"><i class="bi bi-arrow-clockwise"></i> Sending</span>' : ""}
      ${
        message.failed
          ? `<div class="message-failure" role="alert">
              <i class="bi bi-exclamation-triangle" aria-hidden="true"></i>
              <span>${escapeHtml(message.error || "This message could not be delivered.")}</span>
              <button type="button" class="btn btn-sm btn-ghost" data-action="retry-message" data-message-id="${message.id}">Retry</button>
              <button type="button" class="btn btn-sm btn-ghost" data-action="discard-message" data-message-id="${message.id}">Discard</button>
            </div>`
          : ""
      }
    </div>
    ${editing ? "" : renderMessageActions(state, conversation, message)}
  </article>`;
}

function buildMessagesHTML(state, conversation) {
  const allMessages = state.data.messages[conversation.id] ?? [];
  const filtered = getSearchMatches(allMessages, state.ui.searchQuery, state.data.users);
  const messageMap = new Map(allMessages.map((message) => [message.id, message]));

  if (!filtered.length) {
    if (state.ui.searchQuery) {
      return emptyStateMarkup({
        icon: "bi-search",
        title: "No messages found",
        description: `Nothing in this conversation matches “${state.ui.searchQuery}”. Try a different word or clear the search.`,
        action: '<button class="btn btn-ghost btn-sm" type="button" data-action="clear-search"><i class="bi bi-x-lg"></i> Clear search</button>',
      });
    }
    return `<div class="conversation-empty">
      <span class="conversation-empty__icon"><i class="bi bi-chat-dots"></i></span>
      <h3>It's quiet in here</h3>
      <p>Send the first message. A small start is enough.</p>
    </div>`;
  }

  let previous = null;
  let previousDate = null;
  const output = [];

  for (const message of filtered) {
    const date = new Date(message.createdAt);
    if (!previousDate || !isSameDay(previousDate, date)) {
      output.push(buildDateDivider(message.createdAt));
      previous = null;
      previousDate = date;
    }

    const grouped =
      Boolean(previous) &&
      !state.ui.searchQuery &&
      previous.authorId === message.authorId &&
      !message.replyToId &&
      !message.system &&
      !previous.system &&
      message.createdAt - previous.createdAt < GROUP_WINDOW_MS &&
      message.createdAt - previous.createdAt > 0;

    output.push(renderMessageRow(state, conversation, message, { grouped, messageMap }));
    previous = message;
  }

  return output.join("");
}

function renderConversationIntro(state, conversation) {
  if (conversation.kind === "channel") {
    const icon = conversation.channel.type === "announcement" ? "bi-megaphone" : "bi-hash";
    return `<div class="conversation-intro">
      <span class="conversation-intro__icon">${channelIconMarkup(conversation.channel)}</span>
      <h2>Welcome to ${icon === "bi-hash" ? "#" : ""}${escapeHtml(conversation.channel.name)}</h2>
      <p>${escapeHtml(conversation.channel.topic || "This is the beginning of the channel.")}</p>
      <span class="conversation-intro__meta"><i class="bi bi-calendar3"></i> Created ${new Date(conversation.channel.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
    </div>`;
  }

  const recipients = getDmRecipients(state, conversation.dm);
  const title = conversation.title;
  return `<div class="conversation-intro conversation-intro--dm">
    <div class="conversation-intro__avatar">${conversation.dm.type === "group" ? groupAvatarFromUsers(recipients, "xl") : avatarMarkup(recipients[0], { size: "xl" })}</div>
    <h2>${escapeHtml(title)}</h2>
    <p>${conversation.dm.type === "group" ? `This is the beginning of the group conversation with ${escapeHtml(recipients.map((user) => user.displayName).join(", "))}.` : `This is the beginning of your direct message history with ${escapeHtml(recipients[0]?.displayName ?? "this person")}.`}</p>
    <span class="conversation-intro__meta"><i class="bi bi-shield-check"></i> Messages are private to this conversation</span>
  </div>`;
}

export class ChatStage {
  constructor(store, realtime, voiceClient) {
    this.store = store;
    this.realtime = realtime;
    this.voiceClient = voiceClient;
    this.root = document.getElementById("main-stage");
    this.drafts = new Map();
    this.attachmentsByConversation = new Map();
    this.lastConversationId = null;
    this.lastTypingSentAt = 0;
    this.typingStopTimer = 0;
    this.forceNextBottom = false;
    this.ackTimers = new Map();
    this.ackTimeoutMs = 9_000;
    this.unsubscribeAck = this.realtime.on?.("message:ack", (payload = {}) => {
      const conversationId = payload.conversationId ?? payload.channelId ?? payload.dmId;
      const messageId = payload.messageId;
      if (!conversationId || !messageId) return;
      this.clearAckTimer(messageId);
      this.store.markMessageSettled(conversationId, messageId);
    });
    this.mount();
  }

  clearAckTimer(messageId) {
    const timer = this.ackTimers.get(messageId);
    if (timer) window.clearTimeout(timer);
    this.ackTimers.delete(messageId);
  }

  trackMessageAck(conversationId, messageId) {
    this.clearAckTimer(messageId);
    const timer = window.setTimeout(() => {
      this.ackTimers.delete(messageId);
      const message = this.store.findMessage(conversationId, messageId);
      if (message?.pending) {
        this.store.markMessageFailed(
          conversationId,
          messageId,
          "The gateway did not confirm delivery. Retry when the connection is back.",
        );
      }
    }, this.ackTimeoutMs);
    this.ackTimers.set(messageId, timer);
  }

  scrollElement() {
    return this.root.querySelector("#chat-scroll");
  }

  textarea() {
    return this.root.querySelector("#message-input");
  }

  mount() {
    this.root.addEventListener("submit", (event) => {
      const messageForm = event.target.closest("#message-form");
      if (messageForm) {
        event.preventDefault();
        this.handleSend();
        return;
      }
      const editForm = event.target.closest(".message-edit-form");
      if (editForm) {
        event.preventDefault();
        this.handleEditSave(editForm);
      }
    });

    this.root.addEventListener("input", (event) => {
      if (event.target.matches("#message-input")) {
        this.handleComposerInput(event.target);
        return;
      }
      if (event.target.matches(".message-edit-textarea")) {
        const form = event.target.closest(".message-edit-form");
        if (form) this.autoResize(event.target, 260);
      }
    });

    this.root.addEventListener("keydown", (event) => {
      if (event.target.matches("#message-input")) {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          this.handleSend();
        }
        if (event.key === "Escape") {
          this.store.clearReply();
        }
        return;
      }
      if (event.target.matches(".message-edit-textarea")) {
        if (event.key === "Escape") {
          event.preventDefault();
          this.store.clearEditingMessage();
        }
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          event.target.closest(".message-edit-form")?.requestSubmit();
        }
      }
    });

    this.root.addEventListener("change", (event) => {
      if (event.target.matches("#composer-file-input")) {
        this.handleFiles([...event.target.files]);
        event.target.value = "";
      }
    });

    this.root.addEventListener(
      "scroll",
      (event) => {
        if (!event.target.matches("#chat-scroll")) return;
        const button = this.root.querySelector("#scroll-bottom-button");
        if (!button) return;
        const distance =
          event.target.scrollHeight - event.target.scrollTop - event.target.clientHeight;
        button.classList.toggle("is-visible", distance > 220);
      },
      true,
    );
  }

  autoResize(textarea, maxHeight = 180) {
    textarea.style.height = "auto";
    // scrollHeight is 0 while the app shell is still hidden on first load.
    if (textarea.scrollHeight > 0) {
      textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`;
    }
  }

  handleComposerInput(textarea) {
    const conversation = getActiveConversation(this.store.state);
    if (!conversation) return;
    this.drafts.set(conversation.id, textarea.value);
    this.autoResize(textarea);
    this.updateSendButton();
    this.sendTypingSignal(textarea.value.trim().length > 0);
  }

  updateSendButton() {
    const textarea = this.textarea();
    const button = this.root.querySelector("[data-send-button]");
    if (!button || !textarea) return;
    const conversation = getActiveConversation(this.store.state);
    const hasAttachments = (this.attachmentsByConversation.get(conversation?.id) ?? []).length > 0;
    button.disabled = !textarea.value.trim() && !hasAttachments;
  }

  getAttachments(conversationId) {
    if (!this.attachmentsByConversation.has(conversationId)) {
      this.attachmentsByConversation.set(conversationId, []);
    }
    return this.attachmentsByConversation.get(conversationId);
  }

  handleFiles(files) {
    const conversation = getActiveConversation(this.store.state);
    if (!conversation) return;
    if (!this.store.canAttachFiles(conversation.id)) {
      this.store.deny(PERMISSIONS.attachFiles);
      return;
    }
    const existing = this.getAttachments(conversation.id);
    const remainingSlots = MAX_ATTACHMENTS - existing.length;
    if (remainingSlots <= 0) {
      this.store.addToast({
        title: "Attachment limit reached",
        message: `You can attach up to ${MAX_ATTACHMENTS} files at a time.`,
        type: "warning",
        icon: "bi-paperclip",
      });
      return;
    }

    for (const file of files.slice(0, remainingSlots)) {
      if (file.size > MAX_FILE_SIZE) {
        this.store.addToast({
          title: "File is too large",
          message: `${file.name} is ${formatBytes(file.size)}. The demo limit is 10 MB.`,
          type: "warning",
          icon: "bi-file-earmark-excel",
        });
        continue;
      }
      const type = getMediaType(file);
      existing.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type,
        name: file.name,
        size: file.size,
        url: URL.createObjectURL(file),
        alt: file.name,
        mimeType: file.type,
      });
    }
    this.renderAttachmentTray();
    this.updateSendButton();
  }

  renderAttachmentTray() {
    const conversation = getActiveConversation(this.store.state);
    const tray = this.root.querySelector("#composer-attachments");
    if (!tray || !conversation) return;
    const attachments = this.getAttachments(conversation.id);
    if (!attachments.length) {
      tray.innerHTML = "";
      tray.classList.remove("has-items");
      return;
    }
    tray.classList.add("has-items");
    tray.innerHTML = `
      <div class="attachment-tray__header"><span>${attachments.length} attachment${attachments.length === 1 ? "" : "s"}</span><small>Stored locally for this demo</small></div>
      <div class="attachment-tray__grid">
        ${attachments
          .map(
            (attachment) => `
              <div class="attachment-preview ${attachment.type === "image" ? "attachment-preview--image" : ""}">
                ${
                  attachment.type === "image"
                    ? `<img src="${escapeHtml(attachment.url)}" alt="${escapeHtml(attachment.name)}" />`
                    : `<span class="attachment-preview__file"><i class="bi ${attachment.type === "video" ? "bi-camera-video" : attachment.type === "audio" ? "bi-music-note-beamed" : "bi-file-earmark"}"></i></span>`
                }
                <span class="attachment-preview__copy">
                  <strong>${escapeHtml(attachment.name)}</strong>
                  <small>${formatBytes(attachment.size)}</small>
                </span>
                <button class="attachment-preview__remove" type="button" data-action="remove-attachment" data-attachment-id="${attachment.id}" aria-label="Remove ${escapeHtml(attachment.name)}"><i class="bi bi-x-lg"></i></button>
              </div>
            `,
          )
          .join("")}
      </div>
    `;
  }

  removeAttachment(attachmentId) {
    const conversation = getActiveConversation(this.store.state);
    if (!conversation) return;
    const existing = this.getAttachments(conversation.id);
    this.attachmentsByConversation.set(
      conversation.id,
      existing.filter((attachment) => attachment.id !== attachmentId),
    );
    this.renderAttachmentTray();
    this.updateSendButton();
  }

  render() {
    const state = this.store.state;
    const conversation = getActiveConversation(state);
    if (!conversation) {
      this.root.innerHTML = emptyStateMarkup({
        icon: "bi-chat-square-dots",
        title: "Pick a conversation",
        description: "Choose a channel or direct message to jump back in.",
      });
      return;
    }

    const changedConversation = this.lastConversationId !== conversation.id;
    if (changedConversation) {
      this.stopTypingSignal(this.lastConversationId);
      this.lastConversationId = conversation.id;
    }

    const replyMessage = state.ui.replyToId
      ? (state.data.messages[conversation.id] ?? []).find((message) => message.id === state.ui.replyToId)
      : null;
    const draft = this.drafts.get(conversation.id) ?? "";

    this.root.innerHTML = `
      <div class="chat-stage" data-conversation-id="${conversation.id}">
        <div class="chat-scroll" id="chat-scroll">
          <div id="chat-search-summary"></div>
          ${renderConversationIntro(state, conversation)}
          <div class="message-list" id="message-list">${buildMessagesHTML(state, conversation)}</div>
        </div>
        <button class="scroll-bottom-button" id="scroll-bottom-button" type="button" data-action="scroll-bottom" aria-label="Jump to present">
          <i class="bi bi-arrow-down"></i>
          <span>Jump to present</span>
        </button>
        <div class="typing-indicator" id="typing-indicator" aria-live="polite"></div>
        <div class="composer-area">
          <div id="composer-context">${this.renderComposerContext(replyMessage)}</div>
          <div class="composer-attachments" id="composer-attachments"></div>
          <form class="composer" id="message-form" autocomplete="off">
            <div class="composer-panel">
              <button class="composer-tool composer-tool--attach" type="button" data-action="attach-file" aria-label="Attach a file" data-tooltip="Attach a file">
                <i class="bi bi-plus-circle-fill"></i>
              </button>
              <input id="composer-file-input" type="file" multiple hidden />
              <textarea
                id="message-input"
                rows="1"
                maxlength="4000"
                placeholder="Message ${conversation.kind === "channel" ? `#${escapeHtml(conversation.channel.name)}` : escapeHtml(conversation.title)}"
                aria-label="Message input"
              >${escapeHtml(draft)}</textarea>
              <div class="composer-tools">
                <button class="composer-tool" type="button" data-action="open-emoji-picker" data-target="composer" aria-label="Add emoji" data-tooltip="Emoji">
                  <i class="bi bi-emoji-smile"></i>
                </button>
                <button class="composer-tool" type="button" data-action="show-markdown-help" aria-label="Markdown help" data-tooltip="Markdown help">
                  <i class="bi bi-markdown"></i>
                </button>
                <button class="composer-send" type="button" data-send-button data-action="send-message" aria-label="Send message" disabled>
                  <i class="bi bi-send-fill"></i>
                </button>
              </div>
            </div>
            <div class="composer-hint"><span><kbd>Enter</kbd> to send · <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line</span><span>Markdown is on</span></div>
          </form>
        </div>
      </div>
    `;

    this.renderAttachmentTray();
    this.updateComposerContext(replyMessage);
    this.renderTyping();
    this.updateSearchSummary();
    this.updateSendButton();

    requestAnimationFrame(() => {
      const textarea = this.textarea();
      if (textarea) {
        this.autoResize(textarea);
        if (changedConversation) {
          this.scrollToBottom(false);
        }
      }
    });
  }

  renderComposerContext(replyMessage) {
    if (!replyMessage) return "";
    const author = this.store.state.data.users[replyMessage.authorId];
    return `<div class="composer-reply">
      <span class="composer-reply__bar"></span>
      <i class="bi bi-reply-fill composer-reply__icon" aria-hidden="true"></i>
      <div class="composer-reply__copy">
        <strong>Replying to ${escapeHtml(author?.displayName ?? "message")}</strong>
        <span>${escapeHtml(truncate(stripMarkdown(replyMessage.content) || "Attachment", 110))}</span>
      </div>
      <button class="icon-button icon-button--xs" type="button" data-action="cancel-reply" aria-label="Cancel reply"><i class="bi bi-x-lg"></i></button>
    </div>`;
  }

  updateComposerContext(replyMessage = null) {
    const container = this.root.querySelector("#composer-context");
    if (!container) return;
    const state = this.store.state;
    const conversation = getActiveConversation(state);
    if (!conversation) return;
    const resolvedReply =
      replyMessage ??
      (state.ui.replyToId
        ? (state.data.messages[conversation.id] ?? []).find(
            (message) => message.id === state.ui.replyToId,
          )
        : null);
    container.innerHTML = this.renderComposerContext(resolvedReply);
  }

  renderMessages(meta = {}) {
    const state = this.store.state;
    const conversation = getActiveConversation(state);
    if (!conversation) return;
    const list = this.root.querySelector("#message-list");
    if (!list) {
      this.render();
      return;
    }
    const scroller = this.scrollElement();
    const wasNearBottom = scroller
      ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 180
      : true;

    list.innerHTML = buildMessagesHTML(state, conversation);
    this.updateSearchSummary();
    this.updateComposerContext();
    this.renderTyping();

    if (state.runtime.jumpingMessageId) {
      this.scrollToMessage(state.runtime.jumpingMessageId);
    } else if (meta.forceBottom || this.forceNextBottom || wasNearBottom || meta.source === "local-message") {
      this.forceNextBottom = false;
      requestAnimationFrame(() => this.scrollToBottom(true));
    }

    const editTextarea = this.root.querySelector(".message-edit-textarea");
    if (editTextarea) {
      editTextarea.focus();
      editTextarea.selectionStart = editTextarea.value.length;
      editTextarea.selectionEnd = editTextarea.value.length;
      this.autoResize(editTextarea, 260);
    }
  }

  updateSearchSummary() {
    const container = this.root.querySelector("#chat-search-summary");
    const state = this.store.state;
    const conversation = getActiveConversation(state);
    if (!container || !conversation) return;
    if (!state.ui.searchQuery) {
      container.innerHTML = "";
      return;
    }
    const messages = state.data.messages[conversation.id] ?? [];
    const results = getSearchMatches(messages, state.ui.searchQuery, state.data.users);
    container.innerHTML = `<div class="search-summary">
      <span><i class="bi bi-search"></i> ${results.length} result${results.length === 1 ? "" : "s"} for <strong>“${escapeHtml(state.ui.searchQuery)}”</strong></span>
      <button class="btn btn-sm btn-ghost" type="button" data-action="clear-search"><i class="bi bi-x-lg"></i> Clear</button>
    </div>`;
  }

  renderTyping() {
    const indicator = this.root.querySelector("#typing-indicator");
    if (!indicator) return;
    const conversation = getActiveConversation(this.store.state);
    if (!conversation) {
      indicator.innerHTML = "";
      return;
    }
    const users = this.store.getTypingUsers(conversation.id);
    indicator.innerHTML = users.length
      ? `<span class="typing-avatars">${users
          .slice(0, 3)
          .map((user) => avatarMarkup(user, { size: "xs", showStatus: false }))
          .join("")}</span><span class="typing-copy">${typingTextMarkup(users)}</span><span class="typing-dots" aria-hidden="true"><span></span><span></span><span></span></span>`
      : "";
    indicator.classList.toggle("is-active", users.length > 0);
  }

  handleSend() {
    const conversation = getActiveConversation(this.store.state);
    const textarea = this.textarea();
    if (!conversation || !textarea) return;
    const content = textarea.value.trim();
    const attachments = [...this.getAttachments(conversation.id)];
    if (!content && !attachments.length) return;

    this.forceNextBottom = true;
    const message = this.store.sendMessage({
      content,
      attachments,
      conversationId: conversation.id,
    });
    if (!message) return;

    const dispatched = this.realtime.send("message:send", {
      ...message,
      conversationId: conversation.id,
      channelId: conversation.kind === "channel" ? conversation.id : null,
      dmId: conversation.kind === "dm" ? conversation.id : null,
    });
    if (!dispatched) {
      this.store.markMessageFailed(
        conversation.id,
        message.id,
        "You are offline. Reconnect and retry to deliver this message.",
      );
    } else {
      this.trackMessageAck(conversation.id, message.id);
      this.realtime.subscribeConversation(conversation.id);
    }

    this.drafts.set(conversation.id, "");
    this.attachmentsByConversation.set(conversation.id, []);
    textarea.value = "";
    textarea.style.height = "auto";
    this.renderAttachmentTray();
    this.updateSendButton();
    this.stopTypingSignal(conversation.id);
    textarea.focus();
  }

  retryMessage(messageId) {
    const conversation = getActiveConversation(this.store.state);
    if (!conversation) return false;
    const message = this.store.findMessage(conversation.id, messageId);
    if (!message) return false;
    this.store.markMessagePending(conversation.id, messageId);
    const dispatched = this.realtime.send("message:send", {
      ...message,
      pending: true,
      failed: false,
      error: null,
      conversationId: conversation.id,
      channelId: conversation.kind === "channel" ? conversation.id : null,
      dmId: conversation.kind === "dm" ? conversation.id : null,
    });
    if (!dispatched) {
      this.store.markMessageFailed(
        conversation.id,
        messageId,
        "You are still offline. Reconnect before retrying.",
      );
      return false;
    }
    this.trackMessageAck(conversation.id, messageId);
    this.realtime.subscribeConversation(conversation.id);
    return true;
  }

  handleEditSave(form) {
    const messageId = form.dataset.messageId;
    const textarea = form.querySelector(".message-edit-textarea");
    const conversation = getActiveConversation(this.store.state);
    if (!conversation || !textarea) return;
    const content = textarea.value.trim();
    if (!content) {
      this.store.addToast({
        title: "Message cannot be empty",
        message: "Add some text before saving, or cancel the edit.",
        type: "warning",
        icon: "bi-exclamation-circle",
      });
      return;
    }
    const message = this.store.editMessage(conversation.id, messageId, content);
    if (message) {
      this.realtime.send("message:edit", {
        conversationId: conversation.id,
        messageId,
        content,
        userId: this.store.state.data.currentUserId,
      });
    }
  }

  sendTypingSignal(isTyping) {
    const conversation = getActiveConversation(this.store.state);
    if (!conversation) return;
    const now = Date.now();
    if (isTyping) {
      if (now - this.lastTypingSentAt > 1_800) {
        this.lastTypingSentAt = now;
        this.realtime.send("typing:start", {
          ...conversationPayload(conversation.id),
          userId: this.store.state.data.currentUserId,
        });
      }
      window.clearTimeout(this.typingStopTimer);
      this.typingStopTimer = window.setTimeout(() => this.stopTypingSignal(), 2_400);
    } else {
      this.stopTypingSignal();
    }
  }

  stopTypingSignal(conversationId = null) {
    window.clearTimeout(this.typingStopTimer);
    this.typingStopTimer = 0;
    this.lastTypingSentAt = 0;
    const targetId = conversationId ?? getActiveConversation(this.store.state)?.id;
    if (!targetId) return;
    const conversation = resolveConversation(this.store.state, targetId);
    if (!conversation) return;
    this.realtime.send("typing:stop", {
      ...conversationPayload(conversation.id),
      userId: this.store.state.data.currentUserId,
    });
  }

  insertEmoji(emoji) {
    const textarea = this.textarea();
    if (!textarea) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    textarea.setRangeText(emoji, start, end, "end");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.focus();
  }

  insertSnippet(snippet) {
    const textarea = this.textarea();
    if (!textarea) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    textarea.setRangeText(snippet, start, end, "end");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.focus();
  }

  focusComposer() {
    const textarea = this.textarea();
    if (!textarea) return;
    textarea.focus();
    textarea.selectionStart = textarea.value.length;
    textarea.selectionEnd = textarea.value.length;
  }

  scrollToBottom(smooth = true) {
    const scroller = this.scrollElement();
    if (!scroller) return;
    scroller.scrollTo({
      top: scroller.scrollHeight,
      behavior: smooth && !this.store.state.ui.reducedMotion ? "smooth" : "auto",
    });
  }

  scrollToMessage(messageId) {
    const message = this.root.querySelector(`#message-${CSS.escape(messageId)}`);
    if (!message) return;
    message.scrollIntoView({
      behavior: this.store.state.ui.reducedMotion ? "auto" : "smooth",
      block: "center",
    });
    message.focus({ preventScroll: true });
    message.classList.add("is-jumping");
    window.setTimeout(() => message.classList.remove("is-jumping"), 2200);
  }
}
