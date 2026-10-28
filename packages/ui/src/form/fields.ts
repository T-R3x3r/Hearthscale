/**
 * The fields of a form a card asks the person to fill, read from its JSON
 * Schema object: an app's MCP server's form elicitation (a flat object of
 * strings, numbers, booleans, and single and multiple choices, with titles
 * and defaults), the fields of a new account (a string written only is a
 * secret, typed out of sight), and OpenAI's additions to it (a
 * pattern on a string, a description and a picture on a choice, values a
 * field suggests, and resources picked from the server's options or added
 * from the person's own files and folders). A form that holds any other
 * field is not drawn at all.
 */
import { networkCovers } from '@hearthscale/contract';
import { baseName } from '../chat/tool-words.js';

/** One value a choice offers: the value it answers, the words it shows,
 *  the words of its tooltip, and its picture's address. */
export interface FormChoice {
  value: string;
  title: string;
  description?: string;
  picture?: string;
}

/** What opens the details of a resource option: a tool of the server
 *  that asked, called with these arguments, or a resource it serves. */
type FormPreview =
  | { kind: 'tool'; name: string; arguments: Record<string, unknown> }
  | { kind: 'resource'; uri: string; name?: string };

/** One resource a field offers or the person added: its address, the
 *  words it shows, its picture, and what previews it. */
export interface FormResource {
  uri: string;
  title: string;
  picture?: string;
  preview?: FormPreview;
}

/** The files or folders a resource field lets the person add, and the
 *  extensions or media types it takes. */
export interface OwnResources {
  kind: 'file' | 'directory';
  accept?: string[];
}

interface FieldBase {
  name: string;
  title: string;
  description?: string;
  required: boolean;
}

export type FormField = FieldBase &
  (
    | {
        kind: 'text';
        format?: 'email' | 'uri' | 'date' | 'date-time';
        minLength?: number;
        maxLength?: number;
        pattern?: string;
        secret: boolean;
        suggestions: FormChoice[];
        initial: string;
      }
    | { kind: 'number'; integer: boolean; minimum?: number; maximum?: number; initial: string }
    | { kind: 'boolean'; initial: boolean }
    | { kind: 'choice'; choices: FormChoice[]; initial: string | null }
    | {
        kind: 'choices';
        choices: FormChoice[];
        minItems?: number;
        maxItems?: number;
        initial: string[];
      }
    | {
        kind: 'words';
        suggestions: FormChoice[];
        minItems?: number;
        maxItems?: number;
        initial: string[];
      }
    | {
        kind: 'resource';
        multiple: boolean;
        /** Every listed resource is in the answer until the person takes
         *  it out; otherwise the person picks the ones that are. */
        implicit: boolean;
        options: FormResource[];
        own?: OwnResources;
        initial: string[];
      }
  );

/** What the person entered in one field: the words of a text or number
 *  field, a switch, the value of a single choice, or the values of a
 *  multiple choice, a list of words or a resource field. */
export type FormValue = string | boolean | null | string[];

export type FormValues = Record<string, FormValue>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;

const count = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const STRING_KEYS = new Set([
  'type',
  'title',
  'description',
  'minLength',
  'maxLength',
  'format',
  'pattern',
  'default',
  'writeOnly',
  'x-openai-suggestions',
]);
const FORMATS = new Set(['email', 'uri', 'date', 'date-time']);

/** A picture an MCP icon carries: a `data:` address, or an `https:` one
 *  on a host the app's `environment.network` names. Any other icon draws
 *  the field's own fallback. */
