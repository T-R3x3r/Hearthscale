/**
 * The one funnel every event passes: the event streams read from here,
 * and the store, the turn runner and the catalogue write into it.
 */
import type { PlatformEvent } from '@hearthscale/contract';

export class EventBus {
  private readonly listeners = new Set<(event: PlatformEvent) => void>();

  emit(event: PlatformEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  subscribe(listener: (event: PlatformEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
