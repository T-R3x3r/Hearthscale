/**
 * The rail's words: the apps it lists, the rungs of the system ladder, and
 * what the rail tells its owner.
 */
import type { MouseEvent, ReactNode } from 'react';

/** An app on the rail: a square plate with its mark and a tip with its
 *  name. */
export interface RailApp {
  id: string;
  name: string;
  mark: ReactNode;
  /** At Bypass all permissions, which a warning mark on the plate and a
   *  chip in its tip show. */
  bypass?: boolean;
}

/** One rung of the system ladder, which unfolds upward from the rail's
 *  foot. */
export interface RailRung {
  id: string;
  label: string;
  /** The keys bound to what the rung does, beside its name in the tip. */
  keys?: string;
  icon: ReactNode;
  /** The solid kind, for what the person must see: the update that waits
   *  for them, and the sensors and actions apps use now. */
  solid?: boolean;
  /** Lit while what the rung opens is on screen. */
  active?: boolean;
  /** Held down while what it started runs. */
  pressed?: boolean;
  /** What the rung opens waits for the person, which a dot on the rung
   *  shows. */
  notice?: boolean;
  /** What a press does; a rung without it only shows a state, as the
   *  update does while it downloads. */
  onPress?: () => void;
}

export interface RailProps {
  /** What sits at the top, centred on the rail and on the top lane row. */
  top: ReactNode;
  /** The apps in the person's order. */
  apps: readonly RailApp[];
  /** The app whose plate is lit; null lights none. */
  active: string | null;
  onOpen: (app: string) => void;
  /** A plate's right click, which opens the app's menu at the plate. */
  onMenu: (app: string, e: MouseEvent<HTMLElement>) => void;
  /** A plate was dragged to a new place; the ids in the new order. */
  onReorder: (apps: string[]) => void;
  /** A plate's drag began or ended. While it lasts no guest may take the
   *  pointer. */
  onDragging: (dragging: boolean) => void;
  /** The ladder's rungs, top to bottom; the last one sits in the place
   *  the ladder folds into. */
  ladder: readonly RailRung[];
  /** A rung waits for the person, which a dot beside the folded ladder
   *  shows. */
  notice: boolean;
  onMarketplace: () => void;
}
