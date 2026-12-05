import { store, getThemeList } from "../../core/store.js";
import {
  escapeHtml,
  getInitials,
} from "../../core/utils.js";
import {
  avatarMarkup,
} from "../components/common.js";
import {
  closeButtonMarkup,
  modalManager,
} from "./ModalManager.js";
import { openConfirmModal } from "./ConfirmModal.js";

const SETTINGS_SECTIONS = [
  { id: "account", label: "My Account", icon: "bi-person-circle" },
  { id: "profile", label: "Profile", icon: "bi-person-vcard" },
  { id: "voice", label: "Voice & Video", icon: "bi-mic" },
  { id: "appearance", label: "Appearance", icon: "bi-palette" },
  { id: "keybinds", label: "Keybinds", icon: "bi-keyboard" },
  { id: "notifications", label: "Notifications", icon: "bi-bell" },
];

const ACCENT_OPTIONS = [
  { id: "violet", label: "Violet", color: "#8b7cff" },
  { id: "teal", label: "Teal", color: "#3dd6c3" },
  { id: "rose", label: "Rose", color: "#ff7cbb" },
  { id: "amber", label: "Amber", color: "#ffb45c" },
  { id: "blue", label: "Blue", color: "#68a2ff" },
];

function sectionHeading(eyebrow, title, description) {
  return `<div class="settings-section-heading"><span class="eyebrow">${eyebrow}</span><h2>${title}</h2><p>${description}</p></div>`;
}

function toggleRow({ id, label, description, checked, icon = "bi-sliders", dataAttribute }) {
  return `<label class="toggle-row" for="${id}">
    <span><i class="bi ${icon}"></i><span><strong>${escapeHtml(label)}</strong><small>${escapeHtml(description)}</small></span></span>
    <input class="toggle-input" id="${id}" type="checkbox" ${checked ? "checked" : ""} ${dataAttribute} />
    <span class="toggle-track" aria-hidden="true"></span>
  </label>`;
}

