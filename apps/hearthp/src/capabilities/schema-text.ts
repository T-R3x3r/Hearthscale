/**
 * A tool's schemas as the model reads them. A signature names the
 * arguments and their types on one line. A declaration is the whole
 * definition: the description, each input property with its own
 * description and limits, and the type of the structured result, written
 * as TypeScript-like text a model can pass to `tool_call` and a program
 * can use.
 */
type Schema = Record<string, unknown>;

const isSchema = (value: unknown): value is Schema =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const keyOf = (name: string) => (IDENTIFIER.test(name) ? name : JSON.stringify(name));

/** A schema's type on one line: `string[]`, `{ hits: string[] }`,
 *  `"a" | "b"`. */
export function typeOf(schema: Schema): string {
  if (Array.isArray(schema.enum)) {
    return schema.enum.map((v) => JSON.stringify(v)).join(' | ') || 'never';
  }
  if ('const' in schema) return JSON.stringify(schema.const);
  for (const key of ['anyOf', 'oneOf'] as const) {
    const options = schema[key];
    if (Array.isArray(options)) return options.filter(isSchema).map(typeOf).join(' | ');
  }
  if (Array.isArray(schema.allOf)) return schema.allOf.filter(isSchema).map(typeOf).join(' & ');
  if (Array.isArray(schema.type)) {
    return schema.type.map((type: unknown) => typeOf({ ...schema, type })).join(' | ');
  }
  const type =
    typeof schema.type === 'string'
      ? schema.type
      : isSchema(schema.properties)
        ? 'object'
        : undefined;
  switch (type) {
    case 'array': {
      if (Array.isArray(schema.items)) {
        return `[${schema.items.filter(isSchema).map(typeOf).join(', ')}]`;
      }
      const item = isSchema(schema.items) ? typeOf(schema.items) : 'unknown';
      return /[|&]/.test(item) ? `(${item})[]` : `${item}[]`;
    }
    case 'object': {
      const fields = fieldsOf(schema).map((f) => `${f.key}: ${f.type}`);
      if (isSchema(schema.additionalProperties)) {
        fields.push(`[key: string]: ${typeOf(schema.additionalProperties)}`);
      }
      return fields.length > 0 ? `{ ${fields.join('; ')} }` : 'object';
    }
    case 'string':
    case 'number':
    case 'integer':
    case 'boolean':
    case 'null':
      return type;
    default:
      return 'unknown';
  }
}

/** An object schema's properties: each key, marked `?` when optional,
 *  its type, and its description with its limits. */
function fieldsOf(schema: Schema): { key: string; type: string; note: string }[] {
  const properties = isSchema(schema.properties) ? schema.properties : {};
  const required = new Set(Array.isArray(schema.required) ? schema.required : []);
  return Object.entries(properties).flatMap(([name, property]) =>
    isSchema(property)
      ? [
          {
            key: `${keyOf(name)}${required.has(name) ? '' : '?'}`,
            type: typeOf(property),
            note: noteOf(property),
          },
        ]
      : [],
  );
}

/** A property's description and limits, on one line. */
function noteOf(schema: Schema): string {
  const words: string[] = [];
  if (typeof schema.description === 'string' && schema.description.trim()) {
    words.push(schema.description.replace(/\s+/g, ' ').trim());
  }
  const limit = (key: string, say: (n: unknown) => string) => {
    if (schema[key] !== undefined) words.push(say(schema[key]));
  };
  limit('minimum', (n) => `at least ${n}`);
  limit('exclusiveMinimum', (n) => `more than ${n}`);
  limit('maximum', (n) => `at most ${n}`);
  limit('exclusiveMaximum', (n) => `less than ${n}`);
  limit('minLength', (n) => `at least ${n} characters`);
  limit('maxLength', (n) => `at most ${n} characters`);
  limit('minItems', (n) => `at least ${n} items`);
  limit('maxItems', (n) => `at most ${n} items`);
  limit('pattern', (p) => `matches /${p}/`);
  limit('format', (f) => `format ${f}`);
  limit('default', (d) => `default ${JSON.stringify(d)}`);
  return words.join('; ');
}

/** An object schema one property to a line, each under its note; any
 *  other schema its type. */
function blockOf(schema: Schema): string {
  const fields = fieldsOf(schema);
  if (fields.length === 0 || isSchema(schema.additionalProperties)) return typeOf(schema);
  const lines = fields.flatMap((f) => [
    ...(f.note ? [`  // ${f.note}`] : []),
    `  ${f.key}: ${f.type};`,
  ]);
  return `{\n${lines.join('\n')}\n}`;
}

/** How a model calls a tool: `name(a: string, b?: number)`; a tool known
 *  only by its summary is its name. */
export function signatureOf(name: string, parameters: Schema | undefined): string {
  if (!parameters) return name;
  const params = fieldsOf(parameters).map((f) => `${f.key}: ${f.type}`);
  return `${name}(${params.join(', ')})`;
}

/** A tool's whole definition: its description, its input one property to
 *  a line, and the type of its structured result when it declares one. */
export function declarationOf(tool: {
  name: string;
  description: string;
  parameters: Schema;
  output?: Schema;
}): string {
  const description = tool.description
    .trim()
    .split('\n')
    .map((line) => `// ${line.trim()}`.trimEnd());
  const input = fieldsOf(tool.parameters).length > 0 ? blockOf(tool.parameters) : '{}';
  const output = tool.output ? `: ${blockOf(tool.output)}` : '';
  return [...description, `${tool.name}(input: ${input})${output}`].join('\n');
}

/** A value of a property's type, for a written-out example call. */
function sampleOf(schema: Schema): unknown {
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  if ('const' in schema) return schema.const;
  switch (Array.isArray(schema.type) ? schema.type[0] : schema.type) {
    case 'string':
      return '…';
    case 'number':
    case 'integer':
      return 1;
    case 'boolean':
      return true;
    case 'object':
      return {};
    case 'array':
      return [];
    default:
      return null;
  }
}

/** A tool's required arguments, each with a value of its type, for a
 *  written-out example call. */
export function sampleArguments(parameters: Schema | undefined): Record<string, unknown> {
  const properties = isSchema(parameters?.properties) ? parameters.properties : {};
  const required = Array.isArray(parameters?.required) ? (parameters.required as string[]) : [];
  return Object.fromEntries(
    required.map((name) => [name, sampleOf(isSchema(properties[name]) ? properties[name] : {})]),
  );
}
