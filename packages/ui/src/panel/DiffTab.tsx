/**
 * The diff view: a patch read out of a repository the person granted, in
 * one of the three scopes `git` answers, with the branches a comparison
 * may use. The picker offers the granted folders `git` answers for and
 * nothing else.
 */
import { useEffect, useRef, useState } from 'react';
import type { VcsDiff, VcsRefs, VcsRepo } from '@hearthscale/contract';
import { DiffView, parsePatch } from '../Diff.js';
import { commentOn, type ReviewComment } from './review.js';
import { BranchGlyph, ChevronDownGlyph, CloseGlyph, ReloadGlyph } from '../shell-icons.js';
import { MDivider, MItem, useFloatingTips } from '../ShellMenu.js';
import { baseName } from '../chat/tool-words.js';
import { StripButton } from './StripButton.js';
import type { DiffSource, PanelSource, PanelTab } from './types.js';

const SCOPE_LABEL: Record<DiffSource['scope'], string> = {
  working: 'Working tree',
  staged: 'Staged',
  branch: 'Compared with',
};

function scopeLabel(source: DiffSource): string {
  return source.scope === 'branch'
    ? `${SCOPE_LABEL.branch} ${source.base}`
    : SCOPE_LABEL[source.scope];
}

/** The changed files a patch leaves out, in words. */
function hiddenWords(count: number): string {
  return count === 1
    ? '1 changed file is not shown: it is in a folder that holds credentials or another program’s secrets.'
    : `${count} changed files are not shown: they are in folders that hold credentials or another program’s secrets.`;
}

/** A sentence in the middle of the panel: an empty state, or why there is
 *  nothing to read. */
function DiffNote({ text }: { text: string }) {
  return (
    <div className="hs-rview hs-panel-refusal">
      <div className="hs-panel-refusal-content">
        <BranchGlyph className="hs-panel-muted-icon" size={20} />
        <span className="hs-panel-refusal-text">{text}</span>
      </div>
    </div>
  );
}

function BarChoice({
  label,
  open,
  onClick,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <span
      onClick={onClick}
      className={`hs-hovbox-ink hs-inkmut hs-panel-picker${open ? ' hs-boxsel' : ''}`}
    >
      <span className="hs-panel-branch-name">{label}</span>
      <ChevronDownGlyph className="hs-panel-fixed-icon" size={10} />
    </span>
  );
}

