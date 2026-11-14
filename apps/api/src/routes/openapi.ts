import { Router } from 'express';
import schemas from './market.components.json' with { type: 'json' };
import { ORIGIN } from './site.js';

/**
 * The public api as an OpenAPI document at `/openapi.json`: the three
 * catalogue reads, which need no account and which every origin may
 * call. Beside them, only a Server's question about models needs no account
 * (`routes/models.ts`), and it is no part of this document.
 * `/.well-known/api-catalog` names the document and the page that explains
 * the api, as RFC 9727 has it.
 */

/** One catalogue entry, by the schemas `npm run contract` writes from the
 *  platform's own type. */
const ENTRY = { $ref: '#/components/schemas/MarketEntry' };

/** The page of the developer documentation that explains the api. */
const GUIDE = `${ORIGIN}/docs/developers/reference/marketplace-api`;

const json = (schema: unknown) => ({ 'application/json': { schema } });

/** The fields of the read limit on every answer, and the 429 that passes it. */
const LIMIT_HEADERS = {
  'RateLimit-Policy': {
    description: 'The read limit: `"minute";q=300;w=60`, 300 calls a minute per IP address.',
    schema: { type: 'string' },
  },
  RateLimit: {
    description:
      'What is left of the limit: `r`, the calls left in this minute, and `t`, the seconds until it starts again.',
    schema: { type: 'string' },
  },
};
const ERROR = { $ref: '#/components/schemas/Error' };
const TOO_MANY = {
  description: 'More than 300 calls in a minute from this IP address.',
  headers: {
    ...LIMIT_HEADERS,
    'Retry-After': {
      description: 'The seconds until the next call is answered.',
      schema: { type: 'integer' },
    },
  },
  content: json(ERROR),
};
const NOT_LISTED = {
  description: 'No listed entry has this id.',
  headers: LIMIT_HEADERS,
  content: json(ERROR),
};
const ID = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'The entry’s id, such as `ash`.',
  schema: { type: 'string' },
};

const DOCUMENT = {
  openapi: '3.1.0',
  info: {
    title: 'Hearthscale Marketplace',
    version: '1',
    description: `The public catalogue of the Hearthscale Marketplace: apps, connectors and themes, each listed from the publisher’s own GitHub releases. The reads need no account, and every origin may call them, up to 300 calls a minute per IP address. Every page of the store is also Markdown at its address with \`.md\` appended. The guide: ${GUIDE}.`,
  },
  externalDocs: { description: 'The Marketplace api', url: GUIDE },
  servers: [{ url: ORIGIN }],
  paths: {
    '/api/market': {
      get: {
        operationId: 'listMarketEntries',
        summary: 'The catalogue',
        description:
          'Every listed entry, each at the newest release the Hearthscale version in `hearthscale` runs. Carries an ETag; a conditional GET answers 304 while nothing changed.',
        parameters: [
          {
            name: 'hearthscale',
            in: 'query',
            required: false,
            description:
              'The version of the Hearthscale that reads the catalogue, such as `0.4.0`. Each entry is then its newest release whose lowest Hearthscale version this one meets, and an entry with none is left out. Without it, each entry is its newest release that names no lowest version.',
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'The entries.',
            headers: LIMIT_HEADERS,
            content: json({
              type: 'object',
              required: ['entries'],
              properties: { entries: { type: 'array', items: ENTRY } },
            }),
          },
          '400': {
            description: '`hearthscale` is not a version.',
            headers: LIMIT_HEADERS,
            content: json(ERROR),
          },
          '429': TOO_MANY,
        },
      },
    },
    '/api/market/{id}': {
      get: {
        operationId: 'getMarketEntry',
        summary: 'One entry',
        description: 'The listed entry with this id, at the release it lists now.',
        parameters: [ID],
        responses: {
          '200': { description: 'The entry.', headers: LIMIT_HEADERS, content: json(ENTRY) },
          '404': NOT_LISTED,
          '429': TOO_MANY,
        },
      },
    },
    '/api/market/{id}/versions': {
      get: {
        operationId: 'listMarketEntryVersions',
        summary: 'The versions of one entry',
        description:
          'Every version of a listed entry that passed the scan, newest first, each with the time it was listed.',
        parameters: [ID],
        responses: {
          '200': {
            description: 'The versions.',
            headers: LIMIT_HEADERS,
            content: json({
              type: 'object',
              required: ['versions'],
              properties: {
                versions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['version', 'at'],
                    properties: {
                      version: { type: 'string' },
                      at: { type: 'string', format: 'date-time' },
                    },
                  },
                },
              },
            }),
          },
          '404': NOT_LISTED,
          '429': TOO_MANY,
        },
      },
    },
  },
  components: {
    schemas: {
      ...schemas,
      Error: {
        type: 'object',
        description: 'Every error the api answers.',
        required: ['ok', 'error'],
        properties: {
          ok: { const: false },
          error: { type: 'string', description: 'What went wrong, in words.' },
        },
      },
    },
  },
};

/** The api catalog: the catalogue's address, its OpenAPI document and its
 *  guide. */
const CATALOG = {
  linkset: [
    {
      anchor: `${ORIGIN}/api/market`,
      'service-desc': [
        { href: `${ORIGIN}/openapi.json`, type: 'application/vnd.oai.openapi+json' },
      ],
      'service-doc': [{ href: GUIDE, type: 'text/html' }],
    },
  ],
};

export const openapiRouter: Router = Router();

openapiRouter.get('/openapi.json', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.json(DOCUMENT);
});

openapiRouter.get('/.well-known/api-catalog', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Link', `<${ORIGIN}/.well-known/api-catalog>; rel="api-catalog"`);
  res.type('application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"');
  res.send(JSON.stringify(CATALOG));
});
