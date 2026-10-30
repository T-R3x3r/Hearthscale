/**
 * A page of rich text the person writes in: headings, lists, task lists,
 * quotes, code, links, and words a model wrote, drawn in the muted ink.
 * It reads and writes Markdown. Text the person types is always theirs:
 * it never takes the model's mark, even typed into the model's words.
 */
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { Mark, type Editor, type Extensions, type JSONContent } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { Markdown } from '@tiptap/markdown';
import { Plugin } from '@tiptap/pm/state';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

/** Words a model wrote: `<span data-model>` in HTML and in Markdown, which
 *  a Markdown reader shows as plain words. */
const ModelText = Mark.create({
  name: 'model',
  inclusive: false,
  parseHTML: () => [{ tag: 'span[data-model]' }],
  renderHTML: () => ['span', { 'data-model': '' }, 0],
  renderMarkdown: (node, helpers) => `<span data-model>${helpers.renderChildren(node)}</span>`,
  addProseMirrorPlugins() {
    const model = this.type;
    return [
      new Plugin({
        props: {
          handleTextInput(view, from, to, text) {
            const { state } = view;
            const marks = state.storedMarks ?? state.doc.resolve(from).marks();
            if (!model.isInSet(marks)) return false;
            view.dispatch(
              state.tr.insertText(text, from, to).removeMark(from, from + text.length, model),
            );
            return true;
          },
        },
      }),
    ];
  },
});

export interface RichTextEditorProps {
  /** What the page holds when it opens: Markdown, or a document as the
   *  editor's `getJSON()` gives it. A later change of it is not read; set
   *  the editor's content through its handle instead. */
  content: string | JSONContent;
  /** After each change of the page. The editor's `getMarkdown()` gives
   *  its Markdown, `getJSON()` its document. */
  onChange: (editor: Editor) => void;
  /** What the page is, for assistive technology. */
  label: string;
  /** The words on the empty page. */
  placeholder?: string;
  /** False shows the page without letting the person change it. */
  editable?: boolean;
  /** More Tiptap extensions, such as a node, a mark or keys of the app's
   *  own, read when the page opens. */
  extensions?: Extensions;
  /** The Tiptap editor, to change the page from the app: insert the
   *  model's words with the `model` mark, replace the content, move the
   *  selection. */
  ref?: Ref<Editor>;
}

/** @category Forms */
export function RichTextEditor({
  content,
  onChange,
  label,
  placeholder,
  editable = true,
  extensions = [],
  ref,
}: RichTextEditorProps) {
  const changed = useRef(onChange);
  changed.current = onChange;
  const editor = useEditor({
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: false } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      ModelText,
      Markdown,
      ...(placeholder ? [Placeholder.configure({ placeholder })] : []),
      ...extensions,
    ],
    content,
    contentType: typeof content === 'string' ? 'markdown' : 'json',
    editable,
    editorProps: {
      attributes: {
        class: 'hs-md hs-rich-text',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
      },
    },
    onUpdate: ({ editor: changedEditor }) => changed.current(changedEditor),
  });
  useEffect(() => editor.setEditable(editable), [editor, editable]);
  useImperativeHandle(ref, () => editor, [editor]);
  return <EditorContent editor={editor} />;
}
