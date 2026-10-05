/**
 * The shells the terminal slots of each tab opened, which end with the
 * tab: a slot's shell is named by its tab and the slot's id, so the same
 * slot in the same tab takes it up again while the platform holds it.
 */
const opened = new Map<string, Set<string>>();

/** The platform's id of the shell of a tab's terminal slot, noted as the
 *  tab's. */
export function slotShell(tab: string, slot: string): string {
  const id = `${tab}-${slot}`;
  const held = opened.get(tab) ?? new Set<string>();
  held.add(id);
  opened.set(tab, held);
  return id;
}

/** The shells a tab's terminal slots opened, forgotten as the tab goes. */
export function shellsOf(tab: string): string[] {
  const held = [...(opened.get(tab) ?? [])];
  opened.delete(tab);
  return held;
}
