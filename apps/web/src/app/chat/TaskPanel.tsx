import { useState, type ReactNode } from 'react';
import {
  ArchiveIcon,
  Card,
  ChevronDownIcon,
  ChevronUpIcon,
  EditIcon,
  ListRow,
  MonoLabel,
  PlanRow,
  PlugIcon,
  StatusDot,
} from '@hearthscale/ui';
import type { DeviceSummary } from '../api.ts';
import type { PlanStep, ResultRow } from './agent-view.ts';

/**
 * One thing the agent can reach in this conversation. Every row is a mirror of
 * device state (`docs/mvp/06-agent-harness.md`) — a folder in `policy.json`, a
 * server in `mcp.json`, a skill on disk — so a row appearing here means the
 * grant already exists, not that one was requested.
 */
interface ToolRow {
  key: string;
  icon: ReactNode;
  title: string;
  sub: string;
  mono?: boolean;
  dot?: boolean;
  on?: boolean;
  tag?: string;
}

export interface TaskPanelProps {
  plan: PlanStep[];
  results: ResultRow[];
  device: DeviceSummary | null;
}

/**
 * The right-hand task panel: what the agent plans to do, what it has produced,
 * and what it can reach.
 *
 * Below `lg` it is not rendered at all. The design is desktop-only and the
 * transcript is what matters on a narrow screen; a 336px panel there would
 * take more width than the conversation it annotates.
 */