function renderAccount(state) {
  const user = state.data.users[state.data.currentUserId];
  const registered = Boolean(store.account && !store.account.demo);
  const statuses = [
    { id: "online", label: "Online", color: "#3ddc97" },
    { id: "idle", label: "Idle", color: "#ffc857" },
    { id: "dnd", label: "Do Not Disturb", color: "#ff647c" },
    { id: "invisible", label: "Invisible", color: "#69738c" },
  ];
  return `
    ${sectionHeading("Your account", "My Account", "The essentials of how you show up across NexCord.")}
    <div class="account-hero">
      <div class="account-hero__avatar">${avatarMarkup(user, { size: "xl" })}</div>
      <div><h3>${escapeHtml(user.displayName)}</h3><p>@${escapeHtml(user.username)} · Member since ${new Date(user.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p></div>
      <span class="account-id">ID · ${escapeHtml(user.id)}</span>
    </div>
    <form id="user-account-form" class="settings-form">
      <div class="settings-form-grid">
        <div class="form-group">
          <label class="form-label" for="account-display-name">Display name</label>
          <input class="form-control" id="account-display-name" name="displayName" maxlength="40" value="${escapeHtml(user.displayName)}" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="account-username">Username</label>
          <div class="input-with-prefix"><span>@</span><input class="form-control" id="account-username" name="username" maxlength="32" value="${escapeHtml(user.username)}" required /></div>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="account-custom-status">Custom status</label>
        <input class="form-control" id="account-custom-status" name="customStatus" maxlength="80" value="${escapeHtml(user.customStatus)}" placeholder="What are you up to?" />
      </div>
      ${
        registered
          ? `<div class="form-group">
              <label class="form-label" for="account-email">Email</label>
              <input class="form-control" id="account-email" type="email" value="${escapeHtml(user.email ?? "")}" readonly />
              <p class="form-hint">Email changes are not available in the local demo.</p>
            </div>`
          : ""
      }
      <div class="settings-save-row"><span>Changes appear instantly in your user bar and member lists.</span><button class="btn btn-accent" type="submit"><i class="bi bi-check2"></i> Save profile</button></div>
    </form>
    <section class="settings-subsection">
      <div class="settings-subsection__heading"><h3>Presence</h3><p>Choose how you appear while you are using NexCord.</p></div>
      <div class="presence-grid">
        ${statuses
          .map(
            (status) => `<button class="presence-card ${user.status === status.id ? "is-active" : ""}" type="button" data-presence-status="${status.id}">
              <span class="presence-orb" style="--presence-color:${status.color}"></span>
              <span><strong>${status.label}</strong><small>${status.id === "invisible" ? "Appear offline to everyone" : status.id === "dnd" ? "Silence notifications" : status.id === "idle" ? "Show as away" : "Available to chat"}</small></span>
              ${user.status === status.id ? '<i class="bi bi-check2-circle"></i>' : ""}
            </button>`,
          )
          .join("")}
      </div>
    </section>
    <section class="settings-subsection">
      <div class="settings-subsection__heading"><h3>Session</h3><p>${registered ? "You are signed in on this device. Your workspace is stored in this browser." : "You are exploring the seeded demo workspace as Aria Vale."}</p></div>
      <div class="settings-session-row">
        <span class="settings-session-row__identity"><i class="bi ${registered ? "bi-person-check" : "bi-play-circle"}"></i><span><strong>${registered ? escapeHtml(store.account.email ?? user.email ?? user.username) : "Demo preview"}</strong><small>${registered ? "Registered account · local device" : "Changes are not saved to a real account"}</small></span></span>
        <button class="btn btn-outline-light btn-sm" type="button" data-logout><i class="bi bi-box-arrow-right"></i> Sign out</button>
      </div>
      ${
        registered
          ? `<form id="user-password-form" class="settings-form settings-password-form">
              <div class="settings-form-grid">
                <div class="form-group">
                  <label class="form-label" for="account-current-password">Current password</label>
                  <input class="form-control" id="account-current-password" name="currentPassword" type="password" autocomplete="current-password" minlength="8" maxlength="128" required />
                </div>
                <div class="form-group">
                  <label class="form-label" for="account-new-password">New password</label>
                  <input class="form-control" id="account-new-password" name="newPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required />
                </div>
              </div>
              <div class="settings-save-row">
                <span id="password-form-status" role="status"></span>
                <button class="btn btn-outline-light" type="submit"><i class="bi bi-shield-lock"></i> Change password</button>
              </div>
            </form>`
          : ""
      }
    </section>
    <section class="settings-subsection settings-danger-zone">
      <div class="settings-subsection__heading"><h3>${registered ? "Account data" : "Demo data"}</h3><p>${registered ? "Reset this workspace or permanently delete your local account and its data." : "Reset the workspace to its seeded state. This clears local messages, servers, and preferences."}</p></div>
      <div class="settings-danger-actions">
        <button class="btn btn-danger-soft" type="button" data-reset-demo><i class="bi bi-arrow-counterclockwise"></i> ${registered ? "Reset my workspace" : "Reset demo workspace"}</button>
        ${
          registered
            ? `<form id="user-delete-form" class="settings-delete-form">
                <input class="form-control" id="delete-account-password" name="password" type="password" autocomplete="current-password" placeholder="Confirm with your password" aria-label="Password confirmation" required />
                <button class="btn btn-danger-soft" type="submit" data-delete-account><i class="bi bi-trash3"></i> Delete account</button>
              </form>`
            : ""
        }
      </div>
      <p class="form-hint" id="delete-form-status" role="status"></p>
    </section>
  `;
}

function renderProfile(state) {
  const user = state.data.users[state.data.currentUserId];
  return `
    ${sectionHeading("Your identity", "Profile", "A little context makes conversation warmer.")}
    <form id="user-profile-form" class="settings-form">
      <div class="profile-editor-preview">
        <div class="profile-editor-preview__banner" style="--profile-a:${user.bannerColor};--profile-b:${user.accent}">
          <div class="profile-editor-preview__avatar">${avatarMarkup(user, { size: "xl" })}</div>
        </div>
        <div class="profile-editor-preview__copy">
          <strong id="profile-preview-name">${escapeHtml(user.displayName)}</strong>
          <span>@${escapeHtml(user.username)}</span>
          <p id="profile-preview-bio">${escapeHtml(user.bio || "Add a short bio to introduce yourself.")}</p>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="profile-bio">About me</label>
        <textarea class="form-control" id="profile-bio" name="bio" rows="4" maxlength="190">${escapeHtml(user.bio)}</textarea>
        <div class="form-hint">190 characters maximum. Keep it human.</div>
      </div>
      <div class="settings-form-grid">
        <div class="form-group">
          <label class="form-label" for="profile-pronouns">Pronouns</label>
          <input class="form-control" id="profile-pronouns" name="pronouns" maxlength="40" value="${escapeHtml(user.pronouns)}" placeholder="she / her" />
        </div>
        <div class="form-group">
          <label class="form-label">Accent color</label>
          <div class="color-input-row">
            <input type="color" id="profile-accent" name="accent" value="${escapeHtml(user.accent)}" />
            <input type="color" id="profile-accent-alt" name="accentAlt" value="${escapeHtml(user.accentAlt)}" aria-label="Secondary accent color" />
          </div>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="profile-banner-color">Profile banner</label>
        <div class="color-input-row color-input-row--wide">
          <input type="color" id="profile-banner-color" name="bannerColor" value="${escapeHtml(user.bannerColor)}" />
          <div class="banner-swatches">
            ${["#4b3ca8", "#8d3168", "#1d5f83", "#855b28", "#653f91", "#1f705e"].map((color) => `<button type="button" class="banner-swatch" style="--swatch:${color}" data-banner-color="${color}" aria-label="Banner color ${color}"></button>`).join("")}
          </div>
        </div>
      </div>
      <div class="settings-save-row"><span>Your profile is visible in member lists and profile cards.</span><button class="btn btn-accent" type="submit"><i class="bi bi-check2"></i> Save profile</button></div>
    </form>
  `;
}

