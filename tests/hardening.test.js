import test from "node:test";
import assert from "node:assert/strict";

globalThis.window = {
  innerWidth: 1440,
  setTimeout: () => 0,
  clearTimeout: () => {},
  matchMedia: () => ({ matches: false }),
};

const { Store } = await import("../src/core/store.js");
const {
  LIMITS,
  normalizeHexColor,
  normalizeReactionSnapshot,
  sanitizeAttachment,
  sanitizeMediaUrl,
} = await import("../src/core/validation.js");
const {
  PERMISSIONS,
  canManageMember,
  canManageRole,
  getMemberPermissions,
  hasPermission,
  permissionDeniedMessage,
} = await import("../src/core/permissions.js");
const { parseSearchQuery, searchMessages } = await import("../src/core/search.js");

function createStore() {
  return new Store();
}

test("color values are normalized and never accept CSS injection", () => {
  assert.equal(normalizeHexColor("#ABCDEF"), "#abcdef");
  assert.equal(normalizeHexColor("#abc"), "#aabbcc");
  assert.equal(normalizeHexColor("red;background:url(evil)", "#123456"), "#123456");
  assert.equal(normalizeHexColor(null, "#000000"), "#000000");
});

test("media URLs allow same-origin assets but reject script and protocol-relative URLs", () => {
  assert.equal(sanitizeMediaUrl("/media/moodboard.svg"), "/media/moodboard.svg");
  assert.equal(sanitizeMediaUrl("https://cdn.example.com/a.png"), "https://cdn.example.com/a.png");
  assert.equal(sanitizeMediaUrl("javascript:alert(1)"), "");
  assert.equal(sanitizeMediaUrl("data:text/html;base64,PHNjcmlwdD4="), "");
  assert.equal(sanitizeMediaUrl("//evil.example/a.png"), "");
  assert.equal(
    sanitizeMediaUrl("data:image/png;base64,AAAA", { allowDataImage: true }),
    "data:image/png;base64,AAAA",
  );
});

test("attachments are sanitized, capped, and marked unavailable when unsafe", () => {
  const safe = sanitizeAttachment({
    id: "att-safe",
    type: "image",
    name: "  Moodboard  ",
    url: "/media/moodboard.svg",
    size: 999_999_999,
  });
  assert.equal(safe.name, "Moodboard");
  assert.equal(safe.url, "/media/moodboard.svg");
  assert.equal(safe.unavailable, false);
  assert.ok(safe.size <= LIMITS.attachmentSize);

  const unsafe = sanitizeAttachment({
    id: "att-unsafe",
    type: "file",
    name: "payload",
    url: "javascript:alert(1)",
  });
  assert.equal(unsafe.url, "");
  assert.equal(unsafe.unavailable, true);
});

test("reaction snapshots merge duplicates and drop malformed entries", () => {
  const reactions = normalizeReactionSnapshot([
    { emoji: "✨", userIds: ["u-aria", "u-maya", "u-aria"] },
    { emoji: "", userIds: ["u-sam"] },
    { emoji: "🔥", userIds: [42, "u-sam"] },
    "not-an-object",
  ]);
  assert.deepEqual(reactions, [
    { emoji: "✨", userIds: ["u-aria", "u-maya"] },
    { emoji: "🔥", userIds: ["u-sam"] },
  ]);
});

test("search operators filter by author, attachment type, and date", () => {
  const messages = [
    {
      id: "m-1",
      authorId: "u-maya",
      content: "The roadmap is ready",
      createdAt: Date.now(),
      attachments: [{ type: "file", name: "Roadmap.pdf" }],
      pinned: true,
    },
    {
      id: "m-2",
      authorId: "u-sam",
      content: "No files attached here",
      createdAt: Date.now() - 86_400_000,
      attachments: [],
      pinned: false,
    },
  ];
  const context = {
    users: {
      "u-maya": { id: "u-maya", username: "mayac", displayName: "Maya Chen" },
      "u-sam": { id: "u-sam", username: "samw", displayName: "Sam Wolfe" },
    },
  };

  assert.deepEqual(
    searchMessages(messages, "from:maya", context).matches.map((message) => message.id),
    ["m-1"],
  );
  assert.deepEqual(
    searchMessages(messages, "has:file roadmap", context).matches.map((message) => message.id),
    ["m-1"],
  );
  assert.deepEqual(
    searchMessages(messages, "pinned:true", context).matches.map((message) => message.id),
    ["m-1"],
  );
  assert.deepEqual(
    searchMessages(messages, "from:nobody", context).matches.map((message) => message.id),
    [],
  );
  assert.equal(parseSearchQuery('"exact phrase" has:image').terms[0], "exact phrase");
});

