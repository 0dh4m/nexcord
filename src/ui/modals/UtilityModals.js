import {
  getDmRecipients,
  getDmTitle,
  getVisibleStatus,
  store,
} from "../../core/store.js";
import {
  escapeHtml,
  formatTime,
  stripMarkdown,
  truncate,
} from "../../core/utils.js";
import { avatarMarkup, channelIconMarkup } from "../components/common.js";
import {
  modalHeaderMarkup,
  modalManager,
} from "./ModalManager.js";
import { openUserSettingsModal } from "./UserSettingsModal.js";

export function openGroupDmModal(preselectedUserId = null) {
  const state = store.state;
  const friends = state.data.friends.friends
    .map((userId) => state.data.users[userId])
    .filter(Boolean)
    .sort((first, second) => first.displayName.localeCompare(second.displayName));

  if (friends.length < 2) {
    store.addToast({
      title: "Not enough friends yet",
      message: "Add at least two friends before starting a group conversation.",
      type: "info",
      icon: "bi-people",
    });
    return;
  }

  const friendRows = friends
    .map((user) => {
      const status = getVisibleStatus(user);
      const checked = user.id === preselectedUserId;
      return `<label class="picker-person">
        <input type="checkbox" name="recipients" value="${user.id}" ${checked ? "checked" : ""} />
        <span class="picker-person__surface">
          ${avatarMarkup(user, { size: "sm" })}
          <span class="picker-person__copy">
            <strong>${escapeHtml(user.displayName)}</strong>
            <small>${escapeHtml(user.customStatus || `@${user.username}`)}</small>
          </span>
          <span class="picker-person__check"><i class="bi bi-check-lg"></i></span>
        </span>
      </label>`;
    })
    .join("");

  const content = `
    <form id="group-dm-form" autocomplete="off">
      ${modalHeaderMarkup({
        eyebrow: "New conversation",
        title: "Start a group message",
        description: "Choose two or more people. You can name the conversation now or let it name itself.",
        icon: "bi-people",
      })}
      <div class="nex-modal__body">
        <div class="form-group">
          <label class="form-label" for="group-dm-name">Conversation name <span>optional</span></label>
          <input class="form-control" id="group-dm-name" name="name" maxlength="60" placeholder="Design crit, Weekend plans…" />
        </div>
        <div class="form-label-row">
          <span class="form-label">Choose people</span>
          <span id="group-dm-count">0 selected</span>
        </div>
        <div class="picker-list">${friendRows}</div>
        <p class="form-feedback" id="group-dm-feedback" aria-live="polite"></p>
      </div>
      <footer class="nex-modal__footer">
        <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" class="btn btn-accent"><i class="bi bi-arrow-right"></i> Create conversation</button>
      </footer>
    </form>
  `;

  modalManager.open(content, {
    size: "md",
    scrollable: true,
    className: "group-dm-modal",
    onShown: (modal) => {
      const form = modal.querySelector("#group-dm-form");
      const count = modal.querySelector("#group-dm-count");
      const selectedCount = () => form.querySelectorAll('input[name="recipients"]:checked').length;
      const updateCount = () => {
        count.textContent = `${selectedCount()} selected`;
      };
      updateCount();

      form.addEventListener("change", (event) => {
        if (event.target.name === "recipients") updateCount();
      });

      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const userIds = data.getAll("recipients").map(String);
        const result = store.createGroupDm({
          name: String(data.get("name") ?? ""),
          userIds,
        });
        if (!result.ok) {
          const feedback = modal.querySelector("#group-dm-feedback");
          feedback.textContent = result.message;
          feedback.className = "form-feedback is-error";
          return;
        }
        modalManager.close();
        store.addToast({
          title: "Conversation created",
          message: `${result.dm.name} is ready.`,
          type: "success",
          icon: "bi-chat-dots",
          duration: 2400,
        });
      });

      form.querySelector("#group-dm-name")?.focus();
    },
  });
}