function renderVoice(state) {
  return `
    ${sectionHeading("Input and output", "Voice & Video", "Tune your setup before you join a room.")}
    <div class="settings-form-grid">
      <div class="form-group">
        <label class="form-label" for="voice-input-device">Microphone</label>
        <select class="form-select" id="voice-input-device" data-device-kind="audioinput"><option value="">System default</option></select>
      </div>
      <div class="form-group">
        <label class="form-label" for="voice-output-device">Speaker / headphones</label>
        <select class="form-select" id="voice-output-device" data-device-kind="audiooutput"><option value="">System default</option></select>
      </div>
      <div class="form-group">
        <label class="form-label" for="voice-camera-device">Camera</label>
        <select class="form-select" id="voice-camera-device" data-device-kind="videoinput"><option value="">System default</option></select>
      </div>
      <div class="form-group">
        <label class="form-label" for="voice-screen-quality">Screen share quality</label>
        <select class="form-select" id="voice-screen-quality">
          <option value="720">720p · 30 fps</option>
          <option value="1080" selected>1080p · 60 fps</option>
          <option value="1440">1440p · 60 fps</option>
        </select>
      </div>
    </div>
    <div class="mic-test-card">
      <div class="mic-test-card__visual">
        <span class="mic-test-card__icon"><i class="bi bi-mic-fill"></i></span>
        <div class="mic-meter"><span id="mic-meter-fill"></span></div>
      </div>
      <div class="mic-test-card__copy">
        <strong>Test your microphone</strong>
        <p id="mic-test-status">We will show a live input meter. Nothing is recorded.</p>
      </div>
      <button class="btn btn-outline-light btn-sm" type="button" id="test-mic-button"><i class="bi bi-soundwave"></i> Test</button>
    </div>
    <div class="camera-test-card">
      <div class="camera-test-preview" id="camera-test-preview">
        <video id="camera-test-video" autoplay muted playsinline></video>
        <div class="camera-test-placeholder"><i class="bi bi-camera-video"></i><span>Camera preview</span></div>
      </div>
      <div class="camera-test-card__copy"><strong>Camera preview</strong><p>Check your framing before turning the camera on in a call.</p></div>
      <button class="btn btn-outline-light btn-sm" type="button" id="test-camera-button"><i class="bi bi-camera-video"></i> Test camera</button>
    </div>
    <div class="toggle-stack">
      ${toggleRow({ id: "voice-echo", label: "Echo cancellation", description: "Reduce feedback from speakers.", checked: true, icon: "bi-soundwave", dataAttribute: 'data-voice-toggle="echo"' })}
      ${toggleRow({ id: "voice-noise", label: "Noise suppression", description: "Filter steady background noise.", checked: true, icon: "bi-magic", dataAttribute: 'data-voice-toggle="noise"' })}
      ${toggleRow({ id: "voice-gain", label: "Automatic gain control", description: "Keep your level consistent.", checked: true, icon: "bi-sliders2", dataAttribute: 'data-voice-toggle="gain"' })}
    </div>
    <div class="settings-note"><i class="bi bi-shield-check"></i><p>Media is processed locally. Device selectors populate from the browser; in restricted environments NexCord keeps every control usable in simulation mode.</p></div>
  `;
}

