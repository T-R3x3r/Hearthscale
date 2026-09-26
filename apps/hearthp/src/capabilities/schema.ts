/**
 * The check of a value against the JSON Schema a tool declared: the
 * types, the required names, the enumerations, the array items and the
 * nested objects. It answers the first problem in words, or null when
 * the value fits. Keywords beyond these are not checked; a schema is a
 * description for the model first and a gate second.
 */

type Schema = Record<string, unknown>;

function typeWords(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'an integer' : 'a number';
  if (typeof value === 'object') return 'an object';
  return `a ${typeof value}`;
}

function typeFits(type: string, value: unknown): boolean {
  switch (type) {
    case 'object':
      return !!value && typeof value === 'object' && !Array.isArray(value);
    case 'array':
      return Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'null':
      return value === null;
    default:
      return true;
  }
}

/** The first problem of `value` against `schema` at `at`, or null. */
export function schemaProblem(schema: Schema, value: unknown, at = 'the arguments'): string | null {
  const types = Array.isArray(schema.type)
    ? (schema.type as string[])
    : typeof schema.type === 'string'
      ? [schema.type]
      : [];
  if (types.length > 0 && !types.some((t) => typeFits(t, value))) {
    return `${at} must be ${types.join(' or ')}, not ${typeWords(value)}`;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => e === value)) {
    return `${at} must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const object = value as Record<string, unknown>;
    for (const name of (schema.required as string[] | undefined) ?? []) {
      if (object[name] === undefined) return `"${name}" is missing from ${at}`;
    }
    const properties = (schema.properties as Record<string, Schema> | undefined) ?? {};
    for (const [name, property] of Object.entries(properties)) {
      if (object[name] === undefined) continue;
      const problem = schemaProblem(property, object[name], `"${name}"`);
      if (problem) return problem;
    }
    if (schema.additionalProperties === false) {
      const extra = Object.keys(object).find((k) => !(k in properties));
      if (extra) return `"${extra}" is not a field of ${at}`;
    }
  }
  if (Array.isArray(value) && schema.items && typeof schema.items === 'object') {
    for (const [i, item] of value.entries()) {
      const problem = schemaProblem(schema.items as Schema, item, `${at}[${i}]`);
      if (problem) return problem;
    }
  }
  return null;
}