export function openShortcutsModal() {
  const groups = [
    {
      title: "Navigation",
      items: [
        ["Quick switcher", ["Ctrl", "K"]],
        ["Open user settings", ["Ctrl", ","]],
        ["Close menus and drawers", ["Esc"]],
        ["Jump to newest message", ["Shift", "PageDown"]],
      ],
    },
    {
      title: "Messaging",
      items: [
        ["Send message", ["Enter"]],
        ["Insert a new line", ["Shift", "Enter"]],
        ["Cancel reply or edit", ["Esc"]],
        ["Focus message composer", ["Ctrl", "Shift", "C"]],
      ],
    },
    {
      title: "Voice",
      items: [
        ["Toggle microphone", ["Ctrl", "Shift", "M"]],
        ["Toggle deafen", ["Ctrl", "Shift", "D"]],
        ["Leave voice channel", ["Ctrl", "Shift", "Q"]],
      ],
    },
  ];

  const content = `
    ${modalHeaderMarkup({
      eyebrow: "Move at the speed of thought",
      title: "Keyboard shortcuts",
      description: "These work anywhere in NexCord unless you are typing in a field.",
      icon: "bi-keyboard",
    })}
    <div class="nex-modal__body shortcut-modal">
      ${groups
        .map(
          (group) => `<section class="shortcut-group">
            <h3>${escapeHtml(group.title)}</h3>
            ${group.items
              .map(
                ([label, keys]) => `<div class="shortcut-row">
                  <span>${escapeHtml(label)}</span>
                  <span class="shortcut-keys">${keys
                    .map((key) => `<kbd>${escapeHtml(key)}</kbd>`)
                    .join('<span class="shortcut-plus">+</span>')}</span>
                </div>`,
              )
              .join("")}
          </section>`,
        )
        .join("")}
      <div class="settings-note"><i class="bi bi-info-circle"></i><p>Custom keybinds are available in <button type="button" class="link-button" data-open-keybinds>User Settings → Keybinds</button>.</p></div>
    </div>
  `;

  modalManager.open(content, {
    size: "md",
    scrollable: true,
    className: "shortcuts-modal",
    onShown: (modal) => {
      modal.querySelector("[data-open-keybinds]")?.addEventListener("click", () => {
        modalManager.close();
        openUserSettingsModal("keybinds");
      });
    },
  });
}

export function openMarkdownHelpModal(onInsert = null) {
  const snippets = [
    ["Bold", "**text**", "**bold**"],
    ["Italic", "*text*", "*italic*"],
    ["Strikethrough", "~~text~~", "~~strikethrough~~"],
    ["Inline code", "`code`", "`inline code`"],
    ["Code block", "```language", "```js\nconst hello = \"world\";\n```"],
    ["Link", "[label](https://…)", "[NexCord](https://example.com)"],
    ["Quote", "> text", "> A thoughtful aside"],
    ["Everyone", "@everyone", "@everyone"],
  ];

  const content = `
    ${modalHeaderMarkup({
      eyebrow: "Formatting",
      title: "Markdown, made useful",
      description: "Write with plain text. NexCord handles the rest safely.",
      icon: "bi-markdown",
    })}
    <div class="nex-modal__body markdown-help">
      <div class="markdown-help__grid">
        ${snippets
          .map(
            ([label, syntax, snippet]) => `<button class="markdown-snippet" type="button" data-markdown-snippet="${escapeHtml(snippet)}">
              <span class="markdown-snippet__top"><strong>${escapeHtml(label)}</strong><code>${escapeHtml(syntax)}</code></span>
              <span class="markdown-snippet__preview">${escapeHtml(snippet)}</span>
              <span class="markdown-snippet__insert"><i class="bi bi-plus-lg"></i> Insert</span>
            </button>`,
          )
          .join("")}
      </div>
      <div class="settings-note"><i class="bi bi-shield-check"></i><p>Links are sanitized. Only http, https, and mailto destinations are rendered.</p></div>
    </div>
  `;

  modalManager.open(content, {
    size: "lg",
    scrollable: true,
    className: "markdown-modal",
    onShown: (modal) => {
      modal.addEventListener("click", (event) => {
        const button = event.target.closest("[data-markdown-snippet]");
        if (!button) return;
        modalManager.close();
        onInsert?.(button.dataset.markdownSnippet.replace(/\\n/g, "\n"));
      });
    },
  });
}

