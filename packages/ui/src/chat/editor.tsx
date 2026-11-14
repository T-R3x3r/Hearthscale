/**
 * The composer's editor: plain paragraphs and line breaks, and one inline
 * chip per file, folder, skill or app item the person picked, which the
 * caret steps over as one unit. It reports the trigger the caret sits in (`/` at a
 * line start, `@` at a token start), hands every key to the host first,
 * and reads back as the text of a message with the parts its chips name.
 * A dictation writes its words as text where it began, and an edit of the
 * person's while it runs ends it.
 */
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Extension, mergeAttributes, Node, type JSONContent } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type NodeViewProps,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { MentionItem, UserPart } from '@hearthscale/contract';
import { AppIcon } from '../AppIcon.js';
import { useFloatingTips } from '../ShellMenu.js';
import { SystemIcon, type FileIconSource } from '../fileIcons.js';
import { DocGlyph, FolderGlyph, SkillGlyph } from '../shell-icons.js';
import { useAppIcon } from './ActivityRows.js';
import { baseName } from './tool-words.js';

/** What one chip names: a file or a folder, a skill, or an item of an
 *  app's `@` search. */
type ChipAttrs =
  | { kind: 'file'; root: string; path: string; dir: boolean }
  | { kind: 'skill'; name: string }
  | { kind: 'mention'; app: string; item: MentionItem };

/** The token the caret sits in and the range a pick replaces. */
export interface EditorTrigger {
  kind: 'file' | 'skill';
  query: string;
  from: number;
  to: number;
}

/** A message as the editor holds it: its text, and the parts its chips
 *  name, once each. */
interface EditorMessage {
  text: string;
  parts: Extract<UserPart, { kind: 'file' | 'skill' | 'mention' }>[];
}

export interface PromptEditorHandle {
  clear(): void;
  /** Puts text in place of the draft, the caret at its end. */
  setText(text: string): void;
  /** Writes the words a dictation has heard so far where it began, the
   *  caret's place at the first call, in place of the words it wrote
   *  before; null ends the dictation and takes its words away. */
  dictating(words: string | null): void;
  /** Ends a dictation: its final words take the place of the words it
   *  wrote, unless the person edited those. */
  settle(text: string): void;
  /** Replaces a trigger's range with a chip and the space after it. */
  insertChip(range: { from: number; to: number }, chip: ChipAttrs): void;
  deleteRange(range: { from: number; to: number }): void;
  read(): EditorMessage;
  /** Whether the editor holds nothing: no words and no chips. */
  isEmpty(): boolean;
}

interface PromptEditorProps {
  /** The draft. One the editor did not report itself replaces what it
   *  holds, the caret at its end, and takes the keyboard focus unless the
   *  editor is `quiet` or another text field holds the focus, as the
   *  editor of another composer of the same draft does. */
  draft: JSONContent | null;
  placeholder: string;
  disabled: boolean;
  /** The editor never takes the keyboard focus by itself. */
  quiet?: boolean;
  onChange(draft: JSONContent, empty: boolean): void;
  onTrigger(trigger: EditorTrigger | null): void;
  /** Every key goes to the host first; true when it took the key. */
  onKey(event: KeyboardEvent, empty: boolean): boolean;
  /** Files pasted into the editor. */
  onFiles(files: File[]): void;
  /** The person changed the text while a dictation runs. */
  onDictationEdit(): void;
  fileIcon?: FileIconSource;
}

/** A draft that holds plain text, one paragraph per line. */
export function textDraft(text: string): JSONContent {
  return {
    type: 'doc',
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      ...(line && { content: [{ type: 'text', text: line }] }),
    })),
  };
}

/** A skill's name in words, as the platform titles its skill rows:
 *  "summarise-notes" is "Summarise notes". */
