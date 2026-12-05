import { store } from "../../core/store.js";
import {
  copyText,
  escapeHtml,
  formatRelative,
  getInitials,
} from "../../core/utils.js";
import {
  modalHeaderMarkup,
  modalManager,
} from "./ModalManager.js";
import { formatCompactCount } from "../components/common.js";

const SERVER_TEMPLATES = [
  {
    id: "community",
    name: "Community",
    icon: "bi-people-fill",
    description: "A welcoming home for conversation, events, and shared interests.",
  },
  {
    id: "gaming",
    name: "Gaming",
    icon: "bi-controller",
    description: "Squads, playtests, and a lobby that never quite empties.",
  },
  {
    id: "study",
    name: "Study group",
    icon: "bi-mortarboard-fill",
    description: "Focus rooms, resources, and quiet accountability.",
  },
  {
    id: "creator",
    name: "Creator studio",
    icon: "bi-palette-fill",
    description: "Share work, gather feedback, and build in public.",
  },
  {
    id: "empty",
    name: "Blank canvas",
    icon: "bi-square",
    description: "Start with two channels and shape the rest yourself.",
  },
];

const SERVER_COLORS = ["#6c5cff", "#39c9b0", "#ff7cbb", "#ff9d5c", "#4f8cff", "#b58cff"];

function previewMark(letters, color, icon) {
  if (icon) return `<img src="${escapeHtml(icon)}" alt="" />`;
  return `<span>${escapeHtml(letters || "NC")}</span>`;
}

export function openCreateServerModal() {
  const templateCards = SERVER_TEMPLATES.map(
    (template, index) => `
      <label class="template-card">
        <input type="radio" name="server-template" value="${template.id}" ${index === 0 ? "checked" : ""} />
        <span class="template-card__surface">
          <span class="template-card__icon"><i class="bi ${template.icon}"></i></span>
          <span><strong>${template.name}</strong><small>${template.description}</small></span>
          <span class="template-card__check"><i class="bi bi-check-lg"></i></span>
        </span>
      </label>
    `,
  ).join("");

  const colorOptions = SERVER_COLORS.map(
    (color, index) => `
      <label class="color-swatch" style="--swatch:${color}">
        <input type="radio" name="server-color" value="${color}" ${index === 0 ? "checked" : ""} />
        <span><i class="bi bi-check-lg"></i></span>
      </label>
    `,
  ).join("");

  const content = `
    <form id="create-server-form" class="create-server-form" autocomplete="off">
      ${modalHeaderMarkup({
        eyebrow: "New community",
        title: "Create your server",
        description: "Pick a starting point. Every channel and category can be reshaped later.",
        icon: "bi-plus-circle",
      })}
      <div class="nex-modal__body create-server-layout">
        <div class="create-server-main">
          <div class="form-section">
            <label class="form-label">Start with a template</label>
            <div class="template-grid">${templateCards}</div>
          </div>
          <div class="form-section form-section--row">
            <div class="form-group">
              <label class="form-label" for="create-server-name">Server name</label>
              <input class="form-control" id="create-server-name" name="name" maxlength="60" placeholder="Neon Foundry" required />
              <div class="form-hint">You can change this at any time in Server Settings.</div>
            </div>
            <div class="form-group form-group--compact">
              <label class="form-label">Accent</label>
              <div class="color-swatches">${colorOptions}</div>
            </div>
          </div>
          <div class="form-section">
            <label class="form-label" for="create-server-icon">Server icon <span>optional</span></label>
            <label class="file-drop" for="create-server-icon">
              <span class="file-drop__icon"><i class="bi bi-image"></i></span>
              <span><strong>Upload an image</strong><small>PNG, JPG, GIF or WEBP · up to 2 MB</small></span>
              <input id="create-server-icon" name="icon" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
            </label>
          </div>
        </div>
        <aside class="create-server-preview">
          <span class="eyebrow">Live preview</span>
          <div class="server-preview-card">
            <div class="server-preview-card__glow" id="server-preview-glow"></div>
            <div class="server-preview-card__mark" id="server-preview-mark">${previewMark("", SERVER_COLORS[0], null)}</div>
            <h3 id="server-preview-name">Your new server</h3>
            <p>Your community, with room to grow.</p>
            <div class="server-preview-card__channels">
              <span><i class="bi bi-hash"></i> welcome</span>
              <span><i class="bi bi-hash"></i> general</span>
              <span><i class="bi bi-volume-up"></i> Voice Lounge</span>
            </div>
          </div>
          <div class="preview-note"><i class="bi bi-info-circle"></i><p>You will become the server owner. Invite friends after creating it.</p></div>
        </aside>
      </div>
      <footer class="nex-modal__footer">
        <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" class="btn btn-accent"><i class="bi bi-stars"></i> Create server</button>
      </footer>
    </form>
  `;

  const wrapper = modalManager.open(content, {
    size: "xl",
    scrollable: false,
    className: "create-server-modal",
    onShown: (modal) => {
      const form = modal.querySelector("#create-server-form");
      const nameInput = modal.querySelector("#create-server-name");
      const previewName = modal.querySelector("#server-preview-name");
      const previewMarkElement = modal.querySelector("#server-preview-mark");
      const glow = modal.querySelector("#server-preview-glow");
      let iconData = null;
      let selectedColor = SERVER_COLORS[0];

      const updatePreview = () => {
        const name = nameInput.value.trim();
        const initials =
          name
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part.charAt(0).toUpperCase())
            .join("") || "NC";
        previewName.textContent = name || "Your new server";
        previewMarkElement.innerHTML = previewMark(initials, selectedColor, iconData);
        previewMarkElement.style.setProperty("--server-a", selectedColor);
        previewMarkElement.style.setProperty("--server-b", "#35d6c5");
        glow.style.setProperty("--preview-color", selectedColor);
      };

      nameInput.addEventListener("input", updatePreview);
      form.addEventListener("change", (event) => {
        if (event.target.name === "server-color") {
          selectedColor = event.target.value;
          updatePreview();
        }
      });
      modal.querySelector("#create-server-icon").addEventListener("change", (event) => {
        const [file] = event.target.files;
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
          store.addToast({
            title: "Image is too large",
            message: "Choose an icon under 2 MB.",
            type: "warning",
            icon: "bi-image",
          });
          event.target.value = "";
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          iconData = reader.result;
          updatePreview();
        };
        reader.readAsDataURL(file);
      });
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const formData = new FormData(form);
        const name = String(formData.get("name") ?? "").trim();
        if (!name) {
          nameInput.classList.add("is-invalid");
          nameInput.focus();
          return;
        }
        const result = store.createServer({
          name,
          template: formData.get("server-template"),
          color: formData.get("server-color"),
          icon: iconData,
        });
        if (result.ok) {
          modalManager.close();
        }
      });
      updatePreview();
      window.setTimeout(() => nameInput.focus(), 180);
    },
  });

  return wrapper;
}