function renderAppearance(state) {
  const themes = getThemeList();
  const scales = [
    { value: 90, label: "Compact" },
    { value: 100, label: "Default" },
    { value: 110, label: "Comfortable" },
  ];
  return `
    ${sectionHeading("Look and feel", "Appearance", "Shape the atmosphere without compromising clarity.")}
    <section class="settings-subsection">
      <div class="settings-subsection__heading"><h3>Theme</h3><p>Three considered dark surfaces. All share the same contrast hierarchy.</p></div>
      <div class="theme-grid">
        ${themes
          .map(
            (theme) => `<button class="theme-card ${state.ui.theme === theme.id ? "is-active" : ""}" type="button" data-theme-option="${theme.id}">
              <span class="theme-card__preview theme-card__preview--${theme.id}">
                <span class="theme-card__rail"></span>
                <span class="theme-card__side"></span>
                <span class="theme-card__main"><i></i><i></i><i></i></span>
                <span class="theme-card__dots">${theme.swatches.map((color) => `<i style="--swatch:${color}"></i>`).join("")}</span>
              </span>
              <span class="theme-card__copy"><strong>${theme.name}</strong><small>${theme.description}</small></span>
              <i class="bi bi-check2-circle theme-card__check"></i>
            </button>`,
          )
          .join("")}
      </div>
    </section>
    <section class="settings-subsection">
      <div class="settings-subsection__heading"><h3>Accent</h3><p>A single confident color for focus, action, and presence.</p></div>
      <div class="accent-grid">
        ${ACCENT_OPTIONS.map(
          (accent) => `<button class="accent-option ${state.ui.accent === accent.id ? "is-active" : ""}" type="button" data-accent-option="${accent.id}">
            <span style="--accent-swatch:${accent.color}"></span><strong>${accent.label}</strong><i class="bi bi-check2"></i>
          </button>`,
        ).join("")}
      </div>
    </section>
    <section class="settings-subsection">
      <div class="settings-subsection__heading"><h3>Message density</h3><p>Adjust reading scale and spacing for long sessions.</p></div>
      <div class="segmented-control">
        ${scales.map((scale) => `<button class="${state.ui.fontScale === scale.value ? "is-active" : ""}" type="button" data-font-scale="${scale.value}">${scale.label}<span>${scale.value}%</span></button>`).join("")}
      </div>
      <div class="toggle-stack">
        ${toggleRow({ id: "compact-mode", label: "Compact messages", description: "Tighter vertical rhythm and smaller avatars.", checked: state.ui.compact, icon: "bi-list-ul", dataAttribute: "data-appearance-toggle=\"compact\"" })}
        ${toggleRow({ id: "reduced-motion", label: "Reduce motion", description: "Disable non-essential transitions and smooth scrolling.", checked: state.ui.reducedMotion, icon: "bi-universal-access", dataAttribute: "data-appearance-toggle=\"motion\"" })}
      </div>
    </section>
  `;
}

function renderKeybinds() {
  const keybinds = [
    ["Open quick search", ["Ctrl", "K"]],
    ["Send message", ["Enter"]],
    ["New line", ["Shift", "Enter"]],
    ["Close modal, drawer, or menu", ["Esc"]],
    ["Toggle microphone", ["Ctrl", "Shift", "M"]],
    ["Toggle deafen", ["Ctrl", "Shift", "D"]],
    ["Open user settings", ["Ctrl", ","]],
    ["Jump to newest message", ["Shift", "PageDown"]],
  ];
  return `
    ${sectionHeading("Move quickly", "Keybinds", "The fastest way around the workspace.")}
    <div class="keybind-table">
      ${keybinds
        .map(
          ([label, keys]) => `<div class="keybind-row"><span>${escapeHtml(label)}</span><span class="keybind-keys">${keys.map((key) => `<kbd>${escapeHtml(key)}</kbd>`).join("<span>+</span>")}</span></div>`,
        )
        .join("")}
    </div>
    <div class="settings-note"><i class="bi bi-info-circle"></i><p>Shortcuts are fixed in this build. The modular shortcut service is ready for per-user rebinding in the production roadmap.</p></div>
  `;
}

function renderNotifications(state) {
  return `
    ${sectionHeading("Stay in the loop", "Notifications", "Decide what deserves your attention.")}
    <div class="toggle-stack">
      ${toggleRow({ id: "notify-sounds", label: "Notification sounds", description: "A subtle cue for new messages.", checked: state.ui.notifications.sounds, icon: "bi-volume-up", dataAttribute: 'data-notification-toggle="sounds"' })}
      ${toggleRow({ id: "notify-desktop", label: "Desktop notifications", description: "Show a system notification when NexCord is in the background.", checked: state.ui.notifications.desktop, icon: "bi-window-stack", dataAttribute: 'data-notification-toggle="desktop"' })}
      ${toggleRow({ id: "notify-mentions", label: "Mentions only", description: "Only alert me for direct mentions and replies.", checked: state.ui.notifications.mentionsOnly, icon: "bi-at", dataAttribute: 'data-notification-toggle="mentionsOnly"' })}
    </div>
    <div class="settings-note"><i class="bi bi-info-circle"></i><p>Desktop notifications require browser permission. When the app is focused, notifications stay inside the workspace as quiet toasts.</p></div>
    <section class="settings-subsection">
      <div class="settings-subsection__heading"><h3>Sounds</h3><p>Preview the current notification cue.</p></div>
      <button class="btn btn-outline-light btn-sm" type="button" data-preview-sound><i class="bi bi-play-fill"></i> Play preview</button>
    </section>
  `;
}

