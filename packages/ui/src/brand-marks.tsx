import type { CSSProperties } from 'react';
import { BRAND_FILES, BRAND_SVG } from './brand-svg.js';

export type Brand = keyof typeof BRAND_NAMES;

/** A brand whose mark is drawn inline, as markup of its own. */
export type InlineBrand = keyof typeof BRAND_SVG;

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
  cursor: 'Cursor',
  huggingface: 'Hugging Face',
  ollama: 'Ollama',
  lmstudio: 'LM Studio',
  zhipu: 'Z.ai',
  moonshot: 'Moonshot',
  ibm: 'IBM',
  xai: 'xAI',
  cohere: 'Cohere',
  stability: 'Stability AI',
  bfl: 'Black Forest Labs',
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
  apple: 'Apple',
  linux: 'Linux',
  windows: 'Windows',
  docker: 'Docker',
} as const;

/** Whether a word names a brand whose mark the package draws. */
export function isBrand(word: string): word is Brand {
  return Object.hasOwn(BRAND_NAMES, word);
}

/** A brand's logo, square, at `size`: its markup inline, or, for a mark
 *  vendored whole, its file, which the stylesheet draws. @category Icons */
export function BrandMark({
  brand,
  size = 16,
  style,
}: {
  brand: Brand;
  size?: number;
  style?: CSSProperties;
}) {
  const props = {
    className: 'hs-brand-mark',
    role: 'img',
    'aria-label': BRAND_NAMES[brand],
    style: { width: size, height: size, ...style },
  };
  return isFileBrand(brand) ? (
    <span {...props} data-brand={brand} />
  ) : (
    <span {...props} dangerouslySetInnerHTML={{ __html: BRAND_SVG[brand] }} />
  );
}

function isFileBrand(brand: Brand): brand is (typeof BRAND_FILES)[number] {
  return (BRAND_FILES as readonly Brand[]).includes(brand);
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
  [/\bflux/i, 'bfl'],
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
  'black-forest-labs': 'bfl',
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
const SERVICES: [RegExp, InlineBrand][] = [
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

export function brandOfService(id: string, url?: string): InlineBrand | null {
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