export function openExploreModal() {
  const state = store.state;
  const featured = state.data.exploreServers;
  const content = `
    ${modalHeaderMarkup({
      eyebrow: "Discover",
      title: "Find your next room",
      description: "Explore thoughtfully curated communities or join one with an invite.",
      icon: "bi-compass",
    })}
    <div class="nex-modal__body explore-layout">
      <form class="explore-search" id="explore-search-form">
        <i class="bi bi-search"></i>
        <input id="explore-search-input" type="search" placeholder="Search communities, interests, or moods" aria-label="Search public communities" />
      </form>
      <div class="explore-grid" id="explore-grid">
        ${featured
          .map(
            (server) => `
              <article class="explore-card" data-explore-name="${escapeHtml(`${server.name} ${server.tags.join(" ")} ${server.description}`.toLowerCase())}">
                <div class="explore-card__banner" style="--explore-a:${server.color};--explore-b:${server.accentAlt}">
                  <span class="explore-card__mark" style="--server-a:${server.color};--server-b:${server.accentAlt}">${escapeHtml(
                    getInitials(server.name),
                  )}</span>
                  <span class="explore-card__tag">${escapeHtml(server.tags[0])}</span>
                </div>
                <div class="explore-card__body">
                  <h3>${escapeHtml(server.name)}</h3>
                  <p>${escapeHtml(server.description)}</p>
                  <div class="explore-card__meta">
                    <span><i class="bi bi-people"></i> ${formatCompactCount(server.members)} members</span>
                    <span class="explore-tag">${escapeHtml(server.tags[1])}</span>
                  </div>
                  <button class="btn btn-accent btn-sm" type="button" data-explore-join="${server.id}"><i class="bi bi-plus-lg"></i> Join community</button>
                </div>
              </article>
            `,
          )
          .join("")}
      </div>
      <div class="explore-empty is-hidden" id="explore-empty"><i class="bi bi-search"></i><p>No communities match that search.</p></div>
      <div class="invite-entry">
        <div class="invite-entry__copy">
          <span class="eyebrow">Have a code?</span>
          <h3>Join with an invite</h3>
          <p>Paste an invite code or a full invite link.</p>
        </div>
        <form id="join-server-form" class="invite-entry__form" autocomplete="off">
          <div class="invite-entry__field">
            <i class="bi bi-link-45deg"></i>
            <input name="invite" type="text" placeholder="nexcord.gg/neon-foundry" aria-label="Invite code or link" />
          </div>
          <button class="btn btn-accent" type="submit">Join server</button>
          <p class="invite-entry__feedback" id="join-server-feedback"></p>
        </form>
      </div>
    </div>
  `;

  const wrapper = modalManager.open(content, {
    size: "xl",
    scrollable: true,
    className: "explore-modal",
    onShown: (modal) => {
      const searchInput = modal.querySelector("#explore-search-input");
      const cards = [...modal.querySelectorAll(".explore-card")];
      const empty = modal.querySelector("#explore-empty");
      searchInput.addEventListener("input", () => {
        const query = searchInput.value.trim().toLowerCase();
        let visible = 0;
        for (const card of cards) {
          const match = card.dataset.exploreName.includes(query);
          card.classList.toggle("is-hidden", !match);
          if (match) visible += 1;
        }
        empty.classList.toggle("is-hidden", visible > 0);
      });

      modal.addEventListener("click", (event) => {
        const joinButton = event.target.closest("[data-explore-join]");
        if (!joinButton) return;
        const result = store.joinExploreServer(joinButton.dataset.exploreJoin);
        if (result.ok) modalManager.close();
        else {
          store.addToast({
            title: "Could not join",
            message: result.message,
            type: "error",
            icon: "bi-exclamation-circle",
          });
        }
      });

      modal.querySelector("#join-server-form").addEventListener("submit", (event) => {
        event.preventDefault();
        const input = event.target.querySelector('[name="invite"]');
        const feedback = modal.querySelector("#join-server-feedback");
        const result = store.joinServer(input.value);
        feedback.textContent = result.message;
        feedback.className = `invite-entry__feedback ${result.ok ? "is-success" : "is-error"}`;
        if (result.ok) {
          window.setTimeout(() => modalManager.close(), 450);
        }
      });
    },
  });

  return wrapper;
}

