import { Modal } from "bootstrap";

export class ModalManager {
  constructor() {
    this.root = document.getElementById("modal-root");
    this.current = null;
  }

  get isOpen() {
    return Boolean(this.current);
  }

  open(content, options = {}) {
    this.close({ immediate: true });
    const {
      size = "md",
      centered = true,
      scrollable = false,
      className = "",
      onShown = null,
      onHidden = null,
      backdrop = true,
      keyboard = true,
    } = options;

    const wrapper = document.createElement("div");
    wrapper.className = `modal fade nex-modal ${className}`.trim();
    wrapper.tabIndex = -1;
    wrapper.setAttribute("aria-hidden", "true");
    wrapper.innerHTML = `
      <div class="modal-dialog ${centered ? "modal-dialog-centered" : ""} ${scrollable ? "modal-dialog-scrollable" : ""} modal-${size}">
        <div class="modal-content">${content}</div>
      </div>
    `;
    this.root.append(wrapper);

    const instance = new Modal(wrapper, {
      backdrop: backdrop === true ? true : backdrop,
      keyboard,
      focus: true,
    });

    this.current = {
      wrapper,
      instance,
      onHidden,
      closed: false,
    };

    wrapper.addEventListener(
      "shown.bs.modal",
      () => {
        onShown?.(wrapper);
      },
      { once: true },
    );

    wrapper.addEventListener(
      "hidden.bs.modal",
      () => {
        if (this.current?.wrapper === wrapper) {
          onHidden?.();
          this.current = null;
        }
        wrapper.remove();
      },
      { once: true },
    );

    instance.show();
    return wrapper;
  }

  close(options = {}) {
    if (!this.current) return;
    const { instance, wrapper, onHidden } = this.current;
    if (options.immediate) {
      try {
        instance.hide();
      } catch {
        // The modal may already be transitioning; removing the node is still safe.
      }
      wrapper.remove();
      onHidden?.();
      this.current = null;
      return;
    }
    instance.hide();
  }
}

export function closeButtonMarkup(label = "Close") {
  return `<button type="button" class="modal-close icon-button" data-bs-dismiss="modal" aria-label="${label}"><i class="bi bi-x-lg"></i></button>`;
}

export function modalHeaderMarkup({ eyebrow = "", title, description = "", icon = "bi-stars", action = "" }) {
  return `<header class="nex-modal__header">
    <span class="nex-modal__icon"><i class="bi ${icon}"></i></span>
    <div class="nex-modal__heading">
      ${eyebrow ? `<span class="eyebrow">${eyebrow}</span>` : ""}
      <h2>${title}</h2>
      ${description ? `<p>${description}</p>` : ""}
    </div>
    ${action}
    ${closeButtonMarkup()}
  </header>`;
}

export function modalFooterMarkup({ cancel = "Cancel", confirm = "Continue", confirmClass = "btn-accent", confirmId = "", extra = "" }) {
  return `<footer class="nex-modal__footer">
    ${extra}
    <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">${cancel}</button>
    <button type="submit" class="btn ${confirmClass}" id="${confirmId}" form="modal-primary-form">${confirm}</button>
  </footer>`;
}

export const modalManager = new ModalManager();
