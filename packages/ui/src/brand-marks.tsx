/**
 * The marks of the makers and services the interface names: a model's
 * maker beside its name, the runtime or vendor a provider reaches, the
 * service a connector talks to. Each mark is the maker's own logo, drawn
 * in the colours the maker publishes where it publishes them and in the
 * text colour otherwise. The markup comes from `brand-svg.ts`, which
 * `scripts/brand-marks.mjs` writes from its own table of sources; the
 * names here and the marks there are typed against each other.
 */
import type { CSSProperties } from 'react';
import { BRAND_SVG } from './brand-svg.js';

export type Brand = keyof typeof BRAND_NAMES;

/** Every brand with a mark, and the name its mark stands for as a label
 *  reads it. */
export const BRAND_NAMES = {
  qwen: 'Qwen',
  meta: 'Meta',
  google: 'Google',
  gemini: 'Gemini',
  mistral: 'Mistral',
  nvidia: 'NVIDIA',
  microsoft: 'Microsoft',
  deepseek: 'DeepSeek',
  openai: 'OpenAI',
  codex: 'Codex',
  anthropic: 'Anthropic',
  claude: 'Claude',
  huggingface: 'Hugging Face',
  ollama: 'Ollama',
  lmstudio: 'LM Studio',
  zhipu: 'Z.ai',
  moonshot: 'Moonshot',
  ibm: 'IBM',
  xai: 'xAI',
  cohere: 'Cohere',
  stability: 'Stability AI',
  liquid: 'Liquid AI',
  yi: '01.AI',
  internlm: 'InternLM',
  minimax: 'MiniMax',
  hunyuan: 'Hunyuan',
  stepfun: 'StepFun',
  arcee: 'Arcee',
  nousresearch: 'Nous Research',
  perplexity: 'Perplexity',
  openrouter: 'OpenRouter',
  groq: 'Groq',
  copilot: 'Copilot',
  github: 'GitHub',
  notion: 'Notion',
  obsidian: 'Obsidian',
  zapier: 'Zapier',
  n8n: 'n8n',
  gitlab: 'GitLab',
  linear: 'Linear',
  discord: 'Discord',
  figma: 'Figma',
  jira: 'Jira',
  trello: 'Trello',
  asana: 'Asana',
  todoist: 'Todoist',
  airtable: 'Airtable',
  gmail: 'Gmail',
  'google-drive': 'Google Drive',
  'google-calendar': 'Google Calendar',
  dropbox: 'Dropbox',
  stripe: 'Stripe',
  cloudflare: 'Cloudflare',
  postgres: 'PostgreSQL',
  supabase: 'Supabase',
  vercel: 'Vercel',
  sentry: 'Sentry',
} as const;

/** A brand's logo, square, at `size`. @category Icons */
export function BrandMark({
  brand,
  size = 16,
  style,
}: {
  brand: Brand;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <span
      role="img"
      aria-label={BRAND_NAMES[brand]}
      style={{ display: 'block', width: size, height: size, flex: 'none', ...style }}
      dangerouslySetInnerHTML={{ __html: BRAND_SVG[brand] }}
    />
  );
}

/** The maker a model's name states. Each pattern names a family the maker
 *  publishes under; the first that matches wins, so a family whose name
 *  contains another's comes first. */
const MODEL_FAMILIES: [RegExp, Brand][] = [
  [/codex/i, 'codex'],
  [/claude/i, 'claude'],
  [/anthropic/i, 'anthropic'],
  [/gemma/i, 'google'],
  [/gemini/i, 'gemini'],
  [/qwen|qwq|qvq/i, 'qwen'],
  [/llama|meta/i, 'meta'],
  [/mistral|mixtral|codestral|devstral|magistral|ministral|pixtral|voxtral/i, 'mistral'],
  [/nemotron|nvidia/i, 'nvidia'],
  [/\bphi[-_ ]?\d|\bphi\b|microsoft/i, 'microsoft'],
  [/deepseek/i, 'deepseek'],
  [/\bgpt|\bo[134](?:[-_ ]|$)|openai|whisper|dall/i, 'openai'],
  [/\bglm|chatglm|zhipu/i, 'zhipu'],
  [/kimi|moonshot/i, 'moonshot'],
  [/granite|\bibm\b/i, 'ibm'],
  [/grok|\bxai\b/i, 'xai'],
  [/command[-_ ]?r|cohere|\baya\b/i, 'cohere'],
  [/stable[-_ ]?diffusion|\bsdxl|\bsd[-_]?\d|stability/i, 'stability'],
  [/\blfm|liquid/i, 'liquid'],
  [/^yi[-_ ]|\byi[-_ ]\d/i, 'yi'],
  [/internlm|intern[-_ ]?vl/i, 'internlm'],
  [/minimax/i, 'minimax'],
  [/hunyuan/i, 'hunyuan'],
  [/\bstep[-_ ]?\d|stepfun/i, 'stepfun'],
  [/arcee|\bafm[-_ ]/i, 'arcee'],
  [/hermes|nous/i, 'nousresearch'],
  [/sonar|perplexity/i, 'perplexity'],
  [/smollm|smolvlm|huggingface/i, 'huggingface'],
];