export function openImageViewer(url, name = "Image") {
  const content = `
    <div class="image-viewer">
      <header class="image-viewer__header">
        <div><span class="eyebrow">Attachment preview</span><h2>${escapeHtml(name)}</h2></div>
        <div class="image-viewer__actions">
          <a class="btn btn-sm btn-outline-light" href="${escapeHtml(url)}" download="${escapeHtml(name)}"><i class="bi bi-download"></i> Download</a>
          <button type="button" class="icon-button" data-bs-dismiss="modal" aria-label="Close preview"><i class="bi bi-x-lg"></i></button>
        </div>
      </header>
      <div class="image-viewer__stage">
        <img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" />
      </div>
    </div>
  `;
  modalManager.open(content, {
    size: "full",
    centered: false,
    className: "image-viewer-modal",
  });
}

export function openQuickSwitcherModal() {
  const state = store.state;
  const entries = [];

  for (const server of state.data.servers) {
    for (const channel of server.channels) {
      if (!["text", "announcement", "forum"].includes(channel.type)) continue;
      entries.push({
        id: channel.id,
        kind: "channel",
        title: channel.name,
        subtitle: server.name,
        icon: channelIconMarkup(channel).replace(/aria-hidden="true"/, 'aria-hidden="true"'),
        serverId: server.id,
        search: `${channel.name} ${server.name} ${channel.topic ?? ""}`.toLowerCase(),
      });
    }
  }

  for (const dm of state.data.dms) {
    const recipients = getDmRecipients(state, dm);
    const title = getDmTitle(state, dm);
    entries.push({
      id: dm.id,
      kind: "dm",
      title,
      subtitle: dm.type === "group" ? `${dm.userIds.length} members` : recipients[0]?.username ?? "direct message",
      avatar: dm.type === "group" ? null : avatarMarkup(recipients[0], { size: "xs", showStatus: false }),
      search: `${title} ${recipients.map((user) => user.username).join(" ")}`.toLowerCase(),
    });
  }

  const content = `
    <div class="quick-switcher" role="dialog" aria-label="Quick switcher">
      <form class="quick-switcher__search" id="quick-switcher-form">
        <i class="bi bi-search" aria-hidden="true"></i>
        <input id="quick-switcher-input" type="search" placeholder="Jump to a channel or conversation" autocomplete="off" spellcheck="false" />
        <kbd>Esc</kbd>
      </form>
      <div class="quick-switcher__results" id="quick-switcher-results"></div>
      <footer class="quick-switcher__footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
        <span><kbd>Enter</kbd> open</span>
        <span>${entries.length} destinations</span>
      </footer>
    </div>
  `;

  modalManager.open(content, {
    size: "md",
    centered: true,
    className: "quick-switcher-modal",
    onShown: (modal) => {
      const input = modal.querySelector("#quick-switcher-input");
      const results = modal.querySelector("#quick-switcher-results");
      let filtered = entries;
      let activeIndex = 0;

      const activate = (entry) => {
        modalManager.close();
        if (entry.kind === "dm") {
          store.selectDm(entry.id);
        } else {
          store.selectServer(entry.serverId);
          store.selectChannel(entry.id);
        }
      };

      const paint = () => {
        if (!filtered.length) {
          results.innerHTML = `<div class="quick-switcher__empty"><i class="bi bi-search"></i><p>No conversations match that search.</p></div>`;
          return;
        }
        activeIndex = Math.max(0, Math.min(activeIndex, filtered.length - 1));
        results.innerHTML = filtered
          .map(
            (entry, index) => `<button class="quick-result ${index === activeIndex ? "is-active" : ""}" type="button" data-entry-id="${entry.id}" data-entry-kind="${entry.kind}">
              <span class="quick-result__mark">${entry.kind === "channel" ? entry.icon : entry.avatar ?? '<i class="bi bi-people"></i>'}</span>
              <span class="quick-result__copy">
                <strong>${entry.kind === "channel" ? "#" : ""}${escapeHtml(entry.title)}</strong>
                <small>${escapeHtml(entry.subtitle)}</small>
              </span>
              <span class="quick-result__kind">${entry.kind === "channel" ? "Channel" : "Message"}</span>
              <i class="bi bi-arrow-return-left"></i>
            </button>`,
          )
          .join("");
        results.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
      };

      const filter = () => {
        const query = input.value.trim().toLowerCase();
        filtered = query ? entries.filter((entry) => entry.search.includes(query)) : entries;
        activeIndex = 0;
        paint();
      };

      input.addEventListener("input", filter);

      input.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          activeIndex = (activeIndex + 1) % Math.max(filtered.length, 1);
          paint();
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          activeIndex = (activeIndex - 1 + filtered.length) % Math.max(filtered.length, 1);
          paint();
        } else if (event.key === "Enter") {
          event.preventDefault();
          const entry = filtered[activeIndex];
          if (entry) activate(entry);
        }
      });

      results.addEventListener("click", (event) => {
        const button = event.target.closest("[data-entry-kind]");
        if (!button) return;
        const entry = entries.find(
          (candidate) =>
            candidate.id === button.dataset.entryId &&
            candidate.kind === button.dataset.entryKind,
        );
        if (entry) activate(entry);
      });

      filter();
      window.setTimeout(() => input.focus(), 100);
    },
  });
}

