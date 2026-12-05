import { escapeHtml, escapeRegExp, getInitials } from "./utils.js";

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

function sanitizeUrl(value = "") {
  const decoded = value.replace(/&amp;/g, "&");
  return SAFE_URL.test(decoded) ? escapeHtml(decoded) : "#";
}

function renderInline(rawText, context = {}) {
  const inlineCode = [];
  const links = [];
  let text = escapeHtml(rawText);

  text = text.replace(/`([^`\n]+)`/g, (_match, code) => {
    const index = inlineCode.push(`<code class="inline-code">${code}</code>`) - 1;
    return `\u0000INLINE${index}\u0000`;
  });

  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label, url) => {
    const index =
      links.push(
        `<a class="message-link" href="${sanitizeUrl(url)}" target="_blank" rel="noreferrer noopener">${label}</a>`,
      ) - 1;
    return `\u0000LINK${index}\u0000`;
  });

  text = text.replace(
    /(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?])/g,
    (_match, prefix, url) => {
      const index =
        links.push(
          `<a class="message-link" href="${sanitizeUrl(url)}" target="_blank" rel="noreferrer noopener">${url}</a>`,
        ) - 1;
      return `${prefix}\u0000LINK${index}\u0000`;
    },
  );

  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?])/g, "$1<em>$2</em>");
  text = text.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?])/g, "$1<em>$2</em>");

  text = text.replace(/@everyone\b/g, '<span class="mention mention--everyone">@everyone</span>');
  text = text.replace(/@here\b/g, '<span class="mention mention--everyone">@here</span>');

  if (context.users) {
    const knownHandles = Object.values(context.users)
      .map((user) => user.username)
      .sort((first, second) => second.length - first.length);
    if (knownHandles.length) {
      const mentionRegex = new RegExp(`@(${knownHandles.map(escapeRegExp).join("|")})\\b`, "gi");
      text = text.replace(mentionRegex, (match, handle) => {
        const user = Object.values(context.users).find(
          (candidate) => candidate.username.toLowerCase() === handle.toLowerCase(),
        );
        const currentUser = context.users[context.currentUserId];
        const isSelf = user && currentUser && user.id === currentUser.id;
        return `<span class="mention${isSelf ? " mention--self" : ""}" data-action="open-profile" data-user-id="${escapeHtml(user?.id ?? "")}" role="button" tabindex="0">@${escapeHtml(user?.displayName ?? handle)}</span>`;
      });
    }
  }

  if (context.channels) {
    const channelNames = context.channels.map((channel) => escapeRegExp(channel.name)).join("|");
    if (channelNames) {
      const channelRegex = new RegExp(`(^|\\s)#(${channelNames})\\b`, "gi");
      text = text.replace(channelRegex, (_match, prefix, name) => {
        const channel = context.channels.find(
          (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
        );
        return `${prefix}<span class="channel-ref" data-action="select-channel" data-channel-id="${escapeHtml(channel?.id ?? "")}" role="button" tabindex="0">#${escapeHtml(name)}</span>`;
      });
    }
  }

  text = text.replace(/\u0000INLINE(\d+)\u0000/g, (_match, index) => inlineCode[Number(index)]);
  text = text.replace(/\u0000LINK(\d+)\u0000/g, (_match, index) => links[Number(index)]);
  return text;
}

function renderTextBlock(text, context) {
  const lines = text.split("\n");
  const output = [];
  let quoteLines = [];

  function flushQuote() {
    if (!quoteLines.length) return;
    output.push(`<blockquote class="message-quote">${quoteLines.join("<br>")}</blockquote>`);
    quoteLines = [];
  }

  for (const line of lines) {
    if (/^>\s?/.test(line)) {
      quoteLines.push(renderInline(line.replace(/^>\s?/, ""), context));
      continue;
    }
    flushQuote();
    output.push(renderInline(line, context));
  }
  flushQuote();

  return output.join("<br>");
}

export function renderMarkdown(rawContent = "", context = {}) {
  const normalized = String(rawContent).replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";

  const segments = [];
  const fenceRegex = /```([a-zA-Z0-9_+#.-]*)\n?([\s\S]*?)```/g;
  let cursor = 0;
  let match = fenceRegex.exec(normalized);

  while (match) {
    if (match.index > cursor) {
      segments.push({ type: "text", value: normalized.slice(cursor, match.index) });
    }
    segments.push({ type: "code", language: match[1] || "text", value: match[2].replace(/\n$/, "") });
    cursor = fenceRegex.lastIndex;
    match = fenceRegex.exec(normalized);
  }

  if (cursor < normalized.length) {
    segments.push({ type: "text", value: normalized.slice(cursor) });
  }

  return segments
    .map((segment) => {
      if (segment.type === "code") {
        const encoded = encodeURIComponent(segment.value);
        return `<div class="code-block"><div class="code-block__header"><span>${escapeHtml(segment.language)}</span><button class="code-block__copy" type="button" data-action="copy-code" data-code="${encoded}" aria-label="Copy code"><i class="bi bi-copy" aria-hidden="true"></i><span>Copy</span></button></div><pre><code>${escapeHtml(segment.value)}</code></pre></div>`;
      }
      return renderTextBlock(segment.value, context);
    })
    .join("");
}

export function renderMarkdownPreview(value = "", maxLength = 120) {
  const withoutCode = String(value)
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/[*_~>`#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return withoutCode.length > maxLength ? `${withoutCode.slice(0, maxLength - 1)}…` : withoutCode;
}

export function isEmojiOnly(value = "") {
  const stripped = value.replace(/\s/g, "");
  if (!stripped) return false;
  return /^(\p{Extended_Pictographic}|\p{Emoji_Component})+$/u.test(stripped);
}

export function getMemberLabel(user) {
  return user ? `${user.displayName} (${getInitials(user.displayName)})` : "Unknown member";
}
