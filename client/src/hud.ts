import { boxity, displayName, type BoxityUser, type ReservedArea } from "./boxity";
import { SHOP_OPEN } from "./shop";

/** Everything the HUD can ask the game to do. */
export interface HudActions {
  buySpeedBoost(): Promise<void>;
  watchAdForJumpBoost(): Promise<void>;
}

function button(label: string, className: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = `hud-button ${className}`;
  element.textContent = label;
  return element;
}

/** Space between the game's HUD and Boxity's own controls. */
const GAP = 8;

/**
 * The game's own HUD: player name, coins, shop and rewarded ad in the
 * top-right corner, plus status/toast/error layers. Boxity draws the menu,
 * chat, emotes, avatar editor, invites and sign-in itself (docs: Platform UI rules), so
 * the HUD has no buttons for those and stays out of the areas Boxity covers.
 */
export class Hud {
  readonly root: HTMLElement;
  private readonly corner = document.createElement("div");
  private readonly account = document.createElement("div");
  private readonly coins = document.createElement("div");
  private readonly eventTag = document.createElement("div");
  private readonly status = document.createElement("div");
  private readonly toasts = document.createElement("div");
  private readonly adButton: HTMLButtonElement;
  private readonly error = document.createElement("div");

  constructor(host: HTMLElement, private readonly actions: HudActions) {
    this.root = host;
    this.corner.className = "hud-corner";
    const top = document.createElement("div");
    top.className = "hud-top";
    this.account.className = "hud-account";
    this.coins.className = "hud-coins";
    this.coins.textContent = "0 coins";
    this.eventTag.className = "hud-event";
    this.eventTag.hidden = true;
    top.append(this.account, this.coins, this.eventTag);

    const actionsRow = document.createElement("div");
    actionsRow.className = "hud-actions";
    const shop = button("Speed boost", "hud-shop");
    shop.addEventListener("click", () => void this.actions.buySpeedBoost());
    this.adButton = button("Watch ad: jump boost", "hud-ad");
    this.adButton.addEventListener("click", () => void this.actions.watchAdForJumpBoost());
    actionsRow.append(...(SHOP_OPEN ? [shop] : []), this.adButton);
    this.corner.append(top, actionsRow);

    this.status.className = "hud-status";
    this.toasts.className = "hud-toasts";
    this.error.className = "hud-error";
    this.error.hidden = true;
    host.append(this.corner, this.status, this.toasts, this.error);
    this.refreshAdButton();
    boxity().ui.onReservedAreasChange((areas) => this.avoid(areas));
    new ResizeObserver(() => this.avoid(boxity().ui.reservedAreas())).observe(this.corner);
  }

  /** Moves the top-right corner below Boxity's toolbar when the two would overlap (narrow screens). */
  private avoid(areas: ReservedArea[]): void {
    this.corner.style.top = "";
    const box = this.corner.getBoundingClientRect();
    const blocked = areas.filter(
      (area) => area.left < box.right && area.left + area.width > box.left && area.top < box.bottom && area.top + area.height > box.top
    );
    const below = Math.max(0, ...blocked.map((area) => area.top + area.height));
    if (below > 0) this.corner.style.top = `${below + GAP}px`;
    this.toasts.style.top = `${Math.max(64, below + GAP)}px`;
  }

  /** Shows the player's name from auth.onUserChanged; Boxity handles signing in and out. */
  setUser(user: BoxityUser | null): void {
    this.account.textContent = displayName(user);
  }

  /** What a live Boxity event changes, e.g. "2× Coins"; null hides it. Boxity draws the event banner itself. */
  setEventTag(text: string | null): void {
    this.eventTag.hidden = !text;
    this.eventTag.textContent = text ?? "";
  }

  setCoins(coins: number): void {
    this.coins.textContent = `${coins} coins`;
  }

  setStatus(text: string): void {
    this.status.textContent = text;
    this.status.hidden = !text;
  }

  toast(text: string): void {
    const toast = document.createElement("div");
    toast.className = "hud-toast";
    toast.textContent = text;
    this.toasts.append(toast);
    setTimeout(() => toast.remove(), 3_500);
  }

  /** A blocking error with a retry, e.g. the character could not load. */
  showError(message: string, retry: () => void): void {
    this.error.replaceChildren();
    const text = document.createElement("p");
    text.textContent = message;
    const again = button("Try again", "hud-retry");
    again.addEventListener("click", () => {
      this.error.hidden = true;
      retry();
    });
    this.error.append(text, again);
    this.error.hidden = false;
  }

  refreshAdButton(): void {
    this.adButton.hidden = !boxity().ads.isAvailable();
  }
}
