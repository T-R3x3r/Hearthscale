/**
 * The composer: one glass box that keeps its shape. Drawers sit on its
 * top edge (requests, questions, the helpers at work, proposals, the `/`
 * and `@` menu); inside, the shelf, the editor, and the footer: attach
 * and the level first, then the model picker, the context ring, Stop and
 * Send. While a request
 * waits in a drawer, the editor is disabled with its own placeholder and
 * the footer holds Stop alone, which ends the turn and closes the request
 * unanswered. While a turn runs and the draft has words, Stop and Send
 * both show, and Send steers the running turn.
 */
import { forwardRef, type ReactNode } from 'react';
import { useNarrow } from '../narrow.js';
import type { JSONContent } from '@tiptap/core';
import type { FileIconSource } from '../fileIcons.js';
import { SendGlyph, StopGlyph } from '../shell-icons.js';
import { useFloatingTips } from '../ShellMenu.js';
import { PromptEditor, type EditorTrigger, type PromptEditorHandle } from './editor.js';

interface ComposerProps {
  /** The draft; the host keys the composer by its conversation, so a
   *  switch opens that conversation's draft. */
  draft: JSONContent | null;
  onDraftChange(draft: JSONContent, empty: boolean): void;
  /** The editor never takes the keyboard focus by itself. */
  quiet?: boolean;
  placeholder: string;
  /** A request waits in a drawer: the editor rests and the footer holds
   *  Stop alone. */
  answering: boolean;
  running: boolean;
  /** The Send button's words when it does something other than send a
   *  message, such as answer a question. */
  sendLabel?: string;
  /** Whether the draft or the shelf holds something to send. */
  ready: boolean;
  onSend(): void;
  onStop(): void;
  onKey(event: KeyboardEvent, empty: boolean): boolean;
  onTrigger(trigger: EditorTrigger | null): void;
  onFiles(files: File[]): void;
  /** The person changed the text while a dictation runs. */
  onDictationEdit(): void;
  /** The drawers on the top edge. */
  dock?: ReactNode;
  shelf?: ReactNode;
  /** What leads the footer: attach and the level control. */
  leading?: ReactNode;
  /** The model picker, after the room and before the tools. */
  models?: ReactNode;
  /** The context ring, before Stop and Send. */
  tools?: ReactNode;
  fileIcon?: FileIconSource;
}

/** The width under which the footer shows the level by its mark alone. */
const NARROW_PX = 360;

export const Composer = forwardRef<PromptEditorHandle, ComposerProps>(
  function Composer(props, ref) {
    const [box, narrow] = useNarrow(NARROW_PX);
    const tips = useFloatingTips();
    const stop = tips('stop', 'Stop');
    const sendLabel = props.sendLabel ?? (props.running ? 'Send to the running turn' : 'Send');
    const send = tips('send', sendLabel);
    const stopButton = props.running && (
      <button
        type="button"
        className="hs-composer-stop"
        aria-label="Stop"
        onClick={props.onStop}
        {...stop.hover}
      >
        <StopGlyph size={14} />
        {stop.tip}
      </button>
    );
    return (
      <div
        ref={box}
        className="hs-composer"
        data-answering={props.answering ? 'true' : undefined}
        data-narrow={narrow ? 'true' : undefined}
      >
        {props.dock && <div className="hs-composer-dock">{props.dock}</div>}
        <div className="hs-composer-main">
          {props.shelf}
          <PromptEditor
            ref={ref}
            draft={props.draft}
            {...(props.quiet && { quiet: true })}
            placeholder={props.placeholder}
            disabled={props.answering}
            onChange={props.onDraftChange}
            onTrigger={props.onTrigger}
            onKey={props.onKey}
            onFiles={props.onFiles}
            onDictationEdit={props.onDictationEdit}
            {...(props.fileIcon && { fileIcon: props.fileIcon })}
          />
          {props.answering && props.running && (
            <div className="hs-composer-footer">
              <span className="hs-composer-fill" />
              {stopButton}
            </div>
          )}
          {!props.answering && (
            <div className="hs-composer-footer">
              {props.leading}
              <span className="hs-composer-fill" />
              {props.models}
              {props.tools}
              {stopButton}
              {(!props.running || props.ready || props.sendLabel !== undefined) && (
                <button
                  type="button"
                  className="hs-composer-send"
                  aria-label={sendLabel}
                  disabled={!props.ready}
                  onClick={props.onSend}
                  {...send.hover}
                >
                  <SendGlyph size={17} />
                  {send.tip}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  },
);
