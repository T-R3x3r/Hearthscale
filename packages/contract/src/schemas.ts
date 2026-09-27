/**
 * JSON Schema checks for tool inputs and outputs. A schema is compiled
 * once and kept by its text. Draft 2020-12 schemas, which name it in
 * `$schema`, compile on their own validator; every other schema compiles
 * as draft-07, the dialect MCP servers write. The validators are made on
 * the first check.
 */
import { Ajv, type ValidateFunction } from 'ajv';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';

type Schema = Record<string, unknown>;

const addFormats = addFormatsModule as unknown as (ajv: Ajv | Ajv2020) => void;
let validators: { draft07: Ajv; draft2020: Ajv2020 } | null = null;
const compiled = new Map<string, ValidateFunction>();

function validatorOf(schema: Schema): ValidateFunction {
  const key = JSON.stringify(schema);
  const held = compiled.get(key);
  if (held) return held;
  if (!validators) {
    validators = {
      draft07: new Ajv({ strict: false, allErrors: true }),
      draft2020: new Ajv2020({ strict: false, allErrors: true }),
    };
    addFormats(validators.draft07);
    addFormats(validators.draft2020);
  }
  const dialect = typeof schema.$schema === 'string' && schema.$schema.includes('2020-12');
  const validate = (dialect ? validators.draft2020 : validators.draft07).compile(schema);
  compiled.set(key, validate);
  return validate;
}

/** Why a schema cannot be used, or null: one that does not compile. */
export function schemaError(schema: Schema): string | null {
  try {
    validatorOf(schema);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** What a value breaks in a schema, in words, or null when it matches. */
export function schemaProblem(schema: Schema, value: unknown, what = 'the input'): string | null {
  const validate = validatorOf(schema);
  if (validate(value)) return null;
  const words = (validate.errors ?? []).slice(0, 5).map((error) => {
    const field = error.instancePath
      .split('/')
      .slice(1)
      .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
      .join('.');
    const at = field ? `the field "${field}" of ${what}` : what;
    const allowed =
      error.keyword === 'additionalProperties'
        ? ` (${String((error.params as { additionalProperty?: unknown }).additionalProperty)})`
        : error.keyword === 'enum'
          ? ` (${JSON.stringify((error.params as { allowedValues?: unknown }).allowedValues)})`
          : '';
    return `${at} ${error.message ?? 'is not allowed'}${allowed}`;
  });
  return words.join('; ');
}
