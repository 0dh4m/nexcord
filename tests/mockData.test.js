import test from "node:test";
import assert from "node:assert/strict";

import {
  activeSpeakerNames,
  createAccountWorkspace,
  createInitialData,
  dms,
  exploreServers,
  friendState,
  messageRequests,
  messages,
  servers,
  users,
} from "../src/core/mockData.js";

test("every seeded message points at a real author and conversation", () => {
  const channelIds = new Set(servers.flatMap((server) => server.channels.map((channel) => channel.id)));
  const dmIds = new Set(dms.map((dm) => dm.id));

  for (const [conversationId, entries] of Object.entries(messages)) {
    assert.ok(
      channelIds.has(conversationId) || dmIds.has(conversationId),
      `Unknown conversation: ${conversationId}`,
    );
    assert.ok(entries.length > 0, `Conversation ${conversationId} has no messages`);

    for (const message of entries) {
      assert.ok(users[message.authorId], `Unknown author ${message.authorId} in ${conversationId}`);
      assert.equal(typeof message.content, "string");
      assert.ok(Number.isFinite(message.createdAt));
      assert.ok(Array.isArray(message.attachments));
      assert.ok(Array.isArray(message.reactions));

      for (const reaction of message.reactions) {
        assert.equal(typeof reaction.emoji, "string");
        for (const userId of reaction.userIds) {
          assert.ok(users[userId], `Unknown reaction author ${userId}`);
        }
      }

      for (const attachment of message.attachments) {
        assert.ok(attachment.name, "Attachments need a name");
        assert.ok(attachment.url, "Attachments need a url");
        assert.ok(["image", "video", "audio", "file"].includes(attachment.type));
      }
    }
  }
});

test("message ids are unique within each conversation", () => {
  for (const [conversationId, entries] of Object.entries(messages)) {
    const ids = entries.map((message) => message.id);
    assert.equal(new Set(ids).size, ids.length, `Duplicate message id in ${conversationId}`);
  }
});

test("server channels, members, and roles are internally consistent", () => {
  const channelIds = new Set();
  for (const server of servers) {
    assert.ok(users[server.ownerId], `Unknown owner for ${server.name}`);
    const categoryIds = new Set(server.categories.map((category) => category.id));
    for (const channel of server.channels) {
      assert.ok(!channelIds.has(channel.id), `Duplicate channel id: ${channel.id}`);
      channelIds.add(channel.id);
      assert.ok(["text", "announcement", "voice", "stage", "forum"].includes(channel.type));
      assert.ok(channel.name);
      assert.ok(categoryIds.has(channel.categoryId), `Unknown category for ${channel.name}`);
    }
    for (const category of server.categories) {
      assert.ok(category.name);
      assert.ok(
        server.channels.some((channel) => channel.categoryId === category.id),
        `Category ${category.name} has no channels`,
      );
    }
    for (const member of server.members) {
      assert.ok(users[member.userId], `Unknown member ${member.userId}`);
      for (const roleId of member.roleIds) {
        assert.ok(
          server.roles.some((role) => role.id === roleId),
          `Unknown role ${roleId} on ${server.name}`,
        );
      }
    }
  }
});

test("direct messages and friend state reference real users", () => {
  for (const dm of dms) {
    assert.ok(["dm", "group"].includes(dm.type));
    assert.ok(dm.userIds.length >= 2);
    for (const userId of dm.userIds) {
      assert.ok(users[userId], `Unknown DM participant ${userId}`);
    }
  }

  for (const userId of friendState.friends) {
    assert.ok(users[userId], `Unknown friend ${userId}`);
  }
  for (const request of [...friendState.incoming, ...friendState.outgoing]) {
    assert.ok(users[request.userId], `Unknown request user ${request.userId}`);
  }
  for (const request of messageRequests) {
    assert.ok(users[request.userId], `Unknown message request user ${request.userId}`);
  }
});

test("explore servers and active speakers are valid display data", () => {
  for (const server of exploreServers) {
    assert.ok(server.name);
    assert.ok(server.description);
    assert.ok(server.tags.length > 0);
  }
  assert.ok(activeSpeakerNames.length >= 3);
  for (const name of activeSpeakerNames) {
    assert.equal(typeof name, "string");
    assert.ok(name.trim().length > 0);
  }
});

test("createInitialData returns an isolated deep clone", () => {
  const first = createInitialData();
  const second = createInitialData();
  first.data ??= first;
  first.servers[0].name = "Mutated";
  assert.notEqual(second.servers[0].name, "Mutated");
  assert.equal(second.meta.applicationName, "NexCord");
  assert.equal(second.currentUserId, "u-aria");
});

test("a new account starts in its own clean workspace", () => {
  const account = {
    id: "u-1a2b3c4d",
    username: "noraq",
    displayName: "Nora Quinn",
    email: "nora@example.com",
    createdAt: Date.now(),
  };
  const workspace = createAccountWorkspace(account);

  assert.equal(workspace.currentUserId, account.id);
  assert.deepEqual(Object.keys(workspace.users), [account.id]);
  assert.equal(workspace.servers.length, 1);
  assert.equal(workspace.servers[0].ownerId, account.id);
  assert.deepEqual(
    workspace.servers[0].members.map((member) => member.userId),
    [account.id],
  );
  assert.equal(workspace.dms.length, 0);
  assert.equal(workspace.friends.friends.length, 0);

  const channelIds = new Set(
    workspace.servers[0].channels
      .filter((channel) => channel.type === "text")
      .map((channel) => channel.id),
  );
  for (const channelId of channelIds) {
    assert.ok(workspace.messages[channelId], `Missing message bucket for ${channelId}`);
    assert.equal(workspace.messages[channelId].length, 0);
  }

  const roleIds = new Set(workspace.servers[0].roles.map((role) => role.id));
  for (const roleId of workspace.servers[0].members[0].roleIds) {
    assert.ok(roleIds.has(roleId), `Member references unknown role ${roleId}`);
  }
});
