import { LiveStatus } from '../LiveStatus.js';

/** One child session of the conversation still at work or waiting. */
export interface SubagentChip {
  id: string;
  title: string;
  /** The agent's name in the manifest. */
  agent: string;
  status: 'running' | 'requires_action';
}

/**
 * The strip of children a conversation delegated to: one chip per child
 * with its agent's name and where it stands, and a press that opens it.
 * @category Chat
 */
export function SubagentStrip({
  children,
  onOpen,
}: {
  children: SubagentChip[];
  onOpen: (id: string) => void;
}) {
  if (children.length === 0) return null;
  return (
    <div className="hs-subagents" role="list">
      {children.map((child) => (
        <span
          key={child.id}
          role="listitem"
          className="hs-glassbtn hs-hovink hs-inktext hs-subagent"
          data-status={child.status}
          onClick={() => onOpen(child.id)}
          title={child.title}
        >
          <span className="hs-subagent-agent">{child.agent}</span>
          <span className="hs-subagent-title">{child.title}</span>
          {child.status === 'running' ? (
            <LiveStatus label="working" />
          ) : (
            <span className="hs-subagent-status">waiting for you</span>
          )}
        </span>
      ))}
    </div>
  );
}
