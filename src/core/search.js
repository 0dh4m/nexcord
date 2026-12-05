/**
 * Message search with a small, predictable operator grammar.
 *
 * Supported operators:
 *   from:@handle      author username or display name
 *   has:link|file|image|video|audio|attachment
 *   pinned:true
 *   before:YYYY-MM-DD
 *   after:YYYY-MM-DD
 *   mentions:me
 *
 * Plain terms and quoted phrases are combined with AND semantics. Unknown
 * operators are treated as text so search never fails on user input.
 */

const OPERATOR = /^(from|has|pinned|before|after|mentions):(.+)$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function tokenize(query) {
  const tokens = [];
  const pattern = /"([^"]+)"|(\S+)/g;
  let match = pattern.exec(query);
  while (match) {
    tokens.push((match[1] ?? match[2] ?? "").trim());
    match = pattern.exec(query);
  }
  return tokens.filter(Boolean);
}

function parseDate(value) {
  if (!DATE_ONLY.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00`);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function parseSearchQuery(rawQuery = "") {
  const query = String(rawQuery ?? "").trim();
  const terms = [];
  const filters = {
    authors: [],
    has: [],
    pinned: null,
    before: null,
    after: null,
    mentionsMe: false,
  };

  for (const token of tokenize(query)) {
    const operator = token.match(OPERATOR);
    if (!operator) {
      terms.push(token.toLowerCase());
      continue;
    }
    const key = operator[1].toLowerCase();
    const value = operator[2].trim();
    if (key === "from") {
      filters.authors.push(value.replace(/^@/, "").toLowerCase());
    } else if (key === "has") {
      const type = value.toLowerCase();
      if (["link", "file", "image", "video", "audio", "attachment"].includes(type)) {
        filters.has.push(type);
      } else {
        terms.push(token.toLowerCase());
      }
    } else if (key === "pinned") {
      filters.pinned = value.toLowerCase() === "true";
    } else if (key === "before" || key === "after") {
      const timestamp = parseDate(value);
      if (timestamp !== null) filters[key] = timestamp;
      else terms.push(token.toLowerCase());
    } else if (key === "mentions") {
      if (value.toLowerCase() === "me") filters.mentionsMe = true;
      else terms.push(token.toLowerCase());
    }
  }

  return { query, terms, filters };
}

function attachmentMatches(attachment, type) {
  if (type === "attachment") return true;
  return attachment?.type === type;
}

function authorMatches(author, authors) {
  if (!authors.length) return true;
  if (!author) return false;
  const handles = [author.username, author.displayName]
    .filter(Boolean)
    .map((value) => value.toLowerCase());
  return authors.some((needle) =>
    handles.some((handle) => handle === needle || handle.includes(needle)),
  );
}

function termMatches(message, terms, author) {
  if (!terms.length) return true;
  const haystack = [
    message?.content ?? "",
    ...(Array.isArray(message?.attachments) ? message.attachments : []).map(
      (attachment) => attachment?.name ?? "",
    ),
    author?.username ?? "",
    author?.displayName ?? "",
  ]
    .join("\n")
    .toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

function hasLink(message) {
  return /(?:https?:\/\/|www\.)/i.test(message?.content ?? "");
}

function mentionsCurrentUser(message, currentUser) {
  if (!currentUser) return false;
  const handles = [currentUser.username, currentUser.displayName].filter(Boolean);
  return handles.some((handle) =>
    new RegExp(`@${String(handle).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(
      message?.content ?? "",
    ),
  );
}

export function messageMatchesQuery(message, parsed, context = {}) {
  if (!message || !parsed) return true;
  const { terms, filters } = parsed;
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];
  const author = context.users?.[message.authorId] ?? null;

  if (!termMatches(message, terms, author)) return false;
  if (!authorMatches(author, filters.authors)) return false;
  if (filters.pinned !== null && Boolean(message.pinned) !== filters.pinned) return false;
  if (filters.before !== null && Number(message.createdAt) >= filters.before) return false;
  if (filters.after !== null && Number(message.createdAt) < filters.after) return false;
  if (filters.mentionsMe && !mentionsCurrentUser(message, context.currentUser)) return false;

  for (const type of filters.has) {
    if (type === "link") {
      if (!hasLink(message)) return false;
    } else if (!attachments.some((attachment) => attachmentMatches(attachment, type))) {
      return false;
    }
  }

  return true;
}

export function searchMessages(messages, rawQuery, context = {}) {
  const parsed = parseSearchQuery(rawQuery);
  if (!parsed.query) return { matches: [...messages], parsed, active: false };
  return {
    matches: messages.filter((message) => messageMatchesQuery(message, parsed, context)),
    parsed,
    active: true,
  };
}

export function describeSearchQuery(parsed) {
  if (!parsed?.query) return "";
  const parts = [];
  if (parsed.terms.length) parts.push(parsed.terms.join(" "));
  if (parsed.filters.authors.length) parts.push(`from ${parsed.filters.authors.join(", ")}`);
  if (parsed.filters.has.length) parts.push(`has ${parsed.filters.has.join(", ")}`);
  if (parsed.filters.pinned !== null) parts.push(parsed.filters.pinned ? "pinned" : "unpinned");
  if (parsed.filters.mentionsMe) parts.push("mentions me");
  if (parsed.filters.before) parts.push(`before ${new Date(parsed.filters.before).toLocaleDateString()}`);
  if (parsed.filters.after) parts.push(`after ${new Date(parsed.filters.after).toLocaleDateString()}`);
  return parts.join(" · ");
}
