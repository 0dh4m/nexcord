import { escapeHtml } from "../../core/utils.js";
import { modalHeaderMarkup, modalManager } from "./ModalManager.js";

export function openConfirmModal({
  title = "Are you sure?",
  message,
  eyebrow = "Please confirm",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  icon = "bi-exclamation-triangle",
  onConfirm,
}) {
  const content = `
    <form id="confirm-modal-form">
      ${modalHeaderMarkup({
        eyebrow,
        title: escapeHtml(title),
        description: escapeHtml(message),
        icon,
      })}
      <footer class="nex-modal__footer">
        <button type="button" class="btn btn-ghost" data-bs-dismiss="modal">${escapeHtml(cancelLabel)}</button>
        <button type="submit" class="btn ${danger ? "btn-danger-soft" : "btn-accent"}">${escapeHtml(confirmLabel)}</button>
      </footer>
    </form>
  `;
  modalManager.open(content, {
    size: "sm",
    className: "confirm-modal",
    onShown: (modal) => {
      const form = modal.querySelector("#confirm-modal-form");
      window.setTimeout(() => form.querySelector('button[type="submit"]')?.focus(), 120);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        modalManager.close();
        onConfirm?.();
      });
    },
  });
}
