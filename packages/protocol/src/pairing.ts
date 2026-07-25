import { z } from "zod";

/**
 * Pairing runs over HTTPS (not the WebSocket), device-code style:
 * the client requests a short code, the user enters it on the website,
 * the client polls until it receives a long-lived device token.
 */

export const pairInitResponseSchema = z.object({
  /** Short user-facing code, e.g. "7GX-K4P" */
  code: z.string().min(4),
  expiresAt: z.iso.datetime(),
  pollIntervalSeconds: z.int().positive(),
});
export type PairInitResponse = z.infer<typeof pairInitResponseSchema>;

export const pairPollResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending") }),
  z.object({
    status: z.literal("complete"),
    deviceId: z.uuid(),
    deviceToken: z.string().min(1),
  }),
  z.object({ status: z.literal("expired") }),
]);
export type PairPollResponse = z.infer<typeof pairPollResponseSchema>;
