import express, { Request, Response } from 'express';
import { ConfigManager } from '../config';
import { ProxyHandler } from '../proxy';

export function setupSettingsRoutes(
  app: express.Application,
  configManager: ConfigManager,
  proxyHandler: ProxyHandler
): void {
  app.get('/api/settings', (req, res) => {
    const config = configManager.getConfig();
    res.json({
      port: config.port,
      log_enabled: config.log_enabled,
      log_level: config.log_level,
      third_party_url: config.third_party_url,
      proxy_host: config.proxy_host,
    });
  });

  app.post('/api/settings', (req, res) => {
    try {
      const updates = req.body;
      const newConfig = configManager.updateConfig(updates);
      
      proxyHandler = new ProxyHandler(newConfig);

      res.json({ success: true, config: configManager.getPublicConfig() });
    } catch (error: any) {
      res.status(400).json({ success: false, error: error.message });
    }
  });

  app.post('/api/settings/test', async (req, res) => {
    try {
      const result = await proxyHandler.testConnection();
      res.json(result);
    } catch (error: any) {
      res.json({ success: false, message: error.message });
    }
  });

  app.post('/api/settings/activate', (req, res) => {
    const config = configManager.getConfig();
    const commands = [
      `export ANTHROPIC_AUTH_TOKEN="${config.auth_token}"`,
      `export ANTHROPIC_BASE_URL="http://${config.proxy_host}:${config.port}"`,
      `export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`,
    ].join('\n');

    res.json({
      success: true,
      commands,
      env: {
        ANTHROPIC_AUTH_TOKEN: config.auth_token,
        ANTHROPIC_BASE_URL: `http://${config.proxy_host}:${config.port}`,
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      },
    });
  });
}
