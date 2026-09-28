/**
 * The header parts every view of the shell's inner window draws: the press
 * that folds the sidebar, and the trail a mode (Settings, Docs, the
 * Marketplace) shows after its home mark. Escape leaves a mode unless
 * something in front of it answered the key first.
 */
import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { SideNarrowGlyph, SideWideGlyph } from './shell-icons.js';
import { Tip } from './ShellMenu.js';

/** The header's first press: it folds the sidebar to its rail and back.
 *  `chip` names the key combination bound to it. @category Shell */
export function SidebarToggle({
  collapsed,
  onToggle,
  chip,
}: {
  collapsed: boolean;
  onToggle: () => void;
  chip?: string | undefined;
}) {
  return (
    <span className="hs-tipwrap hs-hovmut hs-toolbar-button" onClick={onToggle}>
      {collapsed ? <SideNarrowGlyph size={16} /> : <SideWideGlyph size={16} />}
      <Tip style={{ top: 34, left: 0 }} title="Toggle sidebar" {...(chip && { chip })} />
    </span>
  );
}

/** A mode's home mark and name, which open its first page, then the trail
 *  to the page on screen. @category Shell */
export function ModeCrumbs({
  icon,
  label,
  onHome,
  crumbs,
}: {
  icon: ReactNode;
  label: string;
  onHome: () => void;
  /** The trail: a parent with `onOpen` is a press, one without it is
   *  text; the last step is the page on screen. */
  crumbs: { name: string; onOpen?: () => void }[];
}) {
  return (
    <>
      <span className="hs-hovbox hs-settings-home" onClick={onHome}>
        <span className="hs-settings-home-mark">{icon}</span>
        <span className="hs-toolbar-label">{label}</span>
      </span>
      {crumbs.map((crumb, i) => {
        const last = i === crumbs.length - 1;
        return (
          <Fragment key={`${i}|${crumb.name}`}>
            <span className="hs-breadcrumb-separator">/</span>
            {!last && crumb.onOpen ? (
              <button type="button" className="hs-settings-crumb-link" onClick={crumb.onOpen}>
                {crumb.name}
              </button>
            ) : (
              <span className="hs-settings-crumb" data-parent={last ? undefined : 'true'}>
                {crumb.name}
              </span>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

/** Runs `onEscape` for an Escape nothing else took: a dialog, a menu or a
 *  field that answers Escape itself prevents the key's default. */
export function useEscape(onEscape: () => void): void {
  const live = useRef(onEscape);
  live.current = onEscape;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) live.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