export function openCreateChannelModal(serverId, categoryId = null) {
  const server = store.getServer(serverId);
  if (!server) return;
  const categories = server.categories;
  const activeCategory = categoryId ?? categories[0]?.id;
  const channelTypes = [
    { id: "text", icon: "bi-hash", title: "Text", description: "Conversation, links, and files" },
    { id: "voice", icon: "bi-volume-up", title: "Voice", description: "Drop-in audio and video" },
    { id: "announcement", icon: "bi-megaphone", title: "Announcement", description: "Signal over noise" },
    { id: "stage", icon: "bi-broadcast-pin", title: "Stage", description: "Talks, critiques, events" },
    { id: "forum", icon: "bi-chat-square-text", title: "Forum", description: "Organized, topic-first chat" },
  ];

  const content = `
    <form id="create-channel-form" autocomplete="off">
      ${modalHeaderMarkup({
        eyebrow: escapeHtml(server.name),
        title: "Create a channel",
        description: "Give the room a name and a clear purpose.",
        icon: "bi-plus-square",
      })}
      <div class="nex-modal__body">
        <div class="form-section">
          <label class="form-label">Channel type</label>
          <div class="channel-type-grid">
            ${channelTypes
              .map(
                (type, index) => `
                  <label class="channel-type-card">
                    <input type="radio" name="channel-type" value="${type.id}" ${index === 0 ? "checked" : ""} />
                    <span><i class="bi ${type.icon}"></i><strong>${type.title}</strong><small>${type.description}</small></span>
                  </label>
                `,
              )
              .join("")}
          </div>
        </div>
        <div class="form-section form-section--row">
          <div class="form-group">
            <label class="form-label" for="channel-name">Channel name</label>
            <div class="input-with-prefix"><span>#</span><input class="form-control" id="channel-name" name="name" maxlength="40" placeholder="new-channel" required /></div>
            <div class="form-hint">Use lowercase words and hyphens.</div>
          </div>
          <div class="form-group">
            <label class="form-label" for="channel-category">Category</label>
            <select class="form-select" id="channel-category" name="categoryId">
              ${categories
                .map(
                  (category) =>
                    `<option value="${category.id}" ${category.id === activeCategory ? "selected" : ""}>${escapeHtml(category.name)}</option>`,
                )
                .join("")}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="channel-topic">Topic <span>optional</span></label>
          <textarea class="form-control" id="channel-topic" name="topic" rows="2" maxlength="240" placeholder="What belongs in this room?"></textarea>
        </div>
        <label class="toggle-row">
          <span><i class="bi bi-lock"></i><span><strong>Private channel</strong><small>Only selected members and roles can see it.</small></span></span>
          <input type="checkbox" name="isPrivate" class="toggle-input" />
          <span class="toggle-track" aria-hidden="true"></span>
        </label>
        <p class="form-feedback" id="create-channel-feedback" aria-live="polite"></p>
      </div>
      <footer class="nex-modal__footer">
        <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" class="btn btn-accent"><i class="bi bi-plus-lg"></i> Create channel</button>
      </footer>
    </form>
  `;

  modalManager.open(content, {
    size: "lg",
    scrollable: true,
    className: "create-channel-modal",
    onShown: (modal) => {
      const form = modal.querySelector("#create-channel-form");
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const data = new FormData(form);
        const result = store.createChannel({
          serverId,
          categoryId: data.get("categoryId"),
          name: data.get("name"),
          type: data.get("channel-type"),
          topic: data.get("topic"),
          isPrivate: data.get("isPrivate") === "on",
        });
        const feedback = modal.querySelector("#create-channel-feedback");
        if (!result.ok) {
          feedback.textContent = result.message;
          feedback.className = "form-feedback is-error";
          return;
        }
        modalManager.close();
        if (result.channel?.type !== "voice" && result.channel?.type !== "stage") {
          store.selectChannel(result.channel.id);
        } else {
          store.notify(["sidebar", "header", "main"]);
        }
      });
      form.querySelector("#channel-name").addEventListener("input", (event) => {
        event.target.value = event.target.value.toLowerCase().replace(/\s+/g, "-");
      });
      window.setTimeout(() => form.querySelector("#channel-name").focus(), 180);
    },
  });
}

