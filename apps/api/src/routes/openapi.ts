import { Router } from 'express';
import { ORIGIN } from './site.js';

/**
 * The public api as an OpenAPI document at `/openapi.json`: the two
 * catalogue reads, which need no account and which every origin may
 * call. Nothing else the api serves is public.
 */

const ENTRY = {
  type: 'object',
  description:
    'One catalogue entry: an app, a plugin, a theme or a connector. `kind` decides which fields are present.',
  required: ['kind', 'id', 'name', 'description', 'source'],
  properties: {
    kind: { type: 'string', enum: ['app', 'plugin', 'theme', 'connector'] },
    id: {
      type: 'string',
      description: 'Global across the catalogue; the address is /marketplace/<kind>s/<id>.',
    },
    name: { type: 'string' },
    description: { type: 'string' },
    version: { type: 'string', description: 'Absent on a connector.' },
    author: { type: 'string', description: 'Absent on a connector.' },
    api: {
      type: 'integer',
      description: 'The major of the app manifest format. Apps and plugins only.',
    },
    payment: {
      type: 'string',
      enum: ['free', 'optional', 'paid'],
      description: 'Absent on a connector.',
    },
    license: {
      type: 'string',
      description: 'The SPDX id GitHub reads, or "Other". Absent on a connector.',
    },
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
    categories: { type: 'array', items: { type: 'string' }, description: 'Apps and plugins only.' },
    facts: {
      type: 'array',
      items: { type: 'string' },
      description: 'The consent facts the install shows: what the package accesses and requires.',
    },
    capabilities: {
      type: 'object',
      description:
        'What the package offers other apps, as the scan summarised it. Apps and plugins only.',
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
        views: {
          type: 'array',
          items: {
            type: 'object',
            properties: { id: { type: 'string' }, title: { type: 'string' } },
          },
        },
        skills: { type: 'integer' },
      },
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
    http: {
      type: 'object',
      description: 'A connector reached at an address. A connector carries `http` or `artifact`.',
      required: ['url'],
      properties: {
        url: { type: 'string', format: 'uri' },
        headers: { type: 'object', additionalProperties: { type: 'string' } },
        scope: { type: 'string', description: 'The OAuth scope the connector asks for.' },
        clientId: { type: 'string' },
      },
    },
    artifact: {
      type: 'object',
      description:
        'A connector delivered as a release asset and run on the machine. A connector carries `http` or `artifact`.',
      required: ['version', 'url', 'sha256', 'bytes', 'license', 'entry'],
      properties: {
        version: { type: 'string' },
        url: { type: 'string', format: 'uri' },
        sha256: { type: 'string' },
        bytes: { type: 'integer' },
        license: { type: 'string' },
        entry: { type: 'string', description: 'The JavaScript file the machine runs.' },
        endpoints: {
          type: 'array',
          items: { type: 'string' },
          description: 'The only hosts the connector reaches.',
        },
        env: {
          type: 'array',
          items: { type: 'string' },
          description: 'The secrets the person supplies, one environment variable each.',
        },
      },
    },
    url: { type: 'string', format: 'uri', description: 'The release asset.' },
    sha256: { type: 'string' },
    bytes: { type: 'integer' },
    source: {
      type: 'object',
      required: ['publisher'],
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
    featured: { type: 'boolean' },
  },
};

const DOCUMENT = {
  openapi: '3.1.0',
  info: {
    title: 'Hearthscale Marketplace',
    version: '1',
    description:
      'The public catalogue of the Hearthscale Marketplace: apps, plugins, connectors and themes, each listed from its publisher’s own GitHub releases. Every page of the store is also Markdown at its address with `.md` appended.',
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
  },
};

export const openapiRouter: Router = Router();

openapiRouter.get('/openapi.json', (_req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.json(DOCUMENT);
});
