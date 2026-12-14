import mongoose, { Schema } from "mongoose";
import { config } from "./config.js";

/** What the server remembers about one player between sessions. */
export interface PlayerSave {
  userId: string;
  coins: number;
  goals: number;
}

/** A Gems purchase collected from Boxity. */
export interface PurchaseGrant {
  transactionId: string;
  userId: string;
  sku: string;
  applied: boolean;
}

const saveSchema = new Schema<PlayerSave>({
  userId: { type: String, required: true, unique: true },
  coins: { type: Number, default: 0 },
  goals: { type: Number, default: 0 },
});

const grantSchema = new Schema<PurchaseGrant>({
  transactionId: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  sku: { type: String, required: true },
  applied: { type: Boolean, default: false },
});

const SaveModel = mongoose.model<PlayerSave>("PlayerSave", saveSchema);
const GrantModel = mongoose.model<PurchaseGrant>("PurchaseGrant", grantSchema);

const memorySaves = new Map<string, PlayerSave>();
const memoryGrants = new Map<string, PurchaseGrant>();
let connected = false;

/**
 * Connects to the database Boxity hosting gives this game (MONGODB_URI). Without
 * it the server keeps everything in memory, which is fine locally and loses
 * progress on restart.
 */
export async function connectWallet(): Promise<void> {
  if (!config.MONGODB_URI) {
    console.warn("[wallet] MONGODB_URI not set: progress is kept in memory only");
    return;
  }
  try {
    await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 8_000 });
    connected = true;
  } catch (error) {
    console.error("[wallet] database unavailable, keeping progress in memory:", (error as Error).message);
  }
}

export async function loadSave(userId: string): Promise<PlayerSave> {
  if (connected) {
    const found = await SaveModel.findOne({ userId }).lean();
    if (found) return { userId, coins: found.coins, goals: found.goals };
  }
  return memorySaves.get(userId) ?? { userId, coins: 0, goals: 0 };
}

export async function storeSave(save: PlayerSave): Promise<void> {
  memorySaves.set(save.userId, { ...save });
  if (!connected) return;
  await SaveModel.updateOne({ userId: save.userId }, { $set: { coins: save.coins, goals: save.goals } }, { upsert: true });
}

/** Records a confirmed purchase once; replays of the same transaction are ignored. */
export async function recordGrant(grant: Omit<PurchaseGrant, "applied">): Promise<void> {
  if (connected) {
    await GrantModel.updateOne(
      { transactionId: grant.transactionId },
      { $setOnInsert: { ...grant, applied: false } },
      { upsert: true },
    );
    return;
  }
  if (!memoryGrants.has(grant.transactionId)) memoryGrants.set(grant.transactionId, { ...grant, applied: false });
}

/** Takes every confirmed, not-yet-applied purchase for a player, marking them applied. */
export async function takeGrants(userId: string): Promise<PurchaseGrant[]> {
  if (connected) {
    const pending = await GrantModel.find({ userId, applied: false }).lean();
    const taken: PurchaseGrant[] = [];
    for (const grant of pending) {
      const result = await GrantModel.updateOne({ transactionId: grant.transactionId, applied: false }, { $set: { applied: true } });
      if (result.modifiedCount === 1) taken.push({ ...grant, applied: true });
    }
    return taken;
  }
  const taken = [...memoryGrants.values()].filter((grant) => grant.userId === userId && !grant.applied);
  for (const grant of taken) grant.applied = true;
  return taken;
}
