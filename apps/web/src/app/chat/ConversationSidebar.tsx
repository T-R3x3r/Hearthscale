import { useState, type FormEvent } from 'react';
import type { ConversationSummary } from '../api.ts';

interface ConversationSidebarProps {
  conversations: ConversationSummary[] | null;
  currentId: string | undefined;
  nextCursor: string | null;
  disabled: boolean;
  error: string | null;
  onNew: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => Promise<boolean>;
  onDelete: (conversation: ConversationSummary) => Promise<void>;
  onLoadMore: () => Promise<void>;
}

export function ConversationSidebar({
  conversations,
  currentId,
  nextCursor,
  disabled,
  error,
  onNew,
  onSelect,
  onRename,
  onDelete,
  onLoadMore,
}: ConversationSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const startRename = (conversation: ConversationSummary) => {
    setEditingId(conversation.id);
    setTitle(conversation.title);
  };

  const saveRename = async (event: FormEvent, id: string) => {
    event.preventDefault();
    const nextTitle = title.trim();
    if (!nextTitle) return;
    setBusyId(id);
    const saved = await onRename(id, nextTitle);
    setBusyId(null);
    if (saved) setEditingId(null);
  };

  return (
    <aside className="flex min-h-0 flex-col border-b border-line bg-panel lg:border-r lg:border-b-0">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-fg-muted">
          Conversations
        </p>
        <button
          type="button"
          onClick={onNew}
          disabled={disabled}
          className="bg-gold px-2.5 py-1.5 text-xs font-medium text-gold-ink disabled:opacity-40"
        >
          New chat
        </button>
      </div>

      <div className="max-h-52 min-h-0 overflow-y-auto lg:max-h-none lg:flex-1">
        {conversations === null ? (
          <p className="px-4 py-5 text-xs text-fg-muted">Loading conversations…</p>
        ) : conversations.length === 0 ? (
          <p className="px-4 py-5 text-xs leading-5 text-fg-muted">
            Your first message will start a conversation.
          </p>
        ) : (
          <ul>
            {conversations.map((conversation) => {
              const active = conversation.id === currentId;
              return (
                <li
                  key={conversation.id}
                  className={`group border-b border-line ${active ? 'bg-ink' : ''}`}
                >
                  {editingId === conversation.id ? (
                    <form
                      onSubmit={(event) => void saveRename(event, conversation.id)}
                      className="p-3"
                    >
                      <label htmlFor={`conversation-title-${conversation.id}`} className="sr-only">
                        Conversation title
                      </label>
                      <input
                        id={`conversation-title-${conversation.id}`}
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        maxLength={120}
                        autoFocus
                        className="w-full border border-gold bg-ink px-2 py-1 text-xs outline-none"
                      />
                      <div className="mt-2 flex gap-2">
                        <button
                          type="submit"
                          disabled={busyId === conversation.id || title.trim() === ''}
                          className="bg-gold px-2 py-1 text-[11px] text-gold-ink disabled:opacity-40"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="border border-line-strong px-2 py-1 text-[11px] text-fg-muted"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-start">
                      <button
                        type="button"
                        onClick={() => onSelect(conversation.id)}
                        disabled={disabled}
                        aria-current={active ? 'page' : undefined}
                        className="min-w-0 flex-1 px-4 py-3 text-left disabled:cursor-not-allowed"
                      >
                        <span className="block truncate text-sm">{conversation.title}</span>
                        <span className="mt-1 block truncate font-mono text-[10px] text-fg-faint">
                          {conversation.device?.name ?? 'Unavailable device'} · {conversation.model}
                        </span>
                      </button>
                      <div className="flex shrink-0 gap-1 p-2">
                        <button
                          type="button"
                          onClick={() => startRename(conversation)}
                          disabled={disabled}
                          aria-label={`Rename ${conversation.title}`}
                          className="border border-transparent px-1.5 py-1 text-[11px] text-fg-faint hover:border-line-strong hover:text-fg disabled:opacity-30"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDelete(conversation)}
                          disabled={disabled}
                          aria-label={`Delete ${conversation.title}`}
                          className="border border-transparent px-1.5 py-1 text-[11px] text-fg-faint hover:border-line-strong hover:text-gold-light disabled:opacity-30"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {nextCursor && (
          <button
            type="button"
            onClick={() => void onLoadMore()}
            className="w-full border-b border-line px-4 py-3 text-xs text-fg-muted hover:text-fg"
          >
            Load older
          </button>
        )}
      </div>

      {error && <p className="border-t border-line px-4 py-3 text-xs text-gold-light">{error}</p>}
    </aside>
  );
}
