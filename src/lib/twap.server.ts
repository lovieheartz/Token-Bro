import { getPool } from "@/lib/database";
import { EventEmitter } from "events";

export const twapEvents = new EventEmitter();

export type BotStatus = "idle" | "running" | "paused" | "stopped" | "completed";

export interface TwapBotRecord {
  id: number;
  public_key: string;
  token_pair: string;
  total_quantity: number;
  executed_quantity: number;
  status: BotStatus;
  parameters: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export async function createBot(
  publicKey: string,
  tokenPair: string,
  totalQuantity: number,
  parameters: Record<string, unknown>
): Promise<TwapBotRecord> {
  const pool = getPool();
  const result = await pool.query(
    `
INSERT INTO twap_bots (public_key, token_pair, total_quantity, parameters)
VALUES ($1, $2, $3, $4)
RETURNING *;
    `,
    [publicKey, tokenPair, totalQuantity, JSON.stringify(parameters)]
  );
  const updated = result.rows[0];
  twapEvents.emit("status", { type: "status", botId: updated.id, status: updated.status });
  return updated;
}

export async function listBots(): Promise<TwapBotRecord[]> {
  const pool = getPool();
  const result = await pool.query(
    `SELECT * FROM twap_bots ORDER BY created_at DESC;`
  );
  return result.rows;
}

export async function getBot(id: number): Promise<TwapBotRecord | null> {
  const pool = getPool();
  const result = await pool.query(
    `SELECT * FROM twap_bots WHERE id = $1;`,
    [id]
  );
  return result.rows[0] || null;
}

export async function updateBotStatus(
  id: number,
  status: BotStatus
): Promise<TwapBotRecord> {
  const pool = getPool();
  const result = await pool.query(
    `
UPDATE twap_bots
SET status = $2, updated_at = NOW()
WHERE id = $1
RETURNING *;
    `,
    [id, status]
  );
  const updated = result.rows[0];
  twapEvents.emit("status", { type: "status", botId: updated.id, status: updated.status });
  return updated;
}
export async function incrementExecutedQuantity(
  id: number,
  amount: number
): Promise<TwapBotRecord> {
  const pool = getPool();
  const result = await pool.query(
     `UPDATE twap_bots
     SET executed_quantity =
         LEAST(total_quantity, executed_quantity + $2),
       updated_at = NOW()
     WHERE id = $1
     RETURNING *;`,
    [id, amount]
  );
  const updated = result.rows[0];
  twapEvents.emit("executed", { type: "executed", botId: updated.id, executed_quantity: updated.executed_quantity });
  return updated;
}

// Delete a TWAP bot record
export async function deleteBot(id: number): Promise<void> {
  const pool = getPool();
  await pool.query(
    `DELETE FROM twap_bots WHERE id = $1;`,
    [id]
  );
}