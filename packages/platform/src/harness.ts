/**
 * The tool-definition budget (§8), measured against the card the turn runs
 * on. Every definition rides every request, so the whole set must fit a
 * fixed fraction of that model's window: the mandatory block — the core
 * tools plus the app's own — clears the floor by itself, and what remains
 * is the connector budget. A connector's tool group rides whole or not at
 * all, so the model never sees half a server, and a group that does not fit
 * is dropped while the walk continues to the next one. A tool that
 * declares a model size larger than the card's leaves before any of that
 * is measured.
 */
import type { ResolvedCard, Tool } from '@hearthscale/agent';

const TOOL_BUDGET_FRACTION = 0.25;

/** One attached connector as the walk measured it. */
export interface HarnessConnector {
  id: string;
  tools: number;
  tokens: number;
  admitted: boolean;
}

/** What the model may hold this turn, and what it cost. */
export interface Admission {
  /** The set the turn offers the model: the mandatory block, then every
   *  connector group that fit, in attachment order. */
  tools: Tool[];
  budgetTokens: number;
  mandatoryTokens: number;
  /** Declared tools the card is too small for, and the size each asks
   *  for. They are withheld before anything is measured. */
  withheld: { name: string; minParams: number }[];
  connectors: HarnessConnector[];
  /** Set when the mandatory block alone is over budget; the turn does not
   *  run. */
  refusal: string | null;
}

/** What one definition costs the window. The connector page prices its
 *  pinned tools with the same measure, so the two never disagree. */
export function definitionCost(definition: Tool['definition']): number {
  return Math.ceil(JSON.stringify(definition).length / 4);
}

const cost = (tool: Tool): number => definitionCost(tool.definition);

/**
 * Measures one turn's tool set against one card and decides what rides.
 * The connector order is the one `ConnectorSupervisor.toolsFor` returns —
 * the order the user attached them in — and this imposes none of its own,
 * so the connector page and the model never disagree about which server
 * rides.
 */
export function admitTools(tools: Tool[], card: ResolvedCard): Admission {
  const budgetTokens = Math.floor(card.contextTokens * TOOL_BUDGET_FRACTION);
  const mandatory: Tool[] = [];
  let mandatoryTokens = 0;
  const groups = new Map<string, Tool[]>();
  const withheld: { name: string; minParams: number }[] = [];
  for (const tool of tools) {
    // A size the card cannot meet withholds the tool before anything is
    // measured. A card that states no count is above the bar where it is
    // hosted — no vendor publishes one — and below it where it runs on a
    // machine, whose own file always states its size.
    if (tool.minParams !== undefined) {
      const large =
        card.params === undefined ? card.location === 'cloud' : card.params >= tool.minParams;
      if (!large) {
        withheld.push({ name: tool.definition.name, minParams: tool.minParams });
        continue;
      }
    }
    const id = tool.origin === 'connector' ? tool.connector : undefined;
    if (id === undefined) {
      mandatory.push(tool);
      mandatoryTokens += cost(tool);
      continue;
    }
    const group = groups.get(id);
    if (group) group.push(tool);
    else groups.set(id, [tool]);
  }
  if (mandatoryTokens > budgetTokens) {
    return {
      tools: [],
      budgetTokens,
      mandatoryTokens,
      withheld,
      connectors: [],
      refusal:
        `The core and app tools need ~${mandatoryTokens} tokens of definitions, but only ` +
        `${budgetTokens} of ${card.name}'s ${card.contextTokens}-token window are budgeted ` +
        `for them. Run this session on a model with a larger window.`,
    };
  }
  const admitted = [...mandatory];
  const connectors: HarnessConnector[] = [];
  let spent = mandatoryTokens;
  for (const [id, group] of groups) {
    const tokens = group.reduce((sum, tool) => sum + cost(tool), 0);
    const fits = spent + tokens <= budgetTokens;
    if (fits) {
      spent += tokens;
      admitted.push(...group);
    }
    connectors.push({ id, tools: group.length, tokens, admitted: fits });
  }
  return { tools: admitted, budgetTokens, mandatoryTokens, withheld, connectors, refusal: null };
}
