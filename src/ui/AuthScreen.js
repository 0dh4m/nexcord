import {
  hasRegisteredAccounts,
  login,
  registerAccount,
  startDemoSession,
} from "../core/auth.js";
import { escapeHtml } from "../core/utils.js";

function fieldMarkup({ id, label, type = "text", autocomplete, placeholder, icon, hint, value = "" }) {
  const isPassword = type === "password";
  return `<div class="auth-field" data-field="${id}">
    <label class="auth-label" for="auth-${id}">${escapeHtml(label)}</label>
    <div class="auth-input">
      <i class="bi ${icon}" aria-hidden="true"></i>
      <input
        class="auth-control"
        id="auth-${id}"
        name="${id}"
        type="${type}"
        autocomplete="${autocomplete}"
        placeholder="${escapeHtml(placeholder)}"
        value="${escapeHtml(value)}"
        ${isPassword ? 'minlength="8" maxlength="128"' : ""}
        required
      />
      ${
        isPassword
          ? `<button class="auth-reveal" type="button" data-toggle-password="${id}" aria-label="Show password"><i class="bi bi-eye"></i></button>`
          : ""
      }
    </div>
    ${hint ? `<p class="auth-hint">${escapeHtml(hint)}</p>` : ""}
  </div>`;
}

function loginFields() {
  return `
    ${fieldMarkup({
      id: "identifier",
      label: "Username or email",
      autocomplete: "username",
      placeholder: "aria or you@example.com",
      icon: "bi-person",
    })}
    ${fieldMarkup({
      id: "password",
      label: "Password",
      type: "password",
      autocomplete: "current-password",
      placeholder: "Your password",
      icon: "bi-lock",
    })}
  `;
}

function registerFields() {
  return `
    <div class="auth-field-row">
      ${fieldMarkup({
        id: "displayName",
        label: "Display name",
        autocomplete: "name",
        placeholder: "Maya Chen",
        icon: "bi-person-badge",
      })}
      ${fieldMarkup({
        id: "username",
        label: "Username",
        autocomplete: "username",
        placeholder: "maya",
        icon: "bi-at",
        hint: "3–32 characters: letters, numbers, dots, dashes.",
      })}
    </div>
    ${fieldMarkup({
      id: "email",
      label: "Email",
      type: "email",
      autocomplete: "email",
      placeholder: "you@example.com",
      icon: "bi-envelope",
    })}
    ${fieldMarkup({
      id: "password",
      label: "Password",
      type: "password",
      autocomplete: "new-password",
      placeholder: "At least 8 characters",
      icon: "bi-lock",
      hint: "Use at least one letter and one number.",
    })}
    ${fieldMarkup({
      id: "confirmPassword",
      label: "Confirm password",
      type: "password",
      autocomplete: "new-password",
      placeholder: "Repeat your password",
      icon: "bi-shield-lock",
    })}
  `;
}

function brandMarkup() {
  return `
    <aside class="auth-brand">
      <div class="auth-brand__orb auth-brand__orb--one" aria-hidden="true"></div>
      <div class="auth-brand__orb auth-brand__orb--two" aria-hidden="true"></div>
      <div class="auth-brand__top">
        <span class="auth-logo" aria-hidden="true"><span></span><span></span><span></span></span>
        <span class="auth-wordmark">NexCord</span>
      </div>
      <div class="auth-brand__copy">
        <span class="eyebrow">A calmer place to gather</span>
        <h1>Your people,<br /><span>in sync.</span></h1>
        <p>Thoughtful conversations, shared focus, and a room that feels like yours — without the noise.</p>
        <ul class="auth-features">
          <li><i class="bi bi-chat-square-text"></i><span><strong>Rooms that feel alive</strong><small>Realtime chat, replies, reactions, and presence.</small></span></li>
          <li><i class="bi bi-camera-video"></i><span><strong>Voice, video, and screen share</strong><small>Drop in for a call or share what you are building.</small></span></li>
          <li><i class="bi bi-stars"></i><span><strong>A workspace of your own</strong><small>Start with a clean server and shape it as you go.</small></span></li>
        </ul>
      </div>
      <div class="auth-brand__footer">
        <span class="auth-status-dot"></span>
        <span>Local-first demo · accounts stay on this device</span>
      </div>
    </aside>
  `;
}