export function openCreateCategoryModal(serverId) {
  const server = store.getServer(serverId);
  if (!server) return;
  const content = `
    <form id="create-category-form" autocomplete="off">
      ${modalHeaderMarkup({
        eyebrow: escapeHtml(server.name),
        title: "Create a category",
        description: "Categories keep related channels together.",
        icon: "bi-folder-plus",
      })}
      <div class="nex-modal__body">
        <div class="form-group">
          <label class="form-label" for="category-name">Category name</label>
          <input class="form-control" id="category-name" name="name" maxlength="60" placeholder="Studio Floor" required />
        </div>
        <p class="form-feedback" id="create-category-feedback" aria-live="polite"></p>
      </div>
      <footer class="nex-modal__footer">
        <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" class="btn btn-accent"><i class="bi bi-plus-lg"></i> Create category</button>
      </footer>
    </form>
  `;
  modalManager.open(content, {
    size: "md",
    onShown: (modal) => {
      const form = modal.querySelector("#create-category-form");
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const result = store.createCategory({
          serverId,
          name: new FormData(form).get("name"),
        });
        if (result.ok) modalManager.close();
        else {
          const feedback = modal.querySelector("#create-category-feedback");
          feedback.textContent = result.message;
          feedback.className = "form-feedback is-error";
        }
      });
      window.setTimeout(() => form.querySelector("#category-name").focus(), 180);
    },
  });
}

