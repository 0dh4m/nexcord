import test from "node:test";
import assert from "node:assert/strict";

// The store touches browser timing APIs for toasts and optimistic message
// settlement. Tests replace them with inert stubs so state transitions stay
// deterministic and the process exits immediately.
globalThis.window = {
  innerWidth: 1440,
  setTimeout: () => 0,
  clearTimeout: () => {},
  matchMedia: () => ({ matches: false }),
};

const { Store, getSearchMatches } = await import("../src/core/store.js");

function createStore() {
  return new Store();
}

function seedMessage(store, overrides = {}) {
  return store.receiveMessage({
    id: `m-test-${Math.random().toString(36).slice(2, 10)}`,
    authorId: "u-sam",
    channelId: "c-general",
    content: "Hello from the test suite.",
    createdAt: Date.now(),
    ...overrides,
  }).message;
}

test("initial state resolves a readable server conversation", () => {
  const store = createStore();
  assert.equal(store.state.data.meta.applicationName, "NexCord");
  assert.ok(store.getServer());
  assert.ok(store.getChannel());
  assert.equal(store.getActiveConversationId(), "c-rules");
  assert.equal(store.getCurrentUser().id, store.state.data.currentUserId);
});

test("receiveMessage appends, normalizes, and ignores malformed payloads", () => {
  const store = createStore();
  const before = store.state.data.messages["c-rules"].length;
  const received = seedMessage(store, { channelId: "c-rules", content: "  quietly confirmed  " });
  assert.ok(received);
  assert.equal(store.state.data.messages["c-rules"].length, before + 1);
  assert.equal(received.pending, false);
  assert.equal(store.receiveMessage({ id: "missing-author", channelId: "c-general" }), null);
  assert.equal(store.receiveMessage({ id: "no-conversation", authorId: "u-sam" }), null);
});

test("duplicate message ids update in place instead of duplicating", () => {
  const store = createStore();
  const first = seedMessage(store, { id: "m-duplicate", content: "first" });
  const before = store.state.data.messages["c-general"].length;
  const second = seedMessage(store, { id: "m-duplicate", content: "second" });
  assert.equal(store.state.data.messages["c-general"].length, before);
  assert.equal(first.id, second.id);
  assert.equal(
    store.state.data.messages["c-general"].find((message) => message.id === "m-duplicate").content,
    "second",
  );
});

test("messages in inactive channels raise unread counts and selecting clears them", () => {
  const store = createStore();
  store.receiveMessage({
    id: "m-unread-1",
    authorId: "u-maya",
    channelId: "c-general",
    content: "A new note for the channel.",
    createdAt: Date.now(),
  });
  const channel = store.getChannel("c-general");
  assert.ok(channel.unread >= 1);

  store.selectChannel("c-general");
  assert.equal(store.getActiveConversationId(), "c-general");
  assert.equal(store.getChannel("c-general").unread, 0);
  assert.equal(store.state.ui.sidebarOpen, false);
});

test("editing, remote edits, and deletes mutate the target message", () => {
  const store = createStore();
  const message = seedMessage(store, { authorId: store.state.data.currentUserId });
  const edited = store.editMessage("c-general", message.id, "  revised copy  ");
  assert.equal(edited.content, "revised copy");
  assert.ok(edited.editedAt);

  store.receiveEdit("c-general", message.id, "remote revision");
  assert.equal(
    store.findMessage("c-general", message.id).content,
    "remote revision",
  );

  assert.equal(store.deleteMessage("c-general", message.id), true);
  assert.equal(store.findMessage("c-general", message.id), null);
  assert.equal(store.deleteMessage("c-general", message.id), false);
});

test("reactions toggle on and off and support full snapshots", () => {
  const store = createStore();
  const message = seedMessage(store, { reactions: [] });

  const added = store.toggleReaction("c-general", message.id, "✨");
  assert.deepEqual(added, {
    emoji: "✨",
    added: true,
    messageId: message.id,
    conversationId: "c-general",
  });
  assert.deepEqual(store.findMessage("c-general", message.id).reactions, [
    { emoji: "✨", userIds: [store.state.data.currentUserId] },
  ]);

  const removed = store.toggleReaction("c-general", message.id, "✨");
  assert.equal(removed.added, false);
  assert.deepEqual(store.findMessage("c-general", message.id).reactions, []);

  store.receiveReactions("c-general", message.id, [
    { emoji: "🎧", userIds: ["u-maya", "u-sam", "u-maya"] },
    { emoji: "", userIds: ["u-sam"] },
  ]);
  assert.deepEqual(store.findMessage("c-general", message.id).reactions, [
    { emoji: "🎧", userIds: ["u-maya", "u-sam"] },
  ]);

  store.receiveReactions("c-general", message.id, []);
  assert.deepEqual(store.findMessage("c-general", message.id).reactions, []);
});

test("pins toggle locally and accept remote pin events", () => {
  const store = createStore();
  const message = seedMessage(store);

  assert.equal(store.togglePin("c-general", message.id), true);
  assert.equal(store.findMessage("c-general", message.id).pinned, true);
  assert.equal(store.togglePin("c-general", message.id), false);

  store.receivePin("c-general", message.id, true);
  assert.equal(store.findMessage("c-general", message.id).pinned, true);
});

test("typing state ignores the current user and expires", () => {
  const store = createStore();
  store.setTypingUser("c-general", store.state.data.currentUserId, true);
  assert.deepEqual(store.getTypingUsers("c-general"), []);

  store.setTypingUser("c-general", "u-maya", true);
  assert.deepEqual(
    store.getTypingUsers("c-general").map((user) => user.id),
    ["u-maya"],
  );

  store.clearTypingUser("c-general", "u-maya");
  assert.deepEqual(store.getTypingUsers("c-general"), []);
});

test("search matches content, author, and attachments case-insensitively", () => {
  const store = createStore();
  const message = seedMessage(store, {
    content: "The quarterly roadmap is ready.",
    attachments: [{ name: "Roadmap.pdf", type: "file", url: "/media/roadmap.pdf" }],
  });
  const messages = store.state.data.messages["c-general"];

  assert.deepEqual(getSearchMatches(messages, "ROADMAP", store.state.data.users), [message]);
  assert.ok(getSearchMatches(messages, "quarterly", store.state.data.users).includes(message));
  assert.ok(getSearchMatches(messages, "maya", store.state.data.users).some((entry) => entry.authorId === "u-maya"));
  assert.deepEqual(getSearchMatches(messages, "no-such-term", store.state.data.users), []);
});

test("theme and appearance preferences stay within allowed values", () => {
  const store = createStore();
  store.setTheme("nebula");
  store.setTheme("not-a-theme");
  assert.equal(store.state.ui.theme, "nebula");

  store.setAccent("teal");
  store.setAccent("not-an-accent");
  assert.equal(store.state.ui.accent, "teal");

  store.setFontScale(110);
  store.setFontScale(5);
  assert.equal(store.state.ui.fontScale, 110);
});