export function brandOfModel(name: string): Brand | null {
  const hit = MODEL_FAMILIES.find(([pattern]) => pattern.test(name));
  return hit ? hit[1] : null;
}

/** The maker behind a Hugging Face owner name. Only makers are here: a
 *  quantiser or a community organisation publishes other makers' models
 *  and is not itself a brand. */
const PUBLISHERS: Record<string, Brand> = {
  qwen: 'qwen',
  'meta-llama': 'meta',
  facebook: 'meta',
  google: 'google',
  mistralai: 'mistral',
  nvidia: 'nvidia',
  microsoft: 'microsoft',
  'deepseek-ai': 'deepseek',
  openai: 'openai',
  anthropic: 'anthropic',
  'zai-org': 'zhipu',
  thudm: 'zhipu',
  moonshotai: 'moonshot',
  'ibm-granite': 'ibm',
  ibm: 'ibm',
  'xai-org': 'xai',
  coherelabs: 'cohere',
  cohereforai: 'cohere',
  stabilityai: 'stability',
  'stable-diffusion-v1-5': 'stability',
  liquidai: 'liquid',
  '01-ai': 'yi',
  internlm: 'internlm',
  minimaxai: 'minimax',
  tencent: 'hunyuan',
  'stepfun-ai': 'stepfun',
  'arcee-ai': 'arcee',
  nousresearch: 'nousresearch',
  'perplexity-ai': 'perplexity',
  huggingfacetb: 'huggingface',
  huggingfacem4: 'huggingface',
  'lmstudio-community': 'lmstudio',
};

export function brandOfPublisher(owner: string): Brand | null {
  return PUBLISHERS[owner.toLowerCase()] ?? null;
}

/** The vendor an endpoint's host name reaches, for a provider that names
 *  one by URL. */
const HOSTS: [RegExp, Brand][] = [
  [/(^|\.)openai\.com$/, 'openai'],
  [/(^|\.)anthropic\.com$/, 'anthropic'],
  [/(^|\.)googleapis\.com$/, 'gemini'],
  [/(^|\.)mistral\.ai$/, 'mistral'],
  [/(^|\.)openrouter\.ai$/, 'openrouter'],
  [/(^|\.)groq\.com$/, 'groq'],
  [/(^|\.)deepseek\.com$/, 'deepseek'],
  [/(^|\.)x\.ai$/, 'xai'],
  [/(^|\.)moonshot\.(ai|cn)$/, 'moonshot'],
  [/(^|\.)(bigmodel\.cn|z\.ai)$/, 'zhipu'],
  [/(^|\.)cohere\.(com|ai)$/, 'cohere'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/(^|\.)minimax\.(io|chat)$/, 'minimax'],
  [/(^|\.)aliyuncs\.com$/, 'qwen'],
  [/(^|\.)nvidia\.com$/, 'nvidia'],
  [/(^|\.)huggingface\.co$/, 'huggingface'],
  [/(^|\.)github(copilot)?\.com$/, 'github'],
];

export function brandOfHost(url: string): Brand | null {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  const hit = HOSTS.find(([pattern]) => pattern.test(host));
  return hit ? hit[1] : null;
}

/** The service a connector's id names, or the host its URL reaches. An
 *  id is matched by the words in it, so `github-mcp` and `my-github` both
 *  name GitHub. */
const SERVICES: [RegExp, Brand][] = [
  [/github/, 'github'],
  [/gitlab/, 'gitlab'],
  [/notion/, 'notion'],
  [/linear/, 'linear'],
  [/discord/, 'discord'],
  [/figma/, 'figma'],
  [/jira|atlassian/, 'jira'],
  [/trello/, 'trello'],
  [/asana/, 'asana'],
  [/todoist/, 'todoist'],
  [/airtable/, 'airtable'],
  [/gmail/, 'gmail'],
  [/google[-_ ]?drive|gdrive/, 'google-drive'],
  [/google[-_ ]?calendar|gcal/, 'google-calendar'],
  [/google/, 'google'],
  [/dropbox/, 'dropbox'],
  [/stripe/, 'stripe'],
  [/cloudflare/, 'cloudflare'],
  [/postgres/, 'postgres'],
  [/supabase/, 'supabase'],
  [/vercel/, 'vercel'],
  [/sentry/, 'sentry'],
  [/obsidian/, 'obsidian'],
  [/zapier/, 'zapier'],
  [/n8n/, 'n8n'],
  [/huggingface|hugging-face/, 'huggingface'],
  [/openai/, 'openai'],
  [/anthropic|claude/, 'anthropic'],
];

export function brandOfService(id: string, url?: string): Brand | null {
  const key = id.toLowerCase();
  const hit = SERVICES.find(([pattern]) => pattern.test(key));
  if (hit) return hit[1];
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  const byHost = SERVICES.find(([pattern]) => pattern.test(host));
  return byHost ? byHost[1] : null;
}