function pictureOf(icon: unknown, network: string[]): string | undefined {
  const src = isObject(icon) ? text(icon.src) : undefined;
  if (!src) return undefined;
  if (/^data:image\//i.test(src)) return src;
  if (!URL.canParse(src)) return undefined;
  const address = new URL(src);
  const port = address.port === '' ? 443 : Number(address.port);
  return address.protocol === 'https:' && networkCovers(network, address.hostname, port)
    ? src
    : undefined;
}

/** The titled `const` options of `oneOf`, `anyOf` or suggestions; null
 *  when one is not such an option. */
function choicesOf(options: unknown, network: string[]): FormChoice[] | null {
  if (!Array.isArray(options) || options.length === 0) return null;
  const out: FormChoice[] = [];
  for (const option of options) {
    if (!isObject(option) || typeof option.const !== 'string') return null;
    const description = text(option.description);
    const picture = pictureOf(option['x-openai-thumbnail'], network);
    out.push({
      value: option.const,
      title: text(option.title) ?? option.const,
      ...(description && { description }),
      ...(picture && { picture }),
    });
  }
  return out;
}

/** The plain values of `enum`, titled by `enumNames` where given. */
function enumChoices(values: unknown, names: unknown): FormChoice[] | null {
  if (!Array.isArray(values) || values.length === 0) return null;
  if (!values.every((v): v is string => typeof v === 'string')) return null;
  const titles = Array.isArray(names) ? names : [];
  return values.map((value, i) => ({ value, title: text(titles[i]) ?? value }));
}

function previewOf(meta: unknown): FormPreview | undefined {
  const target =
    isObject(meta) && isObject(meta['openai/preview']) ? meta['openai/preview'].target : null;
  if (!isObject(target)) return undefined;
  if (target.type === 'mcp_app_tool' && text(target.name)) {
    return {
      kind: 'tool',
      name: target.name as string,
      arguments: isObject(target.arguments) ? target.arguments : {},
    };
  }
  if (target.type === 'resource_link' && text(target.uri)) {
    const name = text(target.name);
    return { kind: 'resource', uri: target.uri as string, ...(name && { name }) };
  }
  return undefined;
}

/** A resource field's `x-openai-input`, `type: "file"` read as
 *  `"resource"`. */
function resourceOf(
  base: FieldBase,
  input: Json,
  multiple: boolean,
  initial: unknown,
  network: string[],
): FormField | null {
  if (input.type !== 'resource' && input.type !== 'file') return null;
  if (!Array.isArray(input.options)) return null;
  const options: FormResource[] = [];
  for (const option of input.options) {
    if (!isObject(option) || !text(option.uri)) return null;
    const meta = option._meta;
    const picture = isObject(meta) ? pictureOf(meta['openai/thumbnail'], network) : undefined;
    const preview = previewOf(meta);
    options.push({
      uri: option.uri as string,
      title: text(option.title) ?? text(option.name) ?? (option.uri as string),
      ...(picture && { picture }),
      ...(preview && { preview }),
    });
  }
  const user = input.userOptions;
  const implicit = multiple && input.selection === 'implicit';
  if (user !== undefined && !isObject(user)) return null;
  const kind = isObject(user) && user.kind === 'directory' ? 'directory' : 'file';
  const accept =
    isObject(user) && Array.isArray(user.accept)
      ? user.accept.filter((a): a is string => typeof a === 'string')
      : undefined;
  // Implicit selection always lets the person add their own; explicit
  // selection only when the field says how.
  const own: OwnResources | undefined =
    user !== undefined || implicit ? { kind, ...(accept?.length && { accept }) } : undefined;
  const chosen = implicit
    ? options.map((o) => o.uri)
    : (Array.isArray(initial) ? initial : typeof initial === 'string' ? [initial] : []).filter(
        (uri): uri is string => typeof uri === 'string' && options.some((o) => o.uri === uri),
      );
  return {
    ...base,
    kind: 'resource',
    multiple,
    implicit,
    options,
    ...(own && { own }),
    initial: chosen,
  };
}

/** One property as a field, or null when the form cannot draw it. */
function fieldOf(
  name: string,
  schema: unknown,
  required: boolean,
  network: string[],
): FormField | null {
  if (!isObject(schema)) return null;
  const description = text(schema.description);
  const base: FieldBase = {
    name,
    title: text(schema.title) ?? name,
    ...(description && { description }),
    required,
  };
  const input = schema['x-openai-input'];
  if (input !== undefined) {
    if (!isObject(input)) return null;
    if (schema.type === 'string') return resourceOf(base, input, false, schema.default, network);
    if (schema.type === 'array') return resourceOf(base, input, true, schema.default, network);
    return null;
  }
  switch (schema.type) {
    case 'boolean':
      return {
        ...base,
        kind: 'boolean',
        initial: schema.default === true,
      };
    case 'number':
    case 'integer': {
      const minimum = count(schema.minimum);
      const maximum = count(schema.maximum);
      const initial = count(schema.default);
      return {
        ...base,
        kind: 'number',
        integer: schema.type === 'integer',
        ...(minimum !== undefined && { minimum }),
        ...(maximum !== undefined && { maximum }),
        initial: initial === undefined ? '' : String(initial),
      };
    }
    case 'string': {
      const initial = typeof schema.default === 'string' ? schema.default : null;
      if (schema.oneOf !== undefined || schema.enum !== undefined) {
        const choices =
          schema.oneOf !== undefined
            ? choicesOf(schema.oneOf, network)
            : enumChoices(schema.enum, schema.enumNames);
        if (!choices) return null;
        return {
          ...base,
          kind: 'choice',
          choices,
          initial: choices.some((c) => c.value === initial) ? initial : null,
        };
      }
      if (Object.keys(schema).some((key) => !STRING_KEYS.has(key))) return null;
      const format = schema.format;
      if (format !== undefined && !FORMATS.has(format as string)) return null;
      const suggestions =
        schema['x-openai-suggestions'] === undefined
          ? []
          : choicesOf(schema['x-openai-suggestions'], network);
      if (!suggestions) return null;
      const minLength = count(schema.minLength);
      const maxLength = count(schema.maxLength);
      const pattern = text(schema.pattern);
      return {
        ...base,
        kind: 'text',
        ...(format !== undefined && { format: format as 'email' | 'uri' | 'date' | 'date-time' }),
        ...(minLength !== undefined && { minLength }),
        ...(maxLength !== undefined && { maxLength }),
        ...(pattern && { pattern }),
        secret: schema.writeOnly === true,
        suggestions,
        initial: initial ?? '',
      };
    }
    case 'array': {
      const items = schema.items;
      if (!isObject(items)) return null;
      const minItems = count(schema.minItems);
      const maxItems = count(schema.maxItems);
      const bounds = {
        ...(minItems !== undefined && { minItems }),
        ...(maxItems !== undefined && { maxItems }),
      };
      const initial = Array.isArray(schema.default)
        ? schema.default.filter((v): v is string => typeof v === 'string')
        : [];
      if (items.anyOf !== undefined || items.enum !== undefined) {
        const choices =
          items.anyOf !== undefined
            ? choicesOf(items.anyOf, network)
            : enumChoices(items.enum, undefined);
        if (!choices) return null;
        return {
          ...base,
          kind: 'choices',
          choices,
          ...bounds,
          initial: initial.filter((v) => choices.some((c) => c.value === v)),
        };
      }
      if (items.type !== 'string') return null;
      const suggestions =
        items['x-openai-suggestions'] === undefined
          ? []
          : choicesOf(items['x-openai-suggestions'], network);
      if (!suggestions) return null;
      return { ...base, kind: 'words', suggestions, ...bounds, initial };
    }
  }
  return null;
}

/** The form's fields in the schema's order; null when the schema holds a
 *  field the form cannot draw. `network` is the asking app's
 *  `environment.network`, the hosts its pictures may come from. */
export function readForm(
  schema: Record<string, unknown> | undefined,
  network: string[],
): FormField[] | null {
  if (!isObject(schema) || schema.type !== 'object') return null;
  const properties = schema.properties ?? {};
  if (!isObject(properties)) return null;
  const required = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((r): r is string => typeof r === 'string')
      : [],
  );
  const fields: FormField[] = [];
  for (const [name, property] of Object.entries(properties)) {
    const field = fieldOf(name, property, required.has(name), network);
    if (!field) return null;
    fields.push(field);
  }
  return fields;
}