export function openInviteModal(serverId) {
  const server = store.getServer(serverId);
  if (!server) return;
  let invite = server.invites[0] ?? store.createInvite(serverId, 7);

  const inviteLink = (code) => `${window.location.origin}/invite/${code}`;
  const inviteListMarkup = () =>
    server.invites
      .map(
        (entry) => `
          <div class="invite-row" data-invite-code="${entry.code}">
            <span class="invite-row__code"><i class="bi bi-link-45deg"></i> ${escapeHtml(entry.code)}</span>
            <span class="invite-row__meta">${entry.uses} uses · ${entry.expiresAt ? `expires ${escapeHtml(new Date(entry.expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}` : "never expires"}</span>
            <button class="icon-button icon-button--xs" type="button" data-copy-invite="${escapeHtml(entry.code)}" aria-label="Copy invite"><i class="bi bi-clipboard"></i></button>
          </div>
        `,
      )
      .join("");

  const content = `
    ${modalHeaderMarkup({
      eyebrow: escapeHtml(server.name),
      title: "Invite people",
      description: "Share a link and bring the right people into the room.",
      icon: "bi-person-plus",
    })}
    <div class="nex-modal__body invite-modal-body">
      <div class="invite-hero" style="--invite-a:${server.color};--invite-b:${server.accentAlt}">
        <span class="invite-hero__mark">${escapeHtml(server.shortName)}</span>
        <div><span class="eyebrow">You're inviting people to</span><h3>${escapeHtml(server.name)}</h3><p>${escapeHtml(server.description)}</p></div>
      </div>
      <div class="invite-link-box">
        <label class="form-label">Invite link</label>
        <div class="invite-link-field">
          <input id="invite-link-input" type="text" readonly value="${escapeHtml(inviteLink(invite.code))}" />
          <button class="btn btn-accent" type="button" id="copy-invite-link"><i class="bi bi-clipboard"></i> Copy</button>
        </div>
        <div class="invite-options-row">
          <label>Link expires
            <select class="form-select form-select-sm" id="invite-expiry">
              <option value="1">In 1 day</option>
              <option value="7" selected>In 7 days</option>
              <option value="30">In 30 days</option>
              <option value="0">Never</option>
            </select>
          </label>
          <button class="btn btn-outline-light btn-sm" type="button" id="generate-invite"><i class="bi bi-arrow-clockwise"></i> Generate new link</button>
        </div>
      </div>
      <div class="invite-existing">
        <div class="form-label-row"><span class="form-label">Active invites</span><span>${server.invites.length}</span></div>
        <div id="invite-list">${inviteListMarkup()}</div>
      </div>
      <div class="invite-permission-note">
        <i class="bi bi-shield-check"></i>
        <p>People with this link can join <strong>${escapeHtml(server.name)}</strong>. Revoke a link from Server Settings if it spreads too far.</p>
      </div>
    </div>
    <footer class="nex-modal__footer">
      <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">Done</button>
    </footer>
  `;

  modalManager.open(content, {
    size: "lg",
    onShown: (modal) => {
      const linkInput = modal.querySelector("#invite-link-input");
      const copyButton = modal.querySelector("#copy-invite-link");
      const copy = async () => {
        await copyText(linkInput.value);
        copyButton.innerHTML = '<i class="bi bi-check2"></i> Copied';
        store.addToast({
          title: "Invite copied",
          message: "The link is on your clipboard.",
          type: "success",
          icon: "bi-clipboard-check",
          duration: 2200,
        });
        window.setTimeout(() => {
          copyButton.innerHTML = '<i class="bi bi-clipboard"></i> Copy';
        }, 1800);
      };
      copyButton.addEventListener("click", copy);

      modal.querySelector("#generate-invite").addEventListener("click", () => {
        const days = Number(modal.querySelector("#invite-expiry").value);
        invite = store.createInvite(serverId, days);
        linkInput.value = inviteLink(invite.code);
        modal.querySelector("#invite-list").innerHTML = inviteListMarkup();
        store.addToast({
          title: "New invite created",
          message: "Share the fresh link when you're ready.",
          type: "success",
          icon: "bi-link-45deg",
          duration: 2400,
        });
      });

      modal.addEventListener("click", async (event) => {
        const button = event.target.closest("[data-copy-invite]");
        if (!button) return;
        await copyText(inviteLink(button.dataset.copyInvite));
        store.addToast({
          title: "Invite copied",
          message: "The link is on your clipboard.",
          type: "success",
          icon: "bi-clipboard-check",
          duration: 2000,
        });
      });
    },
  });
}

export function openInstallInfoModal() {
  const content = `
    ${modalHeaderMarkup({
      eyebrow: "NexCord everywhere",
      title: "Keep the room within reach",
      description: "The web app is fully responsive. Pin it to your dock or install it like a native app.",
      icon: "bi-download",
    })}
    <div class="nex-modal__body install-info">
      <div class="install-steps">
        <div class="install-step"><span>01</span><div><strong>Open the browser menu</strong><p>Choose “Install NexCord” or “Add to Home Screen” depending on your browser.</p></div></div>
        <div class="install-step"><span>02</span><div><strong>Keep notifications close</strong><p>Allow notification permission when prompted. You can change it later in User Settings.</p></div></div>
        <div class="install-step"><span>03</span><div><strong>Use the keyboard</strong><p>Press <kbd>Ctrl</kbd> <kbd>K</kbd> to search and <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>M</kbd> to mute.</p></div></div>
      </div>
      <div class="install-note"><i class="bi bi-info-circle"></i><p>The bundled Socket.IO gateway makes this same interface deployable as a desktop-shelled or self-hosted web application.</p></div>
    </div>
    <footer class="nex-modal__footer"><button type="button" class="btn btn-accent" data-bs-dismiss="modal">Got it</button></footer>
  `;
  modalManager.open(content, { size: "md" });
}
