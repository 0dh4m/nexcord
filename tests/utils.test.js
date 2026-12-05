import test from "node:test";
import assert from "node:assert/strict";

import {
  clamp,
  escapeHtml,
  escapeRegExp,
  formatBytes,
  formatDuration,
  getInitials,
  normalizeHandle,
  pluralize,
  readableTextColor,
  stripMarkdown,
  truncate,
} from "../src/core/utils.js";

test("escapeHtml neutralizes markup metacharacters", () => {
  assert.equal(
    escapeHtml('<img src="x" onerror=\'alert(1)\'>&'),
    "&lt;img src=&quot;x&quot; onerror=&#039;alert(1)&#039;&gt;&amp;",
  );
  assert.equal(escapeHtml(42), "42");
});

test("getInitials keeps at most two uppercase initials", () => {
  assert.equal(getInitials("Maya Chen"), "MC");
  assert.equal(getInitials("  sam   okafor  "), "SO");
  assert.equal(getInitials("aria"), "A");
  assert.equal(getInitials(""), "");
});

test("formatDuration renders minutes and hours", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(65), "1:05");
  assert.equal(formatDuration(3_725), "1:02:05");
  assert.equal(formatDuration(-20), "0:00");
});

test("formatBytes uses binary units", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2_048), "2.0 KB");
  assert.equal(formatBytes(10 * 1024 * 1024), "10.0 MB");
});

test("stripMarkdown removes lightweight formatting markers", () => {
  assert.equal(stripMarkdown("**bold** and _italic_"), "bold and italic");
  assert.equal(stripMarkdown("> quote\n`inline`"), "quote\ninline");
  assert.equal(stripMarkdown("```js\nconst a = 1;\n```"), "[code]");
});

test("truncate adds an ellipsis only when needed", () => {
  assert.equal(truncate("short", 10), "short");
  assert.equal(truncate("abcdefghij", 5), "abcd…");
});

test("handle, clamp, pluralize and color helpers behave", () => {
  assert.equal(normalizeHandle("  @Maya "), "maya");
  assert.equal(clamp(12, 0, 10), 10);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(pluralize(1, "member"), "1 member");
  assert.equal(pluralize(3, "member"), "3 members");
  assert.equal(pluralize(2, "person", "people"), "2 people");
  assert.equal(readableTextColor("#ffffff"), "#121522");
  assert.equal(readableTextColor("#05060a"), "#f7f8ff");
});

test("escapeRegExp escapes every regex metacharacter", () => {
  const pattern = escapeRegExp("a.b*c+d?e^f$g|h(i)j[k]l{m}n\\o");
  assert.ok(pattern.includes("a\\.b"));
  assert.equal(new RegExp(`^${pattern}$`).test("a.b*c+d?e^f$g|h(i)j[k]l{m}n\\o"), true);
});