test("permissions follow role hierarchy and the owner override", () => {
  const store = createStore();
  const server = store.getServer();

  assert.equal(hasPermission(server, server.ownerId, PERMISSIONS.administrator), true);
  assert.ok(getMemberPermissions(server, server.ownerId).size >= 2);

  assert.equal(hasPermission(server, "u-sam", PERMISSIONS.manageServer), false);
  assert.equal(hasPermission(server, "u-jordan", PERMISSIONS.manageMessages), true);

  const protectedRole = server.roles.find((role) => role.id === "role-admin");
  assert.equal(canManageRole(server, server.ownerId, protectedRole), false);

  const adminRole = server.roles.find((role) => role.id === "role-admin");
  assert.equal(canManageRole(server, "u-maya", adminRole), false);
  assert.equal(canManageMember(server, "u-maya", server.ownerId), false);
  assert.equal(canManageMember(server, "u-maya", "u-sam"), true);
  assert.equal(store.canManageMember("s-neon", "u-maya", "u-sam"), false);
  assert.equal(store.canOpenServerSettings("s-neon", "u-maya"), true);
  assert.equal(store.canOpenServerSettings("s-neon", "u-sam"), false);
  assert.match(permissionDeniedMessage(PERMISSIONS.manageMessages), /Manage messages/);
});

test("store rejects moderation actions without permission", () => {
  const store = createStore();
  const message = store.receiveMessage({
    id: "m-permission-check",
    authorId: "u-maya",
    channelId: "c-general",
    content: "A message from Maya.",
    createdAt: Date.now(),
  }).message;

  store.state.data.currentUserId = "u-sam";
  assert.equal(store.canManageMessages("c-general"), false);
  assert.equal(store.deleteMessage("c-general", message.id), false);
  assert.ok(store.findMessage("c-general", message.id));
  assert.equal(store.togglePin("c-general", message.id), false);
  assert.equal(Boolean(store.findMessage("c-general", message.id).pinned), false);

  store.state.data.currentUserId = store.getServer().ownerId;
  assert.equal(store.deleteMessage("c-general", message.id), true);
  assert.equal(store.findMessage("c-general", message.id), null);
});

test("optimistic messages settle, fail, and can be retried", () => {
  const store = createStore();
  const message = store.sendMessage({ content: "Delivery check", conversationId: "c-general" });
  assert.equal(message.pending, true);
  assert.equal(message.failed, false);

  assert.equal(store.markMessageFailed("c-general", message.id, "Gateway offline"), true);
  const failed = store.findMessage("c-general", message.id);
  assert.equal(failed.pending, false);
  assert.equal(failed.failed, true);
  assert.equal(failed.error, "Gateway offline");

  assert.equal(store.markMessagePending("c-general", message.id), true);
  const retried = store.findMessage("c-general", message.id);
  assert.equal(retried.pending, true);
  assert.equal(retried.failed, false);
  assert.equal(retried.error, null);

  store.markMessageSettled("c-general", message.id);
  const settled = store.findMessage("c-general", message.id);
  assert.equal(settled.pending, false);
  assert.equal(settled.failed, false);
});

test("malformed remote messages are ignored or normalized safely", () => {
  const store = createStore();
  const before = store.state.data.messages["c-general"].length;
  assert.equal(store.receiveMessage({ id: "", authorId: "u-maya" }), null);
  assert.equal(store.receiveMessage({ id: "m-bad", authorId: "" }), null);
  assert.equal(store.state.data.messages["c-general"].length, before);

  const received = store.receiveMessage({
    id: "m-hostile",
    authorId: "u-maya",
    channelId: "c-general",
    content: "  hostile payload  ",
    createdAt: "not-a-date",
    attachments: [{ type: "image", name: "x", url: "javascript:alert(1)" }],
    reactions: "not-an-array",
  }).message;
  assert.equal(received.content, "hostile payload");
  assert.ok(Number.isFinite(received.createdAt));
  assert.deepEqual(received.reactions, []);
  assert.equal(received.attachments[0].url, "");
});
