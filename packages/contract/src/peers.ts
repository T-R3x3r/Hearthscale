/**
 * Rooms: an app on this platform and the same app on other computers,
 * joined by a ticket the person passes on, exchanging the messages the app
 * defines and nothing else. No file, process or credential of a platform
 * crosses a room, and no route of a platform answers a member.
 */

/** The most bytes one message's `data` takes as JSON text. */
export const PEER_MESSAGE_BYTES = 64 * 1024;

/** One room an app of this platform is in. A member is a platform in the
 *  room, named by its peer id, which is new for each room. The room ends
 *  for every member when its opener leaves; nothing of it is kept. */
export interface Room {
  /** The same on every member's platform. */
  id: string;
  app: string;
  /** What a person pastes on another computer to join the room. */
  ticket: string;
  /** This platform's peer id in the room. */
  me: string;
  /** The member that opened the room: the room ends when it leaves. */
  opener: string;
  /** The other members, in the order they came. */
  peers: string[];
}
