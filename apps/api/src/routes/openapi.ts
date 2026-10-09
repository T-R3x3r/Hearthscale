import { Router } from 'express';
import { ORIGIN } from './site.js';

/**
 * The public api as an OpenAPI document at `/openapi.json`: the three
 * catalogue reads, which need no account and which every origin may
 * call. Nothing else the api serves is public.
 */

const ENTRY = {
  type: 'object',
  description:
    'One catalogue entry: an app, a headless app, a connector or a theme, each one release of a package. `kind` comes from what the package holds and decides which fields are present.',
  required: [
    'kind',
    'id',
    'name',
    'version',
    'description',
    'payment',
    'author',
    'homepage',
    'license',
    'url',
    'sha256',
    'bytes',
    'icon',
    'screenshots',
    'readme',
    'source',
    'publishedAt',
    'updatedAt',
  ],
  properties: {
    kind: {
      type: 'string',
      enum: ['app', 'headless', 'connector', 'theme'],
      description:
        'An app shows surfaces; a headless app shows none; a connector holds one MCP server and nothing else; a theme holds sheets.',
    },
    id: {
      type: 'string',
      description:
        'Global across the catalogue; the address is /marketplace/apps/<id> for an app or a headless app, /marketplace/connectors/<id> or /marketplace/themes/<id>.',
    },
    name: { type: 'string' },
    description: { type: 'string' },
    version: { type: 'string' },
    author: { type: 'string' },
    api: {
      type: 'integer',
      description: 'The major of the app manifest format. Absent on a theme.',
    },
    payment: { type: 'string', enum: ['free', 'optional', 'paid'] },
    license: { type: 'string', description: 'The SPDX id GitHub reads, or "Other".' },
    homepage: { type: 'string', format: 'uri' },
    icon: {
      description: 'An https: address, or one picture per colour scheme.',
      oneOf: [
        { type: 'string' },
        { type: 'object', properties: { light: { type: 'string' }, dark: { type: 'string' } } },
      ],
    },
    screenshots: { type: 'array', items: { type: 'string', format: 'uri' }, maxItems: 10 },
    readme: { type: 'string', format: 'uri', description: 'The README at the release tag.' },
    categories: { type: 'array', items: { type: 'string' }, description: 'Absent on a theme.' },
    facts: {
      type: 'array',
      items: { type: 'string' },
      description:
        'The consent facts the install shows: what the package accesses and requires, its network hosts and device permissions among them. Absent on a theme.',
    },
    capabilities: {
      type: 'object',
      description:
        'What the package offers other apps, as the scan summarised it. Absent on a theme.',
      properties: {
        tools: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              title: { type: 'string' },
              summary: { type: 'string' },
              mutating: { type: 'boolean' },
              outbound: { type: 'boolean' },
            },
          },
        },
      },
    },
    examples: {
      type: 'array',
      items: { type: 'string' },
      description:
        'The sample prompts of the manifest’s `examples`, which the listing’s page shows. Absent on a theme.',
    },
    theme: {
      type: 'object',
      description: 'The axes the theme folder supplies. Themes only.',
      properties: {
        shape: { type: 'boolean' },
        light: { type: 'boolean' },
        dark: { type: 'boolean' },
        icons: { type: 'boolean' },
        font: { type: 'boolean' },
      },
    },
    url: { type: 'string', format: 'uri', description: 'The release asset.' },
    sha256: { type: 'string' },
    bytes: { type: 'integer' },
    source: {
      type: 'object',
      required: ['repo', 'publisher', 'firstPublished'],
      properties: {
        publisher: { type: 'string' },
        repo: { type: 'string', description: 'owner/name on GitHub.' },
        firstPublished: { type: 'string', format: 'date-time' },
        verified: {
          type: 'object',
          description:
            'Present where GitHub rebuilt the release from its source and matched every file.',
          properties: { repo: { type: 'string' }, at: { type: 'string', format: 'date-time' } },
        },
      },
    },
    publishedAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    featured: { const: true, description: 'Drawn large above the grid; written by an admin.' },
  },
};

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
};

export const openapiRouter: Router = Router();

openapiRouter.get('/openapi.json', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.json(DOCUMENT);
});
