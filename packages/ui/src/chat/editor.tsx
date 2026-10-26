/**
 * The composer's editor: plain paragraphs and line breaks, and one inline
 * chip per file, folder, skill or app item the person picked, which the
 * caret steps over as one unit. It reports the trigger the caret sits in (`/` at a
 * line start, `@` at a token start), hands every key to the host first,
 * and reads back as the text of a message with the parts its chips name.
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
import { mergeAttributes, Node, type JSONContent } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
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
  /** Puts text at the caret, a space before it where the caret follows a
   *  word. */
  insertText(text: string): void;
  /** Replaces a trigger's range with a chip and the space after it. */
  insertChip(range: { from: number; to: number }, chip: ChipAttrs): void;
  deleteRange(range: { from: number; to: number }): void;
  read(): EditorMessage;
}

interface PromptEditorProps {
  /** The draft. One the editor did not report itself replaces what it
   *  holds, the caret at its end, and takes the keyboard focus unless the
   *  editor is `quiet`. */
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
  if (chip.kind === 'mention') {
    return (
      <NodeViewWrapper
        as="span"
        className="hs-inline-chip"
        data-kind="mention"
        title={chip.item.name}
      >
        <MentionLabel app={chip.app} item={chip.item} />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper
      as="span"
      className="hs-inline-chip"
      data-kind={chip.kind === 'skill' ? 'skill' : chip.dir ? 'folder' : 'file'}
      title={chip.kind === 'file' ? chip.path : chip.name}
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
      {chip.kind === 'skill' ? chip.name : baseName(chip.path)}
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

/** A line break reads as one; a chip as a character no query holds. */
const leafText = (node: PmNode) => (node.type.name === 'hardBreak' ? '\n' : '￼');

export const PromptEditor = forwardRef<PromptEditorHandle, PromptEditorProps>(
  function PromptEditor(props, ref) {
    const latest = useRef(props);
    latest.current = props;
    const [empty, setEmpty] = useState(true);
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
      onUpdate: ({ editor: e }) => {
        const now = e.isEmpty;
        setEmpty(now);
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
      if (!latest.current.quiet) editor.commands.focus('end');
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
        insertText: (text) => {
          const { from } = editor.state.selection;
          const before = editor.state.doc.textBetween(Math.max(0, from - 1), from, ' ', ' ');
          const spaced = before && !/\s/.test(before) ? ` ${text}` : text;
          editor.chain().focus().insertContent({ type: 'text', text: spaced }).run();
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