/** A file or a folder of the person's, by its path on this machine, as a
 *  resource a form answers: its `file:` address under its name. */
export function ownResource(path: string): FormResource {
  const slashed = path.replace(/\\/g, '/');
  const address = new URL(slashed.startsWith('/') ? `file://${slashed}` : `file:///${slashed}`);
  return { uri: address.href, title: baseName(path) };
}

/** What each field holds before the person changes it. */
export function initialValues(fields: FormField[]): FormValues {
  return Object.fromEntries(fields.map((f) => [f.name, f.initial]));
}

const filled = (value: FormValue) =>
  Array.isArray(value)
    ? value.length > 0
    : typeof value === 'string'
      ? value.trim() !== ''
      : value !== null;

/** Whether a string matches a field's pattern; a pattern this engine
 *  cannot read leaves the check to the platform. */
function matches(pattern: string, value: string): boolean {
  try {
    return new RegExp(pattern, 'u').test(value);
  } catch {
    return true;
  }
}

/** Why one field cannot be sent as it stands, in words; null when it can. */
export function fieldProblem(field: FormField, value: FormValue): string | null {
  if (!filled(value)) {
    const least = (field.kind === 'choices' || field.kind === 'words') && field.minItems;
    if (!field.required && !least) return null;
    return field.kind === 'text' || field.kind === 'number' ? 'Fill this in' : 'Choose one';
  }
  switch (field.kind) {
    case 'text': {
      const words = value as string;
      // JSON Schema counts a length in code points.
      const length = [...words].length;
      if (field.minLength !== undefined && length < field.minLength)
        return `At least ${field.minLength} characters`;
      if (field.maxLength !== undefined && length > field.maxLength)
        return `At most ${field.maxLength} characters`;
      if (field.format === 'date-time' && Number.isNaN(Date.parse(words)))
        return 'Not a date and time';
      if (field.format === 'email' && !/^[^\s@]+@[^\s@]+$/.test(words))
        return 'Not an email address';
      if (field.format === 'uri' && !URL.canParse(words)) return 'Not an address';
      if (field.pattern && !matches(field.pattern, words))
        return 'Not in the form this field takes';
      return null;
    }
    case 'number': {
      const number = Number(value);
      if (!Number.isFinite(number)) return 'Not a number';
      if (field.integer && !Number.isInteger(number)) return 'A whole number';
      if (field.minimum !== undefined && number < field.minimum) return `At least ${field.minimum}`;
      if (field.maximum !== undefined && number > field.maximum) return `At most ${field.maximum}`;
      return null;
    }
    case 'choices':
    case 'words': {
      const n = (value as string[]).length;
      if (field.minItems !== undefined && n < field.minItems)
        return `Choose at least ${field.minItems}`;
      if (field.maxItems !== undefined && n > field.maxItems)
        return `Choose at most ${field.maxItems}`;
      return null;
    }
    default:
      return null;
  }
}

/** The values the form answers: each filled field as its schema types
 *  it; an empty field that is not required is left out. */
export function formContent(fields: FormField[], values: FormValues): Record<string, unknown> {
  const content: Record<string, unknown> = {};
  for (const field of fields) {
    const value = values[field.name] ?? field.initial;
    if (field.kind === 'boolean') {
      content[field.name] = value === true;
      continue;
    }
    if (!filled(value)) continue;
    switch (field.kind) {
      case 'number':
        content[field.name] = Number(value);
        break;
      case 'text':
        content[field.name] =
          field.format === 'date-time' ? new Date(value as string).toISOString() : value;
        break;
      case 'resource':
        content[field.name] = field.multiple ? value : (value as string[])[0];
        break;
      default:
        content[field.name] = value;
    }
  }
  return content;
}
