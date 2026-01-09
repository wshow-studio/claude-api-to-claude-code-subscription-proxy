import express, { Request, Response } from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import { ConfigManager } from './config';
import { ProxyHandler } from './proxy';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import pino from 'pino';
import pinoPretty from 'pino-pretty';
import { createStream } from 'rotating-file-stream';

export class ProxyServer {
  private app: express.Application;
  private server: any;
  private configManager: ConfigManager;
  private logger: pino.Logger;
  private uiDir: string;

  constructor() {
    this.configManager = new ConfigManager();
    this.logger = this.createLogger();
    this.app = express();
    this.uiDir = path.join(__dirname, 'ui');
    this.setupMiddleware();
    this.setupRoutes();
  }

  private createLogger(): pino.Logger {
    const config = this.configManager.getConfig();

    if (!config.log_enabled) {
      return pino({
        level: 'silent',
      });
    }

    const logsDir = this.configManager.getLogsDir();
    const timestamp = new Date().toISOString().split('T')[0];
    
    // Map rotation type to interval
    const intervalMap: Record<string, string> = {
      'daily': '1d',
      'weekly': '1w',
      'monthly': '1M'
    };
    const interval = intervalMap[config.log_rotation_type] || '1d';
    const maxFiles = parseInt(String(config.log_max_files), 10) || 7;
    
    const stream = createStream(`proxy-${timestamp}.log`, {
      path: logsDir,
      interval: config.log_rotation_enabled ? interval as any : undefined,
      size: (config.log_max_size || '10M') as any,
      maxSize: (config.log_max_size || '10M') as any,
      maxFiles: maxFiles,
    });

    return pino(
      {
        level: config.log_level,
        timestamp: pino.stdTimeFunctions.isoTime,
      },
      stream
    );
  }

  private setupMiddleware(): void {
    this.app.use(cors());
    this.app.use(bodyParser.json({ limit: '10mb' }));
    this.app.use(bodyParser.urlencoded({ extended: true }));

    this.app.use((req, res, next) => {
      const startTime = Date.now();

      const logData = {
        timestamp: new Date().toISOString(),
        method: req.method,
        path: req.path,
        url: req.url,
        query: req.query,
        headers: req.headers,
        origin: req.headers.origin,
        userAgent: req.headers['user-agent'],
        contentType: req.headers['content-type'],
        authHeader: req.headers.authorization,
      };

      const config = this.configManager.getConfig();
      if (config.console_log_enabled) {
        console.log('\n=== INCOMING REQUEST ===');
        console.log(JSON.stringify(logData, null, 2));
        console.log('=========================\n');
      }

      this.logger.info(logData, 'Request received');

      res.on('finish', () => {
        const duration = Date.now() - startTime;
        const completionData = {
          method: req.method,
          path: req.path,
          status: res.statusCode,
          duration_ms: duration,
        };
        const currentConfig = this.configManager.getConfig();
        if (currentConfig.console_log_enabled) {
          console.log('\n=== REQUEST COMPLETED ===');
          console.log(JSON.stringify(completionData, null, 2));
          console.log('===========================\n');
        }
        this.logger.info(completionData, 'Request completed');
      });

      next();
    });
  }

  private setupRoutes(): void {
    this.app.get('/', (req, res) => {
      const config = this.configManager.getConfig();
      res.json({
        name: 'Anthropic API to Claude Code Subscription',
        version: '1.0.0',
        status: 'running',
        config: this.configManager.getPublicConfig(),
      });
    });

    this.app.get('/api/settings', (req, res) => {
      const config = this.configManager.getConfig();
      res.json(config);
    });

    this.app.post('/api/settings', (req, res) => {
      try {
        const updates = req.body;
        const newConfig = this.configManager.updateConfig(updates);
        this.logger = this.createLogger();

        res.json({
          success: true,
          config: this.configManager.getPublicConfig()
        });
      } catch (error: any) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      }
    });

    this.app.get('/api/settings/test', async (req, res) => {
      try {
        const result = await this.getProxyHandler().testConnection();
        res.json(result);
      } catch (error: any) {
        res.json({ success: false, message: error.message });
      }
    });