export function openMessageRequestPrompt() {
  const requests = store.state.data.messageRequests;
  if (!requests.length) {
    store.addToast({
      title: "Inbox is clear",
      message: "There are no message requests waiting.",
      type: "info",
      icon: "bi-envelope-open",
    });
    return;
  }
  const content = `
    ${modalHeaderMarkup({
      eyebrow: "Pending",
      title: "Message requests",
      description: "Only you can decide who enters your inbox.",
      icon: "bi-envelope-paper",
    })}
    <div class="nex-modal__body request-modal-list">
      ${requests
        .map((request) => {
          const user = store.state.data.users[request.userId];
          if (!user) return "";
          return `<article class="request-modal-card">
            ${avatarMarkup(user, { size: "sm" })}
            <div class="request-modal-card__copy">
              <strong>${escapeHtml(user.displayName)}</strong>
              <span>@${escapeHtml(user.username)} · ${formatTime(request.createdAt)}</span>
              <p>${escapeHtml(truncate(stripMarkdown(request.preview), 140))}</p>
            </div>
            <div class="request-modal-card__actions">
              <button class="btn btn-xs btn-success-soft" type="button" data-modal-accept="${request.id}">Accept</button>
              <button class="btn btn-xs btn-ghost" type="button" data-modal-ignore="${request.id}">Ignore</button>
            </div>
          </article>`;
        })
        .join("")}
    </div>
  `;
  modalManager.open(content, {
    size: "md",
    scrollable: true,
    onShown: (modal) => {
      modal.addEventListener("click", (event) => {
        const accept = event.target.closest("[data-modal-accept]");
        const ignore = event.target.closest("[data-modal-ignore]");
        if (!accept && !ignore) return;
        const requestId = accept?.dataset.modalAccept ?? ignore?.dataset.modalIgnore;
        store.respondToMessageRequest(requestId, Boolean(accept));
        modalManager.close();
      });
    },
  });
}
