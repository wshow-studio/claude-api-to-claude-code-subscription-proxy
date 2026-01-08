#!/usr/bin/env node

import { Command } from 'commander';
import { ProxyServer } from './server';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import open from 'open';

const program = new Command();
const PID_FILE = path.join(os.homedir(), '.claude-code-subscription', 'proxy.pid');

program.name('claude-code-subscription').description('Anthropic API to Claude Code subscription').version('1.0.0');

program
  .command('start')
  .description('Start the proxy server')
  .action(async () => {
    try {
      if (isRunning()) {
        console.log('✓ Proxy server is already running');
        return;
      }

      const server = new ProxyServer();
      await server.start();

      const pid = process.pid;
      writePid(pid);

      console.log('✓ Proxy server started successfully');
    } catch (error: any) {
      console.error('✗ Failed to start proxy server:', error.message);
      process.exit(1);
    }
  });

program
  .command('stop')
  .description('Stop the proxy server')
  .action(() => {
    try {
      const pid = readPid();
      if (!pid) {
        console.log('✓ Proxy server is not running');
        return;
      }

      process.kill(pid, 'SIGTERM');
      fs.unlinkSync(PID_FILE);

      console.log('✓ Proxy server stopped successfully');
    } catch (error: any) {
      console.error('✗ Failed to stop proxy server:', error.message);
      process.exit(1);
    }
  });

program
  .command('restart')
  .description('Restart the proxy server')
  .action(async () => {
    try {
      if (isRunning()) {
        console.log('Stopping proxy server...');
        const pid = readPid();
        if (pid) {
          process.kill(pid, 'SIGTERM');
          fs.unlinkSync(PID_FILE);
        }
      }

      await new Promise(resolve => setTimeout(resolve, 1000));

      const server = new ProxyServer();
      await server.start();

      const pid = process.pid;
      writePid(pid);

      console.log('✓ Proxy server restarted successfully');
    } catch (error: any) {
      console.error('✗ Failed to restart proxy server:', error.message);
      process.exit(1);
    }
  });

program
  .command('status')
  .description('Show proxy server status')
  .action(() => {
    if (isRunning()) {
      const pid = readPid();
      console.log('✓ Proxy server is running (PID: ' + pid + ')');
    } else {
      console.log('✗ Proxy server is not running');
    }
  });

program
  .command('settings')
  .description('Open settings page in browser')
  .action(async () => {
    try {
      const configPath = path.join(os.homedir(), '.claude-code-subscription', 'config.json');
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      const url = `http://${config.proxy_host}:${config.port}/settings`;
      await open(url);
      console.log('✓ Opening settings page:', url);
    } catch (error: any) {
      console.error('✗ Failed to open settings page:', error.message);
      process.exit(1);
    }
  });

program
  .command('activate')
  .description('Print opencode activation commands')
  .action(() => {
    try {
      const configPath = path.join(os.homedir(), '.claude-code-subscription', 'config.json');
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

      console.log('\n# Activate Anthropic API to Claude Code Subscription in opencode');
      console.log('# Set these environment variables:');
      console.log('\nexport ANTHROPIC_AUTH_TOKEN="' + config.auth_token + '"');
      console.log('export ANTHROPIC_BASE_URL="http://' + config.proxy_host + ':' + config.port + '"');
      console.log('export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1');
      console.log('\n# Or add to your ~/.zshrc or ~/.bashrc:');
      console.log('eval "$(claude-code-subscription activate)"\n');
    } catch (error: any) {
      console.error('✗ Failed to get activation commands:', error.message);
      process.exit(1);
    }
  });

program
  .command('logs')
  .description('Show proxy logs')
  .action(() => {
    try {
      const logsDir = path.join(os.homedir(), '.claude-code-subscription', 'logs');
      const logFile = path.join(logsDir, 'proxy.log');
      
      if (!fs.existsSync(logFile)) {
        console.log('✗ No logs found');
        return;
      }

      const { spawn } = require('child_process');
      const tail = spawn('tail', ['-f', logFile]);

      tail.stdout.on('data', (data: Buffer) => {
        console.log(data.toString());
      });

      tail.stderr.on('data', (data: Buffer) => {
        console.error(data.toString());
      });

      process.on('SIGINT', () => {
        tail.kill();
        process.exit();
      });
    } catch (error: any) {
      console.error('✗ Failed to show logs:', error.message);
      process.exit(1);
    }
  });

function isRunning(): boolean {
  const pid = readPid();
  if (!pid) return false;

  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readPid(): number | null {
  try {
    if (fs.existsSync(PID_FILE)) {
      const pid = parseInt(fs.readFileSync(PID_FILE, 'utf-8'));
      return pid;
    }
  } catch (error) {
    return null;
  }
  return null;
}

function writePid(pid: number): void {
  const configDir = path.join(os.homedir(), '.claude-code-subscription');
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }
  fs.writeFileSync(PID_FILE, pid.toString());
}

program.parse();
