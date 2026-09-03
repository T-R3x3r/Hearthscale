/**
 * The transcript's activity marks: what a tool call, a thought or a summary
 * row wears in front of its words. Drawn from Lucide (ISC), 16 px at a
 * 1.8 stroke, so the whole vocabulary comes from one set.
 */
import type { CSSProperties } from 'react';
import {
  ArrowLeft,
  Brain,
  Camera,
  Check,
  ChevronDown,
  CircleAlert,
  Clock,
  Code,
  Eye,
  Globe,
  Hammer,
  Image,
  Keyboard,
  MousePointerClick,
  MoveVertical,
  Search,
  SquarePen,
  Terminal,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';

const ICONS = {
  back: ArrowLeft,
  brain: Brain,
  camera: Camera,
  check: Check,
  'chevron-down': ChevronDown,
  alert: CircleAlert,
  clock: Clock,
  code: Code,
  eye: Eye,
  globe: Globe,
  hammer: Hammer,
  image: Image,
  keyboard: Keyboard,
  click: MousePointerClick,
  scroll: MoveVertical,
  search: Search,
  pen: SquarePen,
  terminal: Terminal,
  wrench: Wrench,
  x: X,
} satisfies Record<string, LucideIcon>;

export type ChatIconName = keyof typeof ICONS;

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
  const Icon = ICONS[name];
  return <Icon size={size} strokeWidth={1.8} aria-hidden {...(style && { style })} />;
}
