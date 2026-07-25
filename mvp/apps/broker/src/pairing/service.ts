import type { PairInitResponse, PairPollResponse } from "@hearthscale/protocol";
import type { Logger } from "../logger.js";
import type { Store } from "../store/index.js";
import { hashToken, mintDeviceToken, mintPairingCode } from "../tokens.js";

export interface PairingServiceOptions {
  store: Store;
  logger: Logger;
  codeTtlMs: number;
  pollIntervalSeconds: number;
}

export type ConfirmResult =
  | { ok: true; code: string }
  | { ok: false; reason: "not_found" | "expired" | "already_confirmed" };

/**
 * Device-code pairing. The client asks for a short code, the user types it
 * into the website while signed in, and the client polls until it gets a
 * long-lived device token — so the token never passes through the user's
 * clipboard, and the client needs no credentials of its own to start.
 *
 * Codes are single-use with a 10-minute TTL. The device token is minted at
 * poll time and handed over exactly once; only its hash is ever stored.
 */
export class PairingService {
  readonly #store: Store;
  readonly #log: Logger;
  readonly #codeTtlMs: number;
  readonly #pollIntervalSeconds: number;

  constructor(options: PairingServiceOptions) {
    this.#store = options.store;
    this.#log = options.logger.child({ component: "pairing" });
    this.#codeTtlMs = options.codeTtlMs;
    this.#pollIntervalSeconds = options.pollIntervalSeconds;
  }

  /** Step 1 — the client requests a code to show the user. */
  async init(now: Date = new Date()): Promise<PairInitResponse> {
    const code = await this.#mintUnusedCode();
    const expiresAt = new Date(now.getTime() + this.#codeTtlMs);

    await this.#store.createPairingCode({
      code,
      status: "pending",
      userId: null,
      deviceName: null,
      createdAt: now,
      expiresAt,
    });

    this.#log.info({ code, expiresAt }, "issued pairing code");
    return {
      code,
      expiresAt: expiresAt.toISOString(),
      pollIntervalSeconds: this.#pollIntervalSeconds,
    };
  }

  /** Step 2 — the web app calls this once the signed-in user enters the code. */
  async confirm(
    rawCode: string,
    userId: string,
    deviceName?: string | null,
    now: Date = new Date(),
  ): Promise<ConfirmResult> {
    const code = normalizeCode(rawCode);
    const record = await this.#store.getPairingCode(code);
    if (!record) return { ok: false, reason: "not_found" };

    if (record.expiresAt.getTime() <= now.getTime()) {
      await this.#store.deletePairingCode(code);
      return { ok: false, reason: "expired" };
    }
    // Single-use in both directions: a code already claimed by one account
    // can't be re-pointed at another.
    if (record.status === "confirmed") return { ok: false, reason: "already_confirmed" };

    await this.#store.updatePairingCode(code, {
      status: "confirmed",
      userId,
      deviceName: deviceName ?? null,
    });

    this.#log.info({ code, userId }, "pairing code confirmed");
    return { ok: true, code };
  }

  /**
   * Step 3 — the client polls until the code is confirmed, then receives its
   * device identity. The code is consumed here, so the token is deliverable
   * exactly once; if that one response is lost the user simply pairs again.
   */
  async poll(rawCode: string, now: Date = new Date()): Promise<PairPollResponse> {
    const code = normalizeCode(rawCode);
    const record = await this.#store.getPairingCode(code);

    // Unknown and consumed codes are reported the same way: a caller can't
    // learn whether a code it doesn't own ever existed.
    if (!record) return { status: "expired" };

    if (record.expiresAt.getTime() <= now.getTime()) {
      await this.#store.deletePairingCode(code);
      return { status: "expired" };
    }

    if (record.status === "pending" || !record.userId) return { status: "pending" };

    const deviceToken = mintDeviceToken();
    const device = await this.#store.createDevice({
      userId: record.userId,
      name: record.deviceName,
      tokenHash: hashToken(deviceToken),
    });
    await this.#store.deletePairingCode(code);

    this.#log.info({ code, deviceId: device.id, userId: record.userId }, "device paired");
    return { status: "complete", deviceId: device.id, deviceToken };
  }

  /** Codes are short, so a collision is unlikely but not impossible. */
  async #mintUnusedCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = mintPairingCode();
      if (!(await this.#store.getPairingCode(candidate))) return candidate;
    }
    throw new Error("could not allocate an unused pairing code");
  }
}

/**
 * Accept what a human actually types: lower case, missing dash, stray spaces.
 * "7gx k4p" and "7GXK4P" are the same code as "7GX-K4P".
 */
export function normalizeCode(input: string): string {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length !== 6) return cleaned;
  return `${cleaned.slice(0, 3)}-${cleaned.slice(3)}`;
}