export function skillTitle(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The text a chip reads as inside a message. */
export function chipText(chip: ChipAttrs): string {
  if (chip.kind === 'mention') return `@${chip.item.title ?? chip.item.name}`;
  return chip.kind === 'skill' ? `/${chip.name}` : `@${baseName(chip.path)}`;
}

const IconSource = createContext<FileIconSource | undefined>(undefined);

function attrsOf(node: PmNode): ChipAttrs {
  const a = node.attrs as {
    kind: string;
    root: string;
    path: string;
    dir: boolean;
    name: string;
    app: string;
    uri: string;
    title: string;
    mimeType: string;
  };
  if (a.kind === 'mention') {
    return {
      kind: 'mention',
      app: a.app,
      item: {
        uri: a.uri,
        name: a.name,
        ...(a.title && { title: a.title }),
        ...(a.mimeType && { mimeType: a.mimeType }),
      },
    };
  }
  return a.kind === 'skill'
    ? { kind: 'skill', name: a.name }
    : { kind: 'file', root: a.root, path: a.path, dir: a.dir };
}

/** A chip as the attributes the document keeps. */
function nodeAttrs(chip: ChipAttrs): Record<string, unknown> {
  if (chip.kind === 'mention') {
    return {
      kind: 'mention',
      app: chip.app,
      uri: chip.item.uri,
      name: chip.item.name,
      title: chip.item.title ?? '',
      mimeType: chip.item.mimeType ?? '',
    };
  }
  return chip.kind === 'skill'
    ? { kind: 'skill', name: chip.name }
    : { kind: 'file', root: chip.root, path: chip.path, dir: chip.dir };
}

/** The inside of an app item's chip, in the composer and in a sent
 *  prompt alike: its app's own icon, as the `@` list shows it, and its
 *  name. */
export function MentionLabel({ app, item }: { app: string; item: MentionItem }) {
  return (
    <>
      <span className="hs-inline-chip-mark">
        <AppIcon src={useAppIcon(app)} size={12} />
      </span>
      {item.title ?? item.name}
    </>
  );
}

function ChipView({ node }: NodeViewProps) {
  const source = useContext(IconSource);
  const chip = attrsOf(node);
  const { hover, tip } = useFloatingTips()(
    'chip',
    chip.kind === 'mention' ? chip.item.name : chip.kind === 'file' ? chip.path : chip.name,
  );
  if (chip.kind === 'mention') {
    return (
      <NodeViewWrapper as="span" className="hs-inline-chip" data-kind="mention" {...hover}>
        <MentionLabel app={chip.app} item={chip.item} />
        {tip}
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper
      as="span"
      className="hs-inline-chip"
      data-kind={chip.kind === 'skill' ? 'skill' : chip.dir ? 'folder' : 'file'}
      {...hover}
    >
      <span className="hs-inline-chip-mark">
        {chip.kind === 'skill' ? (
          <SkillGlyph size={12} />
        ) : chip.dir ? (
          <FolderGlyph size={12} />
        ) : (
          <SystemIcon
            path={chip.path}
            size={13}
            source={source}
            fallback={<DocGlyph size={12} />}
          />
        )}
      </span>
      {chip.kind === 'skill' ? skillTitle(chip.name) : baseName(chip.path)}
      {tip}
    </NodeViewWrapper>
  );
}

const Chip = Node.create({
  name: 'chip',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  addAttributes() {
    return {
      kind: { default: 'file' },
      root: { default: '' },
      path: { default: '' },
      dir: { default: false },
      name: { default: '' },
      app: { default: '' },
      uri: { default: '' },
      title: { default: '' },
      mimeType: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-chip]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-chip': '' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ChipView);
  },
});

/** The range a dictation's words fill in the document. */
interface Dictated {
  from: number;
  to: number;
}

/** A transaction that writes a dictation's words carries the range they
 *  fill after it, null where the dictation lets go of them. */
const dictatedKey = new PluginKey<Dictated | null>('dictated');

/** Keeps a dictation's range as the person edits around it; an edit inside
 *  it lets go of the range, so the dictation no longer writes there. Text
 *  typed at an edge stays outside, and text typed where an empty range
 *  stands goes before it. */
const DictatedWords = Extension.create({
  name: 'dictatedWords',
  addProseMirrorPlugins() {
    return [
      new Plugin<Dictated | null>({
        key: dictatedKey,
        state: {
          init: () => null,
          apply: (tr, range) => {
            const next = tr.getMeta(dictatedKey) as { range: Dictated | null } | undefined;
            if (next) return next.range;
            if (!range || !tr.docChanged) return range;
            let { from, to } = range;
            for (const step of tr.steps) {
              const map = step.getMap();
              let inside = false;
              map.forEach((start, end) => {
                if (end > from && start < to) inside = true;
              });
              if (inside) return null;
              const empty = from === to;
              from = map.map(from, 1);
              to = empty ? from : map.map(to, -1);
            }
            return { from, to };
          },
        },
      }),
    ];
  },
});

/** Text as it goes in at a place: with a space before it where the place
 *  follows a word. */
function spacedAt(doc: PmNode, at: number, text: string): string {
  const before = doc.textBetween(Math.max(0, at - 1), at, ' ', ' ');
  return before && !/\s/.test(before) ? ` ${text}` : text;
}

/** A line break reads as one; a chip as a character no query holds. */
const leafText = (node: PmNode) => (node.type.name === 'hardBreak' ? '\n' : '￼');

export const PromptEditor = forwardRef<PromptEditorHandle, PromptEditorProps>(
  function PromptEditor(props, ref) {
    const latest = useRef(props);
    latest.current = props;
    const [empty, setEmpty] = useState(true);
    /** A dictation runs: from the first `dictating` call until it ends. */
    const listening = useRef(false);
    const reported = useRef(props.draft);
    const editor = useEditor({
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      extensions: [
        StarterKit.configure({
          blockquote: false,
          bold: false,
          bulletList: false,
          code: false,
          codeBlock: false,
          dropcursor: false,
          gapcursor: false,
          heading: false,
          horizontalRule: false,
          italic: false,
          listItem: false,
          listKeymap: false,
          link: false,
          orderedList: false,
          strike: false,
          underline: false,
          trailingNode: false,
        }),
        Chip,
        DictatedWords,
      ],
      content: props.draft ?? '',
      editable: !props.disabled,
      editorProps: {
        attributes: { class: 'hs-composer-editor hs-scroll', 'aria-label': 'Message' },
        handleKeyDown: (view, event) =>
          latest.current.onKey(
            event,
            view.state.doc.textContent.length === 0 && !hasChips(view.state.doc),
          ),
        handlePaste: (_view, event) => {
          const files = [...(event.clipboardData?.files ?? [])];
          if (files.length === 0) return false;
          latest.current.onFiles(files);
          return true;
        },
      },
      onUpdate: ({ editor: e, transaction }) => {
        const now = e.isEmpty;
        setEmpty(now);
        // The words of a dictation that runs are reported when it ends.
        const dictated = transaction.getMeta(dictatedKey) !== undefined;
        if (listening.current) {
          if (dictated) return;
          latest.current.onDictationEdit();
        }
        reported.current = e.getJSON();
        latest.current.onChange(reported.current, now);
      },
      onTransaction: ({ editor: e }) => {
        const { selection } = e.state;
        if (!selection.empty) {
          latest.current.onTrigger(null);
          return;
        }
        const $from = selection.$from;
        const before = $from.parent.textBetween(0, $from.parentOffset, '\n', leafText);
        const line = before.slice(before.lastIndexOf('\n') + 1);
        const slash = /^\/(\S*)$/.exec(line);
        if (slash) {
          latest.current.onTrigger({
            kind: 'skill',
            query: slash[1]!,
            from: $from.pos - slash[0].length,
            to: $from.pos,
          });
          return;
        }
        const at = /(?:^|\s)@([^\s@￼]{0,512})$/.exec(before);
        latest.current.onTrigger(
          at
            ? { kind: 'file', query: at[1]!, from: $from.pos - at[1]!.length - 1, to: $from.pos }
            : null,
        );
      },
    });

    useEffect(() => {
      setEmpty(editor.isEmpty);
    }, [editor]);

    useEffect(() => {
      editor.setEditable(!props.disabled);
    }, [editor, props.disabled]);

    useEffect(() => {
      if (props.draft === reported.current) return;
      reported.current = props.draft;
      editor.commands.setContent(props.draft ?? '', { emitUpdate: false });
      setEmpty(editor.isEmpty);
      const held = document.activeElement;
      const elsewhere =
        held instanceof HTMLElement &&
        !editor.view.dom.contains(held) &&
        (held.isContentEditable || held.matches('input, textarea'));
      if (!latest.current.quiet && !elsewhere) editor.commands.focus('end');
    }, [editor, props.draft]);

    useImperativeHandle(
      ref,
      () => ({
        clear: () => {
          editor.commands.clearContent(true);
        },
        setText: (text) => {
          editor.commands.setContent(textDraft(text), { emitUpdate: true });
          editor.commands.focus('end');
        },
        dictating: (words) => {
          const { state } = editor;
          if (words === null) {
            listening.current = false;
            const range = dictatedKey.getState(state);
            const tr = range ? state.tr.delete(range.from, range.to) : state.tr;
            editor.view.dispatch(
              tr.setMeta(dictatedKey, { range: null }).setMeta('addToHistory', false),
            );
            return;
          }
          const at = state.selection.from;
          const range = listening.current ? dictatedKey.getState(state) : { from: at, to: at };
          listening.current = true;
          if (!range) return;
          const shown = words ? spacedAt(state.doc, range.from, words) : '';
          const tr = shown
            ? state.tr.insertText(shown, range.from, range.to)
            : state.tr.delete(range.from, range.to);
          editor.view.dispatch(
            tr
              .setMeta(dictatedKey, { range: { from: range.from, to: range.from + shown.length } })
              .setMeta('addToHistory', false),
          );
        },
        settle: (text) => {
          listening.current = false;
          const { state } = editor;
          const range = dictatedKey.getState(state);
          if (!range) return;
          // The words written while the dictation ran leave outside the
          // history and the final ones come in it, so an undo takes the
          // dictation away whole; a caret before them stays there.
          const { selection } = state;
          const caret = selection.empty && selection.from <= range.from ? selection.from : null;
          editor.view.dispatch(
            state.tr
              .delete(range.from, range.to)
              .setMeta(dictatedKey, { range: null })
              .setMeta('addToHistory', false),
          );
          if (!text) return;
          const tr = editor.state.tr.insertText(
            spacedAt(editor.state.doc, range.from, text),
            range.from,
          );
          if (caret !== null) tr.setSelection(TextSelection.create(tr.doc, caret));
          editor.view.dispatch(tr);
        },
        insertChip: (range, chip) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { type: 'chip', attrs: nodeAttrs(chip) },
              { type: 'text', text: ' ' },
            ])
            .run();
        },
        deleteRange: (range) => {
          editor.chain().focus().deleteRange(range).run();
        },
        read: () => readMessage(editor.state.doc),
        isEmpty: () => editor.isEmpty,
      }),
      [editor],
    );

    return (
      <IconSource.Provider value={props.fileIcon}>
        <div className="hs-composer-field">
          <EditorContent editor={editor} />
          {empty && <span className="hs-composer-placeholder">{props.placeholder}</span>}
        </div>
      </IconSource.Provider>
    );
  },
);

