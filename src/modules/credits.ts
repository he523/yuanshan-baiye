import { $, $$ } from "./util";

export function initCredits(): void {
  const dialog = $<HTMLDialogElement>("[data-credits]");
  if (!dialog) return;

  const close = (): void => {
    if (dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  };

  $$<HTMLElement>("[data-credits-open]").forEach((button) => {
    button.addEventListener("click", () => {
      if (dialog.open) return;
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    });
  });

  $$<HTMLElement>("[data-credits-close]", dialog).forEach((button) => {
    button.addEventListener("click", close);
  });

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
}
