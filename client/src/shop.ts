/** Whether this game sells anything for Gems. Games that go through review cannot yet. */
export const SHOP_OPEN = false;

/** Never called while the shop is closed. */
export async function purchaseSpeedBoost(_sdk: unknown): Promise<{ success: boolean; error?: string }> {
  return { success: false };
}
