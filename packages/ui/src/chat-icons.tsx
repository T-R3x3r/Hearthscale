/**
 * The transcript's activity marks: what a tool call, a thought or a summary
 * row wears in front of its words. Remix Icon line variants, drawn from the
 * same path table as the shell's marks but under their own roles, so a
 * drop-in set's `chat/` folder replaces these alone through `setChatIconSet`
 * and the interface's marks stay as they were.
 */
import type { CSSProperties } from 'react';
import { iconStore, remixGlyph } from './shell-icons.js';

const chat = iconStore();

/** Puts a drop-in set's chat marks in front of the built-in ones, in place;
 *  null returns to the built-in marks alone. */
export const setChatIconSet = chat.set;

const mark = (role: string, name: string) => remixGlyph(chat, role, name);

const ICONS = {
  back: mark('back', 'arrow-left-line'),
  brain: mark('brain', 'brain-line'),
  camera: mark('camera', 'camera-line'),
  check: mark('check', 'check-line'),
  'chevron-down': mark('chevron-down', 'arrow-down-s-line'),
  alert: mark('alert', 'error-warning-line'),
  clock: mark('clock', 'time-line'),
  code: mark('code', 'code-line'),
  eye: mark('eye', 'eye-line'),
  globe: mark('globe', 'global-line'),
  hammer: mark('hammer', 'hammer-fill'),
  image: mark('image', 'image-line'),
  keyboard: mark('keyboard', 'keyboard-line'),
  click: mark('click', 'cursor-line'),
  scroll: mark('scroll', 'scroll-to-bottom-line'),
  search: mark('search', 'search-line'),
  pen: mark('pen', 'edit-box-line'),
  terminal: mark('terminal', 'terminal-line'),
  x: mark('x', 'close-line'),
  compact: mark('compact', 'contract-up-down-line'),
  agent: mark('agent', 'robot-2-line'),
  lightbulb: mark('lightbulb', 'lightbulb-line'),
  music: mark('music', 'music-2-line'),
  speech: mark('speech', 'voiceprint-line'),
  transcript: mark('transcript', 'closed-captioning-line'),
  connector: mark('connector', 'plug-line'),
  question: mark('question', 'question-line'),
  view: mark('view', 'layout-2-line'),
};

export type ChatIconName = keyof typeof ICONS;

/** The transcript's role names, in the order an app schema lists them. */
export const CHAT_ICON_NAMES = Object.keys(ICONS) as ChatIconName[];

/** One activity mark by name. @category Chat */
export function ChatIcon({
  name,
  size = 16,
  style,
}: {
  name: ChatIconName;
  size?: number;
  style?: CSSProperties;
}) {
  const Glyph = ICONS[name];
  return <Glyph size={size} {...(style && { style })} />;
}