export function DiffTab({
  tab,
  source,
  onPatch,
  onComment,
  onPatchRead,
}: {
  tab: PanelTab;
  source: PanelSource;
  onPatch: (patch: Partial<PanelTab>) => void;
  onComment: (comment: ReviewComment) => void;
  onPatchRead: (source: DiffSource, patch: string) => void;
}) {
  const [repos, setRepos] = useState<VcsRepo[]>([]);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [read, setRead] = useState<VcsDiff | { error: string } | null>(null);
  const [refs, setRefs] = useState<VcsRefs | null>(null);
  const [menu, setMenu] = useState<'repo' | 'scope' | null>(null);
  const [asked, setAsked] = useState(0);
  /** The next read asks the host for the repositories anew. */
  const refreshing = useRef(false);
  const diff = tab.source;
  const tips = useFloatingTips();
  const pathsTip = tips('paths', diff?.paths?.join('\n'));

  useEffect(() => {
    let live = true;
    const again = refreshing.current;
    refreshing.current = false;
    void source.repos(again).then(
      (list) => {
        if (!live) return;
        setRepos(list);
        setRepoError(null);
      },
      (e: unknown) => live && setRepoError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [source, asked]);

  // The granted folders change with the grants; the list is read again.
  useEffect(
    () =>
      source.events((event) => {
        if (event.type === 'grant.changed') setAsked((n) => n + 1);
      }),
    [source],
  );

  // A tab the launcher opened names no repository, and reads the first
  // one the picker offers until the person picks another.
  useEffect(() => {
    if (!diff && repos.length > 0) onPatch({ source: { root: repos[0]!.root, scope: 'working' } });
  }, [diff, repos]);

  const key = diff
    ? [diff.root, diff.scope, diff.base ?? '', (diff.paths ?? []).join('\n')].join('\0')
    : '';
  useEffect(() => {
    if (!diff) return;
    let live = true;
    setRead(null);
    void source.diff(diff).then(
      (answer) => {
        if (!live) return;
        setRead(answer);
        onPatchRead(diff, answer.patch);
      },
      (e: unknown) => live && setRead({ error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [key, asked]);

  useEffect(() => {
    if (!diff) return;
    let live = true;
    void source.refs(diff.root).then(
      (answer) => live && setRefs(answer),
      () => live && setRefs(null),
    );
    return () => {
      live = false;
    };
  }, [diff?.root, asked]);

  /** An unmodified run's text: the file as the scope's new side holds it,
   *  which only the working scope reads from the working tree. */
  const loadFile = async (path: string): Promise<string> =>
    (await source.diffFile({ root: diff!.root, scope: diff!.scope, path })).text;

  const patch = read && 'patch' in read ? read : null;
  const parsed = patch ? parsePatch(patch.patch) : null;
  const shown = parsed?.kind === 'files' ? parsed.files.length : 0;

  return (
    <div className="hs-rview hs-changes-view">
      {diff && (
        <div className="hs-changes-toolbar">
          <span className="hs-browser-menu-anchor">
            <BarChoice
              label={baseName(diff.root)}
              open={menu === 'repo'}
              onClick={() => setMenu(menu === 'repo' ? null : 'repo')}
            />
            {menu === 'repo' && (
              <div className="hs-panel-picker-popover" onMouseLeave={() => setMenu(null)}>
                <div className="hs-menu hs-panel-menu hs-panel-action-menu">
                  {repos.map((repo) => (
                    <MItem
                      key={repo.root}
                      label={baseName(repo.root)}
                      sub={repo.branch || repo.root}
                      selected={repo.root === diff.root}
                      onClick={() => {
                        setMenu(null);
                        onPatch({
                          source: {
                            root: repo.root,
                            scope: diff.scope,
                            ...(diff.base && { base: diff.base }),
                          },
                        });
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </span>
          <span className="hs-browser-menu-anchor">
            <BarChoice
              label={scopeLabel(diff)}
              open={menu === 'scope'}
              onClick={() => setMenu(menu === 'scope' ? null : 'scope')}
            />
            {menu === 'scope' && (
              <div className="hs-panel-picker-popover" onMouseLeave={() => setMenu(null)}>
                <div className="hs-menu hs-panel-menu hs-panel-action-menu">
                  <MItem
                    label={SCOPE_LABEL.working}
                    selected={diff.scope === 'working'}
                    onClick={() => {
                      setMenu(null);
                      onPatch({ source: { root: diff.root, scope: 'working' } });
                    }}
                  />
                  <MItem
                    label={SCOPE_LABEL.staged}
                    selected={diff.scope === 'staged'}
                    onClick={() => {
                      setMenu(null);
                      onPatch({ source: { root: diff.root, scope: 'staged' } });
                    }}
                  />
                  <MDivider />
                  {(refs?.branches ?? []).map((branch) => (
                    <MItem
                      key={branch}
                      label={`${SCOPE_LABEL.branch} ${branch}`}
                      selected={diff.scope === 'branch' && diff.base === branch}
                      disabled={branch === refs?.current}
                      onClick={() => {
                        setMenu(null);
                        onPatch({ source: { root: diff.root, scope: 'branch', base: branch } });
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </span>
          {diff.paths && diff.paths.length > 0 && (
            <span
              className="hs-hovbox-ink hs-inkdim hs-panel-action"
              onClick={() =>
                onPatch({
                  source: {
                    root: diff.root,
                    scope: diff.scope,
                    ...(diff.base && { base: diff.base }),
                  },
                })
              }
              {...pathsTip.hover}
            >
              {diff.paths.length} {diff.paths.length === 1 ? 'file' : 'files'}
              <CloseGlyph size={9} />
              {pathsTip.tip}
            </span>
          )}
          <span className="hs-flex-spacer" />
          <StripButton
            onClick={() => {
              refreshing.current = true;
              setAsked((n) => n + 1);
            }}
          >
            <ReloadGlyph size={13} />
          </StripButton>
        </div>
      )}
      {!diff ? (
        <DiffNote
          text={
            repoError ??
            'No repository here yet. Grant a folder that is a git repository to read its changes.'
          }
        />
      ) : read === null ? null : 'error' in read ? (
        <DiffNote text={read.error} />
      ) : read.patch.trim() === '' ? (
        <DiffNote
          text={read.hidden > 0 ? hiddenWords(read.hidden) : 'Nothing has changed here yet.'}
        />
      ) : (
        <>
          {read.truncated && (
            <span className="hs-panel-warning">
              This patch is larger than the viewer reads. Showing the first {shown}{' '}
              {shown === 1 ? 'file' : 'files'}.
            </span>
          )}
          {read.hidden > 0 && <span className="hs-panel-warning">{hiddenWords(read.hidden)}</span>}
          <DiffView
            patch={read.patch}
            loadFile={loadFile}
            onComment={(selection) =>
              onComment(commentOn(diff!.root, scopeLabel(diff!), selection))
            }
          />
        </>
      )}
    </div>
  );
}
