import { usageId, type Database } from '@hearthscale/db';
import { generateId } from 'better-auth';
import { eq } from 'drizzle-orm';

/** The account's usage id, which its usage events carry in place of the
 *  account's own id; the first read makes it. */
export async function usageIdOf(db: Database, userId: string): Promise<string> {
  const [kept] = await db
    .select({ id: usageId.id })
    .from(usageId)
    .where(eq(usageId.userId, userId));
  if (kept) return kept.id;
  // Of two first reads at once, the later insert returns the earlier one's id.
  const [made] = await db
    .insert(usageId)
    .values({ id: generateId(32), userId })
    .onConflictDoUpdate({ target: usageId.userId, set: { userId } })
    .returning({ id: usageId.id });
  return made!.id;
}