function renderSection(section, state) {
  if (section === "profile") return renderProfile(state);
  if (section === "voice") return renderVoice(state);
  if (section === "appearance") return renderAppearance(state);
  if (section === "keybinds") return renderKeybinds();
  if (section === "notifications") return renderNotifications(state);
  return renderAccount(state);
}

export function openUserSettingsModal(initialSection = null) {
  let activeSection = SETTINGS_SECTIONS.some((section) => section.id === initialSection)
    ? initialSection
    : "account";
  let micSession = null;
  let cameraSession = null;
  let activeModal = null;

  const stopMicTest = () => {
    if (!micSession) return;
    if (micSession.stream) {
      for (const track of micSession.stream.getTracks()) track.stop();
    }
    if (micSession.interval) window.clearInterval(micSession.interval);
    if (micSession.frame) window.cancelAnimationFrame(micSession.frame);
    if (micSession.context) micSession.context.close().catch(() => {});
    micSession = null;
    const fill = activeModal?.querySelector("#mic-meter-fill");
    if (fill) fill.style.width = "0%";
    const status = activeModal?.querySelector("#mic-test-status");
    if (status) status.textContent = "We will show a live input meter. Nothing is recorded.";
    const button = activeModal?.querySelector("#test-mic-button");
    if (button) button.innerHTML = '<i class="bi bi-soundwave"></i> Test';
  };

  const stopCameraTest = () => {
    if (!cameraSession) return;
    for (const track of cameraSession.getTracks()) track.stop();
    cameraSession = null;
    const video = activeModal?.querySelector("#camera-test-video");
    if (video) video.srcObject = null;
    const preview = activeModal?.querySelector("#camera-test-preview");
    if (preview) preview.classList.remove("has-stream");
    const button = activeModal?.querySelector("#test-camera-button");
    if (button) button.innerHTML = '<i class="bi bi-camera-video"></i> Test camera';
  };

  const user = store.state.data.users[store.state.data.currentUserId];
  const content = `
    <div class="settings-modal user-settings-modal">
      <header class="settings-modal__header">
        <div class="settings-user-identity">
          <span class="settings-user-identity__avatar">${avatarMarkup(user, { size: "md" })}</span>
          <div><span class="eyebrow">User settings</span><h2 data-settings-user-name>${escapeHtml(user.displayName)}</h2><p>@${escapeHtml(user.username)}</p></div>
        </div>
        ${closeButtonMarkup()}
      </header>
      <div class="settings-modal__layout">
        <nav class="settings-nav" aria-label="User settings sections">
          <span class="settings-nav__label">Account</span>
          ${SETTINGS_SECTIONS.slice(0, 2)
            .map(
              (section) => `<button class="settings-nav__item ${section.id === activeSection ? "is-active" : ""}" type="button" data-user-settings-section="${section.id}"><i class="bi ${section.icon}"></i><span>${section.label}</span><i class="bi bi-chevron-right"></i></button>`,
            )
            .join("")}
          <span class="settings-nav__label">App</span>
          ${SETTINGS_SECTIONS.slice(2)
            .map(
              (section) => `<button class="settings-nav__item ${section.id === activeSection ? "is-active" : ""}" type="button" data-user-settings-section="${section.id}"><i class="bi ${section.icon}"></i><span>${section.label}</span><i class="bi bi-chevron-right"></i></button>`,
            )
            .join("")}
          <div class="settings-nav__spacer"></div>
          <div class="settings-nav__footer">
            <span class="connection-orb ${store.state.runtime.socketConnected ? "is-live" : ""}"></span>
            <span>${store.state.runtime.connectionMode === "socket" ? "Live gateway" : "Local simulation"}</span>
          </div>
        </nav>
        <div class="settings-content" id="user-settings-content"></div>
      </div>
    </div>
  `;

  const wrapper = modalManager.open(content, {
    size: "full",
    centered: false,
    scrollable: false,
    className: "full-settings-modal",
    onHidden: () => {
      stopMicTest();
      stopCameraTest();
    },
    onShown: (modal) => {
      activeModal = modal;
      const contentRoot = modal.querySelector("#user-settings-content");

      const refreshIdentity = () => {
        const current = store.state.data.users[store.state.data.currentUserId];
        const nameNode = modal.querySelector("[data-settings-user-name]");
        const avatarNode = modal.querySelector(".settings-user-identity__avatar");
        if (nameNode) nameNode.textContent = current.displayName;
        if (avatarNode) avatarNode.innerHTML = avatarMarkup(current, { size: "md" });
      };

      const startSimulatedMeter = () => {
        const fill = modal.querySelector("#mic-meter-fill");
        const status = modal.querySelector("#mic-test-status");
        if (status) status.textContent = "Simulated input level — microphone access is unavailable.";
        let phase = 0;
        micSession = {
          interval: window.setInterval(() => {
            phase += 0.45;
            const value = 24 + Math.abs(Math.sin(phase)) * 46 + Math.random() * 18;
            if (fill) fill.style.width = `${Math.min(94, value)}%`;
          }, 90),
        };
      };

      const startMicTest = async () => {
        if (micSession) {
          stopMicTest();
          return;
        }
        const button = modal.querySelector("#test-mic-button");
        if (button) button.innerHTML = '<i class="bi bi-stop-fill"></i> Stop';
        if (!navigator.mediaDevices?.getUserMedia) {
          startSimulatedMeter();
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const context = new AudioContext();
          const analyser = context.createAnalyser();
          analyser.fftSize = 512;
          const source = context.createMediaStreamSource(stream);
          source.connect(analyser);
          const samples = new Uint8Array(analyser.fftSize);
          micSession = { stream, context, analyser, frame: 0 };
          const status = modal.querySelector("#mic-test-status");
          if (status) status.textContent = "Listening… speak normally and watch the level.";
          const fill = modal.querySelector("#mic-meter-fill");
          const tick = () => {
            if (!micSession) return;
            analyser.getByteTimeDomainData(samples);
            let sum = 0;
            for (const sample of samples) {
              const normalized = (sample - 128) / 128;
              sum += normalized * normalized;
            }
            const rms = Math.sqrt(sum / samples.length);
            const level = Math.min(96, Math.max(4, rms * 420));
            if (fill) fill.style.width = `${level}%`;
            micSession.frame = window.requestAnimationFrame(tick);
          };
          micSession.frame = window.requestAnimationFrame(tick);
        } catch {
          startSimulatedMeter();
        }
      };

      const startCameraTest = async () => {
        if (cameraSession) {
          stopCameraTest();
          return;
        }
        const button = modal.querySelector("#test-camera-button");
        if (button) button.innerHTML = '<i class="bi bi-stop-fill"></i> Stop';
        if (!navigator.mediaDevices?.getUserMedia) {
          const preview = modal.querySelector("#camera-test-preview");
          preview?.classList.add("has-stream");
          store.addToast({
            title: "Camera preview unavailable",
            message: "The browser does not expose a camera in this environment. The preview state is simulated.",
            type: "warning",
            icon: "bi-camera-video-off",
          });
          cameraSession = { simulated: true, getTracks: () => [] };
          return;
        }
        try {
          cameraSession = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          });
          const video = modal.querySelector("#camera-test-video");
          const preview = modal.querySelector("#camera-test-preview");
          if (video) video.srcObject = cameraSession;
          if (preview) preview.classList.add("has-stream");
          video?.play().catch(() => {});
        } catch {
          const preview = modal.querySelector("#camera-test-preview");
          preview?.classList.add("has-stream");
          cameraSession = { simulated: true, getTracks: () => [] };
          store.addToast({
            title: "Camera access blocked",
            message: "A placeholder preview is shown so the camera flow can still be tested.",
            type: "warning",
            icon: "bi-camera-video-off",
          });
        }
      };

      const populateDevices = async () => {
        if (!navigator.mediaDevices?.enumerateDevices) return;
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          for (const kind of ["audioinput", "audiooutput", "videoinput"]) {
            const select = modal.querySelector(`[data-device-kind="${kind}"]`);
            if (!select) continue;
            const options = devices.filter((device) => device.kind === kind);
            select.innerHTML =
              '<option value="">System default</option>' +
              options
                .map(
                  (device, index) =>
                    `<option value="${escapeHtml(device.deviceId)}">${escapeHtml(device.label || `${kind === "audioinput" ? "Microphone" : kind === "videoinput" ? "Camera" : "Speaker"} ${index + 1}`)}</option>`,
                )
                .join("");
          }
        } catch {
          // Device labels are optional; default selections remain usable.
        }
      };

      const bindSection = () => {
        if (activeSection === "voice") {
          populateDevices();
          modal.querySelector("#test-mic-button")?.addEventListener("click", startMicTest);
          modal.querySelector("#test-camera-button")?.addEventListener("click", startCameraTest);
        }
      };

      const render = () => {
        stopMicTest();
        stopCameraTest();
        contentRoot.innerHTML = renderSection(activeSection, store.state);
        modal.querySelectorAll("[data-user-settings-section]").forEach((button) => {
          button.classList.toggle("is-active", button.dataset.userSettingsSection === activeSection);
        });
        bindSection();
      };

      modal.addEventListener("click", (event) => {
        const navButton = event.target.closest("[data-user-settings-section]");
        if (navButton) {
          activeSection = navButton.dataset.userSettingsSection;
          store.setUserSettingsSection(activeSection);
          render();
          return;
        }

        const presenceButton = event.target.closest("[data-presence-status]");
        if (presenceButton) {
          store.setPresence(presenceButton.dataset.presenceStatus);
          render();
          return;
        }

        const themeButton = event.target.closest("[data-theme-option]");
        if (themeButton) {
          store.setTheme(themeButton.dataset.themeOption);
          modal.querySelectorAll("[data-theme-option]").forEach((button) => {
            button.classList.toggle("is-active", button === themeButton);
          });
          return;
        }

        const accentButton = event.target.closest("[data-accent-option]");
        if (accentButton) {
          store.setAccent(accentButton.dataset.accentOption);
          modal.querySelectorAll("[data-accent-option]").forEach((button) => {
            button.classList.toggle("is-active", button === accentButton);
          });
          return;
        }

        const fontButton = event.target.closest("[data-font-scale]");
        if (fontButton) {
          store.setFontScale(Number(fontButton.dataset.fontScale));
          modal.querySelectorAll("[data-font-scale]").forEach((button) => {
            button.classList.toggle("is-active", button === fontButton);
          });
          return;
        }

        const bannerSwatch = event.target.closest("[data-banner-color]");
        if (bannerSwatch) {
          const bannerInput = modal.querySelector("#profile-banner-color");
          if (bannerInput) {
            bannerInput.value = bannerSwatch.dataset.bannerColor;
            const previewBanner = modal.querySelector(".profile-editor-preview__banner");
            previewBanner?.style.setProperty("--profile-a", bannerSwatch.dataset.bannerColor);
          }
          return;
        }

        if (event.target.closest("[data-logout]")) {
          modalManager.close();
          openConfirmModal({
            eyebrow: "Sign out",
            title: "Sign out of NexCord?",
            message: "Your workspace stays saved in this browser. You can sign back in at any time.",
            confirmLabel: "Sign out",
            danger: false,
            icon: "bi-box-arrow-right",
            onConfirm: () => store.logout(),
          });
          return;
        }

        if (event.target.closest("[data-reset-demo]")) {
          modalManager.close();
          const registered = Boolean(store.account && !store.account.demo);
          openConfirmModal({
            eyebrow: "Reset workspace",
            title: registered ? "Reset your workspace?" : "Reset all demo data?",
            message: registered
              ? "This clears locally persisted messages, servers, and preferences for this account, then reloads the app. Your account stays intact."
              : "This clears locally persisted messages, servers, and preferences, then reloads the app.",
            confirmLabel: "Reset everything",
            danger: true,
            icon: "bi-arrow-counterclockwise",
            onConfirm: () => store.resetDemo(),
          });
          return;
        }

        if (event.target.closest("[data-preview-sound]")) {
          try {
            const context = new AudioContext();
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            oscillator.type = "sine";
            oscillator.frequency.setValueAtTime(660, context.currentTime);
            oscillator.frequency.exponentialRampToValueAtTime(880, context.currentTime + 0.12);
            gain.gain.setValueAtTime(0.0001, context.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.22);
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start();
            oscillator.stop(context.currentTime + 0.24);
            oscillator.addEventListener("ended", () => context.close());
          } catch {
            store.addToast({
              title: "Audio preview unavailable",
              message: "Your browser blocked the Web Audio preview.",
              type: "warning",
              icon: "bi-volume-mute",
            });
          }
          return;
        }
      });

      modal.addEventListener("change", (event) => {
        if (event.target.matches('[data-appearance-toggle="compact"]')) {
          store.setCompact(event.target.checked);
        }
        if (event.target.matches('[data-appearance-toggle="motion"]')) {
          store.setReducedMotion(event.target.checked);
        }
        const notificationToggle = event.target.closest("[data-notification-toggle]");
        if (notificationToggle) {
          const key = notificationToggle.dataset.notificationToggle;
          if (key === "desktop" && notificationToggle.checked) {
            if (!("Notification" in window)) {
              notificationToggle.checked = false;
              store.addToast({
                title: "Desktop notifications unavailable",
                message: "This browser does not support system notifications.",
                type: "warning",
                icon: "bi-window",
              });
              return;
            }
            if (Notification.permission === "default") {
              Notification.requestPermission().then((permission) => {
                if (permission !== "granted") notificationToggle.checked = false;
                store.setNotifications({ desktop: notificationToggle.checked });
              });
              return;
            }
            if (Notification.permission === "denied") {
              notificationToggle.checked = false;
              store.addToast({
                title: "Notifications blocked",
                message: "Allow notifications in your browser settings to use desktop alerts.",
                type: "warning",
                icon: "bi-bell-slash",
              });
              return;
            }
          }
          store.setNotifications({ [key]: notificationToggle.checked });
        }
      });

      modal.addEventListener("submit", async (event) => {
        if (event.target.id === "user-account-form") {
          event.preventDefault();
          const data = new FormData(event.target);
          const saved = store.updateCurrentUser({
            displayName: data.get("displayName"),
            username: data.get("username"),
            customStatus: data.get("customStatus"),
          });
          if (!saved) return;
          refreshIdentity();
          store.addToast({
            title: "Account updated",
            message: "Your profile changes are live.",
            type: "success",
            icon: "bi-check2-circle",
            duration: 2200,
          });
          return;
        }
        if (event.target.id === "user-password-form") {
          event.preventDefault();
          const form = event.target;
          const status = modal.querySelector("#password-form-status");
          const data = new FormData(form);
          const currentPassword = String(data.get("currentPassword") ?? "");
          const newPassword = String(data.get("newPassword") ?? "");
          const submit = form.querySelector('button[type="submit"]');
          if (submit) submit.disabled = true;
          if (status) {
            status.textContent = "Updating password…";
            status.classList.remove("is-error");
          }
          const result = await store.changePassword(currentPassword, newPassword);
          if (submit) submit.disabled = false;
          if (!result.ok) {
            if (status) {
              status.textContent = result.error;
              status.classList.add("is-error");
            }
            return;
          }
          form.reset();
          if (status) {
            status.textContent = "Password updated.";
            status.classList.remove("is-error");
          }
          store.addToast({
            title: "Password updated",
            message: "Use your new password the next time you sign in.",
            type: "success",
            icon: "bi-shield-check",
            duration: 2600,
          });
          return;
        }
        if (event.target.id === "user-delete-form") {
          event.preventDefault();
          const form = event.target;
          const status = modal.querySelector("#delete-form-status");
          const password = String(new FormData(form).get("password") ?? "");
          modalManager.close();
          openConfirmModal({
            eyebrow: "Delete account",
            title: "Delete your account permanently?",
            message:
              "This removes your local account, messages, servers, and preferences from this browser. This cannot be undone.",
            confirmLabel: "Delete account",
            danger: true,
            icon: "bi-trash3",
            onConfirm: async () => {
              const result = await store.deleteCurrentAccount(password);
              if (!result.ok) {
                store.addToast({
                  title: "Account not deleted",
                  message: result.error,
                  type: "warning",
                  icon: "bi-exclamation-circle",
                  duration: 4000,
                });
              }
            },
          });
          if (status) status.textContent = "";
          return;
        }
        if (event.target.id === "user-profile-form") {
          event.preventDefault();
          const data = new FormData(event.target);
          store.updateCurrentUser({
            bio: data.get("bio"),
            pronouns: data.get("pronouns"),
            accent: data.get("accent"),
            accentAlt: data.get("accentAlt"),
            bannerColor: data.get("bannerColor"),
          });
          refreshIdentity();
          store.addToast({
            title: "Profile updated",
            message: "Your new colors and bio are visible across NexCord.",
            type: "success",
            icon: "bi-palette",
            duration: 2400,
          });
          render();
          return;
        }
      });

      modal.addEventListener("input", (event) => {
        if (event.target.id === "profile-bio") {
          const preview = modal.querySelector("#profile-preview-bio");
          if (preview) preview.textContent = event.target.value || "Add a short bio to introduce yourself.";
        }
        if (event.target.id === "account-display-name") {
          const preview = modal.querySelector("#profile-preview-name");
          if (preview) preview.textContent = event.target.value || "Your name";
        }
        if (event.target.id === "profile-accent") {
          const banner = modal.querySelector(".profile-editor-preview__banner");
          banner?.style.setProperty("--profile-b", event.target.value);
        }
        if (event.target.id === "profile-banner-color") {
          const banner = modal.querySelector(".profile-editor-preview__banner");
          banner?.style.setProperty("--profile-a", event.target.value);
        }
      });

      render();
    },
  });

  return wrapper;
}