function panelMarkup(mode) {
  const creating = mode === "register";
  const accountExists = hasRegisteredAccounts();
  return `
    <main class="auth-panel">
      <div class="auth-card">
        <header class="auth-card__header">
          <span class="auth-card__mark" aria-hidden="true"><span></span><span></span><span></span></span>
          <span class="eyebrow">${creating ? "Make it yours" : "Good to see you"}</span>
          <h2>${creating ? "Create your account" : "Welcome back"}</h2>
          <p>${creating ? "A clean workspace, your name, and room to make something good." : "Sign in to pick up where you left off."}</p>
        </header>
        <div class="auth-tabs" role="tablist" aria-label="Account access">
          <button class="auth-tab ${creating ? "" : "is-active"}" type="button" role="tab" aria-selected="${!creating}" data-auth-mode="login">Sign in</button>
          <button class="auth-tab ${creating ? "is-active" : ""}" type="button" role="tab" aria-selected="${creating}" data-auth-mode="register">Create account</button>
        </div>
        <div class="auth-alert" role="alert" hidden></div>
        <form id="auth-form" class="auth-form" data-mode="${mode}" novalidate>
          ${creating ? registerFields() : loginFields()}
          <button class="auth-submit" type="submit" data-auth-submit>
            <span data-auth-submit-label>${creating ? "Create my workspace" : "Sign in"}</span>
            <i class="bi bi-arrow-right"></i>
          </button>
        </form>
        <div class="auth-divider"><span>or</span></div>
        <button class="auth-demo" type="button" data-demo>
          <i class="bi bi-play-circle"></i>
          <span><strong>Preview the demo workspace</strong><small>Explore the seeded Neon Foundry community as Aria Vale.</small></span>
          <i class="bi bi-chevron-right"></i>
        </button>
        <p class="auth-legal">
          ${accountExists ? "Accounts are stored only in this browser. " : "This is a local-first demo. "}
          Passwords are hashed with PBKDF2 before storage. Production deployments should use a real identity service.
        </p>
      </div>
    </main>
  `;
}

function setAlert(root, message, field = "") {
  const alert = root.querySelector(".auth-alert");
  if (!alert) return;
  alert.hidden = !message;
  alert.textContent = message || "";
  root.querySelectorAll(".auth-field").forEach((element) => {
    element.classList.toggle("has-error", Boolean(field) && element.dataset.field === field);
    const input = element.querySelector(".auth-control");
    if (input) input.setAttribute("aria-invalid", String(Boolean(field) && element.dataset.field === field));
  });
  if (field) {
    root.querySelector(`[data-field="${field}"] .auth-control`)?.focus();
  }
}

function setPending(root, pending) {
  const button = root.querySelector("[data-auth-submit]");
  const label = root.querySelector("[data-auth-submit-label]");
  if (!button) return;
  button.disabled = pending;
  button.classList.toggle("is-pending", pending);
  if (label) {
    label.textContent = pending
      ? "Working…"
      : root.querySelector("#auth-form")?.dataset.mode === "register"
        ? "Create my workspace"
        : "Sign in";
  }
}

function readForm(root) {
  const form = root.querySelector("#auth-form");
  if (!form) return null;
  const data = new FormData(form);
  return Object.fromEntries(data.entries());
}

function render(root, mode) {
  root.innerHTML = `<div class="auth-shell">${brandMarkup()}${panelMarkup(mode)}</div>`;
  root.dataset.mode = mode;
}

export function mountAuthScreen() {
  const root = document.getElementById("auth-root");
  if (!root) return;

  let mode = hasRegisteredAccounts() ? "login" : "register";
  render(root, mode);

  const reveal = () => {
    const boot = document.getElementById("boot-screen");
    root.hidden = false;
    document.body.classList.add("auth-ready");
    if (boot) {
      boot.classList.add("is-dismissed");
      window.setTimeout(() => boot.remove(), 520);
    }
  };
  requestAnimationFrame(reveal);
  window.setTimeout(reveal, 400);

  root.addEventListener("click", (event) => {
    const modeButton = event.target.closest("[data-auth-mode]");
    if (modeButton) {
      mode = modeButton.dataset.authMode === "register" ? "register" : "login";
      render(root, mode);
      root.querySelector(".auth-control")?.focus();
      return;
    }

    const revealButton = event.target.closest("[data-toggle-password]");
    if (revealButton) {
      const input = root.querySelector(`#auth-${revealButton.dataset.togglePassword}`);
      if (!input) return;
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      revealButton.setAttribute("aria-label", showing ? "Show password" : "Hide password");
      revealButton.innerHTML = `<i class="bi ${showing ? "bi-eye" : "bi-eye-slash"}"></i>`;
      input.focus();
      return;
    }

    if (event.target.closest("[data-demo]")) {
      startDemoSession();
      window.location.reload();
    }
  });

  root.addEventListener("submit", async (event) => {
    if (event.target.id !== "auth-form") return;
    event.preventDefault();
    const values = readForm(root);
    if (!values) return;
    setAlert(root, "");
    setPending(root, true);

    if (mode === "register") {
      if (values.password !== values.confirmPassword) {
        setAlert(root, "Those passwords do not match.", "confirmPassword");
        setPending(root, false);
        return;
      }
      const result = await registerAccount({
        displayName: values.displayName,
        username: values.username,
        email: values.email,
        password: values.password,
      });
      if (!result.ok) {
        setAlert(root, result.error, result.field ?? "");
        setPending(root, false);
        return;
      }
      window.location.reload();
      return;
    }

    const result = await login({
      identifier: values.identifier,
      password: values.password,
    });
    if (!result.ok) {
      setAlert(root, result.error, result.field ?? "");
      setPending(root, false);
      return;
    }
    window.location.reload();
  });
}
