import test from "node:test";
import assert from "node:assert/strict";

import {
  getMemberLabel,
  isEmojiOnly,
  renderMarkdown,
  renderMarkdownPreview,
} from "../src/core/markdown.js";

const users = {
  "u-aria": {
    id: "u-aria",
    displayName: "Aria Vale",
    username: "aria",
  },
  "u-maya": {
    id: "u-maya",
    displayName: "Maya Chen",
    username: "maya",
  },
};

test("renderMarkdown escapes raw HTML before formatting", () => {
  const html = renderMarkdown('<script>alert("x")</script>');
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("renderMarkdown supports bold, italics, strike, and inline code", () => {
  assert.match(renderMarkdown("**bold**"), /<strong>bold<\/strong>/);
  assert.match(renderMarkdown("_italic_"), /<em>italic<\/em>/);
  assert.match(renderMarkdown("~~gone~~"), /<del>gone<\/del>/);
  assert.match(renderMarkdown("`value`"), /<code class="inline-code">value<\/code>/);
});

test("renderMarkdown blocks unsafe link protocols", () => {
  assert.match(renderMarkdown("[click](javascript:alert(1))"), /href="#"/);
  const safe = renderMarkdown("[docs](https://example.com/guide)");
  assert.match(safe, /href="https:\/\/example\.com\/guide"/);
  assert.match(safe, /rel="noreferrer noopener"/);
});

test("renderMarkdown renders quotes and fenced code blocks", () => {
  assert.match(renderMarkdown("> quoted"), /<blockquote class="message-quote">quoted<\/blockquote>/);
  const code = renderMarkdown("```js\nconst answer = 42;\n```");
  assert.match(code, /<div class="code-block">/);
  assert.match(code, /<pre><code>const answer = 42;<\/code><\/pre>/);
  assert.match(code, /data-action="copy-code"/);
});

test("renderMarkdown resolves member and channel references", () => {
  const html = renderMarkdown("@maya please check #general", {
    users,
    currentUserId: "u-aria",
    channels: [{ id: "c-general", name: "general" }],
  });
  assert.match(html, /data-action="open-profile" data-user-id="u-maya"/);
  assert.match(html, /@Maya Chen/);
  assert.match(html, /data-action="select-channel" data-channel-id="c-general"/);
});

test("renderMarkdown flags everyone and here mentions", () => {
  assert.match(renderMarkdown("@everyone"), /mention--everyone/);
  assert.match(renderMarkdown("@here"), /mention--everyone/);
});

test("renderMarkdownPreview strips formatting and truncates", () => {
  assert.equal(renderMarkdownPreview("**hello** `world`"), "hello world");
  assert.equal(renderMarkdownPreview("```\ncode\n```"), "[code]");
  assert.equal(renderMarkdownPreview("a".repeat(20), 10), "aaaaaaaaa…");
});

test("isEmojiOnly detects emoji-only strings", () => {
  assert.equal(isEmojiOnly("👋🏽"), true);
  assert.equal(isEmojiOnly("✨ 🎧 🎯"), true);
  assert.equal(isEmojiOnly("hello 👋"), false);
  assert.equal(isEmojiOnly("   "), false);
});

test("getMemberLabel includes the initials", () => {
  assert.equal(getMemberLabel(users["u-maya"]), "Maya Chen (MC)");
  assert.equal(getMemberLabel(null), "Unknown member");
});
