import { Router } from 'express';
import schemas from './market.components.json' with { type: 'json' };
import { ORIGIN } from './site.js';

/**
 * The public api as an OpenAPI document at `/openapi.json`: the three
 * catalogue reads, which need no account and which every origin may
 * call. Nothing else the api serves is public.
 */

/** One catalogue entry, by the schemas `npm run contract` writes from the
 *  platform's own type. */
const ENTRY = { $ref: '#/components/schemas/MarketEntry' };

const DOCUMENT = {
  openapi: '3.1.0',
  info: {
    title: 'Hearthscale Marketplace',
    version: '1',
    description:
      'The public catalogue of the Hearthscale Marketplace: apps, connectors and themes, each listed from its publisher’s own GitHub releases. Every page of the store is also Markdown at its address with `.md` appended.',
  },
  servers: [{ url: ORIGIN }],
  paths: {
    '/api/market': {
      get: {
        summary: 'The catalogue',
        description:
          'Every listed entry. Carries an ETag; a conditional GET answers 304 while nothing changed.',
        responses: {
          '200': {
            description: 'The entries.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['entries'],
                  properties: { entries: { type: 'array', items: ENTRY } },
                },
              },
            },
          },
        },
      },
    },
    '/api/market/{id}': {
      get: {
        summary: 'One entry',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'The entry.', content: { 'application/json': { schema: ENTRY } } },
          '404': { description: 'No listed entry has this id.' },
        },
      },
    },
    '/api/market/{id}/versions': {
      get: {
        summary: 'The versions of one entry',
        description:
          'Every version of a listed entry that passed the scan, newest first, each with the time it was listed.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': {
            description: 'The versions.',
            content: {
              'application/json': {
                schema: {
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
                },
              },
            },
          },
          '404': { description: 'No listed entry has this id.' },
        },
      },
    },
  },
  components: { schemas },
};

export const openapiRouter: Router = Router();

openapiRouter.get('/openapi.json', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.json(DOCUMENT);
});
