import { escapeHtml } from "../../core/utils.js";

export class Toasts {
  constructor(store) {
    this.store = store;
    this.root = document.getElementById("toast-root");
  }

  render() {
    const state = this.store.state;
    this.root.innerHTML = state.runtime.toasts
      .map(
        (toast) => `
          <div class="nex-toast nex-toast--${escapeHtml(toast.type)}" role="status">
            <span class="nex-toast__icon" aria-hidden="true"><i class="bi ${escapeHtml(toast.icon)}"></i></span>
            <div class="nex-toast__copy">
              <strong>${escapeHtml(toast.title)}</strong>
              <p>${escapeHtml(toast.message)}</p>
            </div>
            <button class="nex-toast__close" type="button" data-action="dismiss-toast" data-toast-id="${toast.id}" aria-label="Dismiss notification">
              <i class="bi bi-x-lg"></i>
            </button>
            <span class="nex-toast__progress" style="--toast-duration:${toast.duration ?? 3800}ms" aria-hidden="true"></span>
          </div>
        `,
      )
      .join("");
  }
}