    this.app.post('/api/settings/activate', (req, res) => {
      const config = this.configManager.getConfig();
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

    this.app.get('/api/logs', async (req, res) => {
      try {
        const config = this.configManager.getConfig();
        
        if (!config.log_enabled) {
          return res.json({ 
            success: false, 
            message: 'Logging is not enabled' 
          });
        }

        const logFiles = this.configManager.getLogFiles();
        
        const statsOnly = (req.query as any).stats === 'true';
        
        if (statsOnly) {
          let totalRequests = 0;
          let successful = 0;
          let failed = 0;
          let totalDuration = 0;
          let lastRequestTime: Date | null = null;

          for (const filePath of logFiles) {
            try {
              const content = fs.readFileSync(filePath, 'utf-8');
              const lines = content.split('\n').filter(line => line.trim());
              
              for (const line of lines) {
                try {
                  const logEntry = JSON.parse(line);
                  
                  // Only count entries that have a status (completed requests)
                  if (logEntry.status !== undefined) {
                    totalRequests++;
                    
                    if (logEntry.status >= 200 && logEntry.status < 400) {
                      successful++;
                    } else if (logEntry.status >= 400) {
                      failed++;
                    }
                    
                    if (logEntry.duration_ms) {
                      totalDuration += logEntry.duration_ms;
                    }
                    
                    // Track the most recent request
                    if (logEntry.time) {
                      const entryTime = new Date(logEntry.time);
                      if (!lastRequestTime || entryTime > lastRequestTime) {
                        lastRequestTime = entryTime;
                      }
                    }
                  }
                } catch (e) {
                  // Skip invalid JSON lines
                }
              }
            } catch (error) {
              // Skip unreadable files
            }
          }

          const avgDuration = totalRequests > 0 ? totalDuration / totalRequests : 0;
          const lastRequest = lastRequestTime ? lastRequestTime.toLocaleString() : 'N/A';

          res.json({
            success: true,
            logs: [],
            totalFiles: logFiles.length,
            stats: {
              totalRequests,
              successful,
              failed,
              avgDuration: avgDuration.toFixed(2),
              lastRequest
            }
          });
        } else {
          const logs = [];

          for (const filePath of logFiles) {
            try {
              const content = fs.readFileSync(filePath, 'utf-8');
              const lines = content.split('\n').filter(line => line.trim());
              logs.push({
                file: path.basename(filePath),
                path: filePath,
                lines: lines.slice(-100).reverse(),
                totalLines: lines.length
              });
            } catch (error) {
              console.error('Failed to read log file:', error);
            }
          }

          res.json({
            success: true,
            logs,
            totalFiles: logFiles.length
          });
        }
      } catch (error: any) {
        res.status(500).json({
          success: false,
          message: error.message
        });
      }
    });

    this.app.delete('/api/logs', (req, res) => {
      try {
        const deleted = this.configManager.clearLogs();
        res.json({
          success: true,
          message: `Deleted ${deleted} log file(s)`
        });
      } catch (error: any) {
        res.status(500).json({
          success: false,
          message: error.message
        });
      }
    });

    // Delete specific log file
    this.app.delete('/api/logs/:filename', (req, res) => {
      try {
        const filename = req.params.filename;
        const logsDir = this.configManager.getLogsDir();
        const filePath = path.join(logsDir, filename);
        
        if (!fs.existsSync(filePath)) {
          return res.status(404).json({
            success: false,
            message: 'Log file not found'
          });
        }
        
        fs.unlinkSync(filePath);
        res.json({
          success: true,
          message: `Deleted ${filename}`
        });
      } catch (error: any) {
        res.status(500).json({
          success: false,
          message: error.message
        });
      }
    });

    // Delete logs before specific date
    this.app.delete('/api/logs/before/:date', (req, res) => {
      try {
        const beforeDate = new Date(req.params.date);
        if (isNaN(beforeDate.getTime())) {
          return res.status(400).json({
            success: false,
            message: 'Invalid date format'
          });
        }
        
        const logFiles = this.configManager.getLogFiles();
        let deleted = 0;
        
        for (const filePath of logFiles) {
          const stat = fs.statSync(filePath);
          if (stat.mtime < beforeDate) {
            fs.unlinkSync(filePath);
            deleted++;
          }
        }
        
        res.json({
          success: true,
          message: `Deleted ${deleted} log file(s) before ${beforeDate.toLocaleDateString()}`
        });
      } catch (error: any) {
        res.status(500).json({
          success: false,
          message: error.message
        });
      }
    });

    // Handle both /messages and /v1/messages endpoints
    this.app.all(['/messages', '/v1/messages'], async (req: Request, res: Response) => {
      try {
        const requestData = {
          method: req.method,
          path: req.path,
          url: req.url,
          body: req.body,
          bodySize: req.body ? JSON.stringify(req.body).length : 0,
          hasBody: !!req.body,
        };

        const config = this.configManager.getConfig();
        if (config.console_log_enabled) {
          console.log('\n=== PROXYING /messages REQUEST TO PROVIDER ===');
          console.log(JSON.stringify(requestData, null, 2));
          console.log('=========================================\n');
        }

        this.logger.info(requestData, 'Handling /messages request');

        const response = await this.getProxyHandler().proxyRequest(
          req.method,
          req.path,
          req.headers as Record<string, string>,
          req.body,
          this.logger
        );

        for (const [key, value] of Object.entries(response.headers)) {
          if (key !== 'transfer-encoding' && typeof value === 'string') {
            res.setHeader(key, value);
          }
        }

        res.status(response.status);
        response.data.pipe(res);
      } catch (error: any) {
        this.logger.error('Proxy request error', {
          error: error.message,
          path: req.path,
        });

        res.status(error.status || 500).json({
          error: {
            type: 'proxy_error',
            message: error.message,
          },
        });
      }
    });

    this.app.use(express.static(this.uiDir));

    this.app.use((req, res) => {
      if (path.basename(req.path) !== 'index.html') {
        return res.sendFile(path.join(this.uiDir, 'index.html'));
      }
      res.sendFile(path.join(this.uiDir, req.path));
    });
  }

  public start(port?: number): Promise<void> {
    const config = this.configManager.getConfig();
    const serverPort = port || config.port;
    const serverHost = config.proxy_host;

    return new Promise<void>((resolve, reject) => {
      if (this.server) {
        this.server.close();
      }

        this.server = this.app.listen(serverPort, serverHost, () => {
          this.logger.info(`Anthropic API to Claude Code Subscription started on http://${serverHost}:${serverPort}`);
          console.log(`✓ Anthropic API to Claude Code Subscription running on http://${serverHost}:${serverPort}`);
          console.log(`✓ Settings UI: http://${serverHost}:${serverPort}/settings`);
          resolve();
        });

      this.server.on('error', (error: any) => {
        this.logger.error('Server error', { error: error.message });
        reject(error);
      });
    });
  }

  public stop(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (this.server) {
        this.server.close(() => {
          this.logger.info('Anthropic API to Claude Code Subscription stopped');
          console.log('✓ Anthropic API to Claude Code Subscription stopped');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  public restart(): Promise<void> {
    return this.stop().then(() => this.start());
  }

  private getProxyHandler(): ProxyHandler {
    return new ProxyHandler(this.configManager.getConfig());
  }
}