export function TaskPanel({ plan, results, device }: TaskPanelProps) {
  const tools = toolRowsOf(device);
  const done = plan.filter((step) => step.state === 'done').length;

  return (
    <aside
      aria-label="Task panel"
      className="w-[336px] flex-none overflow-y-auto border-l px-4 pt-4 pb-6 max-lg:hidden"
      style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
    >
      <Section title="Progress" count={plan.length > 0 ? `${done} of ${plan.length}` : '—'} first>
        {plan.length === 0 ? (
          <Empty>
            No plan yet. One gets written once a task needs more than a couple of steps.
          </Empty>
        ) : (
          <div className="flex flex-col gap-0.5">
            {plan.map((step, index) => (
              <PlanRow
                key={`${index}-${step.label}`}
                index={index + 1}
                label={step.label}
                state={step.state}
              />
            ))}
          </div>
        )}
      </Section>

      <Section title="Results" count={results.length > 0 ? String(results.length) : '—'}>
        {results.length === 0 ? (
          <Empty>Files the agent writes or changes during this task land here.</Empty>
        ) : (
          <Card flush>
            {results.map((result, index) => (
              <ListRow key={result.partId} divided={index > 0}>
                <span style={{ color: 'var(--fg2)' }}>
                  {result.kind === 'note' ? <EditIcon size={20} /> : <ArchiveIcon size={20} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[12.5px]">{result.name}</div>
                  <div className="mt-0.5 text-[11.5px]" style={{ color: 'var(--fg3)' }}>
                    {result.meta}
                  </div>
                </div>
                <MonoLabel>{result.kind}</MonoLabel>
              </ListRow>
            ))}
          </Card>
        )}
      </Section>

      {/* Collapsed by default: it is reference, not progress. What the agent
          can reach changes between sessions, not within one, so it is worth
          being able to check and not worth taking the height by default. */}
      <Section title="Tools in this task" count={String(tools.length)} defaultOpen={false}>
        {tools.length === 0 ? (
          <Empty>
            Bring a device online to see what the agent can reach. Nothing is reachable until it is
            listed here.
          </Empty>
        ) : (
          <>
            <Card flush>
              {tools.map((tool, index) => (
                <ListRow key={tool.key} divided={index > 0}>
                  <span style={{ color: 'var(--fg2)' }}>{tool.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div
                      className="truncate text-[13px] font-semibold"
                      style={tool.mono ? { fontFamily: 'var(--font-mono)' } : undefined}
                    >
                      {tool.title}
                    </div>
                    <div className="mt-0.5 text-[11.5px]" style={{ color: 'var(--fg3)' }}>
                      {tool.sub}
                    </div>
                  </div>
                  {tool.dot && <StatusDot size={8} on={tool.on ?? false} ring={tool.on ?? false} />}
                  {tool.tag && <MonoLabel>{tool.tag}</MonoLabel>}
                </ListRow>
              ))}
            </Card>
            <p
              className="mt-3 mb-0 px-1 text-[12.5px] leading-[1.5]"
              style={{ color: 'var(--fg3)' }}
            >
              The agent only reaches what is listed here, and asks before adding anything.
            </p>
          </>
        )}
      </Section>
    </aside>
  );
}

/** A collapsible block of the panel. The rule sits above the header rather
 *  than below the body, so a collapsed section still reads as a divider. */
function Section({
  title,
  count,
  first = false,
  defaultOpen = true,
  children,
}: {
  title: string;
  count: string;
  first?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <>
      {/* Full-bleed past the panel's own padding, so the rule reads as a
          division of the panel rather than of the section's text. */}
      {!first && <div className="-mx-4 mb-1 h-px" style={{ background: 'var(--line)' }} />}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2.5 border-0 bg-transparent px-1 py-2.5 text-left"
        style={{ color: 'var(--fg3)' }}
      >
        <MonoLabel tracking={0.16}>{title}</MonoLabel>
        <span className="flex-1" />
        <span className="font-mono text-[10.5px]">{count}</span>
        {open ? <ChevronUpIcon size={16} /> : <ChevronDownIcon size={16} />}
      </button>
      {open && <div className="mb-5">{children}</div>}
    </>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="mt-0.5 mb-0 px-1 text-[12.5px] leading-[1.5]" style={{ color: 'var(--fg3)' }}>
      {children}
    </p>
  );
}

/**
 * Web search ships with the product and reaches Exa over MCP only because that
 * is the sole keyless route — `api.exa.ai` answers 402 without a key. It is a
 * built-in either way, so it is not listed among the user's own connectors,
 * here or in the count beside them. Everything else the device reports is.
 */
export function isUserServer(server: { name: string }): boolean {
  return server.name !== 'exa';
}

/**
 * What the selected device says it can reach. These are display mirrors taken
 * at the device's last connect and can be stale — the device's own
 * `policy.json` and `mcp.json` are authoritative — so nothing here is phrased
 * as a live guarantee.
 *
 * The machine itself is deliberately not a row. It is where the work happens,
 * not something the work reaches for, and it is already named in the header
 * beside the model — listing it here only pads the count.
 */
export function toolRowsOf(device: DeviceSummary | null): ToolRow[] {
  if (!device) return [];

  const rows: ToolRow[] = [];

  for (const folder of device.agentFolders ?? []) {
    rows.push({
      key: `folder:${folder.path}`,
      icon: <ArchiveIcon size={20} />,
      title: folder.path,
      sub: folder.write ? 'Folder · read + write' : 'Folder · read only',
      mono: true,
      tag: 'granted',
    });
  }

  for (const server of (device.mcpServers ?? []).filter(isUserServer)) {
    rows.push({
      key: `mcp:${server.name}`,
      icon: <PlugIcon size={20} />,
      title: `${server.name} (MCP)`,
      sub:
        server.status === 'ready'
          ? `${server.toolCount} ${server.toolCount === 1 ? 'tool' : 'tools'}`
          : (server.error ?? server.status),
      dot: true,
      on: server.status === 'ready',
    });
  }

  const skills = (device.agentSkills ?? []).filter((skill) => skill.loaded);
  if (skills.length > 0) {
    rows.push({
      key: 'skills',
      icon: <EditIcon size={20} />,
      title: 'Skills',
      sub: skills.map((skill) => skill.name).join(', '),
      tag: `${skills.length}`,
    });
  }

  return rows;
}
