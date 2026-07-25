import { Router } from 'express';
import { config } from '../config.js';

export const runtimeRouter: Router = Router();

runtimeRouter.get('/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    brokerWebSocketUrl: config.browserBrokerUrl ? `${config.browserBrokerUrl}/ws/browser` : null,
  });
});
