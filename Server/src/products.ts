/** One thing this game sells for Gems. */
export interface Product {
  /** Permanent: lowercase letters, digits, `_` or `-`. */
  sku: string;
  name: string;
  description?: string;
  /** Gems. */
  price: number;
  /** An emoji, or a path on this game's own site such as `/ui/boost.png`. Shown as a circle: square art, subject centred. */
  icon?: string;
  /** `pass` is bought once and owned forever; `consumable` sells again and again. */
  kind: "pass" | "consumable";
}

export const SPEED_BOOST = "speed_boost";

/**
 * Everything this game sells, on its Boxity game page and in the game. The server
 * declares the full list when it starts; a product left out goes off sale.
 */
export const PRODUCTS: Product[] = [];

/** A reward for watching an ad on this game's Boxity page ("Watch Ads for Rewards"). */
export interface AdReward {
  /** Permanent: lowercase letters, digits or hyphens. */
  id: string;
  name: string;
  description?: string;
  icon?: string;
  /** Minutes between two of it, and how many a player may earn per day. */
  cooldownMinutes: number;
  dailyLimit: number;
}

export const JUMP_BOOST = "jump-boost";

/** Keep these small: the items for sale must stay worth buying. Empty hides the tab. */
export const AD_REWARDS: AdReward[] = [
  { id: JUMP_BOOST, name: "Jump Boost", description: "Jump higher for a minute.", icon: "🦘", cooldownMinutes: 10, dailyLimit: 5 },
];