function hasChips(doc: PmNode): boolean {
  let found = false;
  doc.descendants((node) => {
    if (node.type.name === 'chip') found = true;
    return !found;
  });
  return found;
}

/** The message a document holds: paragraphs one per line, a chip as the
 *  text it reads as, and each chip's part once. */
function readMessage(doc: PmNode): EditorMessage {
  const lines: string[] = [];
  const parts: EditorMessage['parts'] = [];
  const seen = new Set<string>();
  doc.forEach((paragraph) => {
    let line = '';
    paragraph.forEach((node) => {
      if (node.isText) line += node.text ?? '';
      else if (node.type.name === 'hardBreak') line += '\n';
      else if (node.type.name === 'chip') {
        const chip = attrsOf(node);
        line += chipText(chip);
        const key =
          chip.kind === 'mention'
            ? `mention:${chip.app}:${chip.item.uri}`
            : chip.kind === 'skill'
              ? `skill:${chip.name}`
              : `file:${chip.root}:${chip.path}`;
        if (seen.has(key)) return;
        seen.add(key);
        parts.push(
          chip.kind === 'mention'
            ? { kind: 'mention', app: chip.app, item: chip.item }
            : chip.kind === 'skill'
              ? { kind: 'skill', name: chip.name }
              : { kind: 'file', root: chip.root, path: chip.path },
        );
      }
    });
    lines.push(line);
  });
  return { text: lines.join('\n').trim(), parts };
}
