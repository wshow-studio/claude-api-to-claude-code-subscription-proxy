import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface Config {
  port: number;
  log_enabled: boolean;
  log_level: string;
  console_log_enabled: boolean;
  log_rotation_enabled: boolean;
  log_rotation_type: string;
  log_max_size: string;
  log_max_files: number;
  third_party_url: string;
  auth_token: string;
  proxy_host: string;
}

export class ConfigManager {
  private configDir: string;
  private configPath: string;
  private config: Config;

  constructor() {
    this.configDir = path.join(os.homedir(), '.claude-code-subscription');
    this.configPath = path.join(this.configDir, 'config.json');
    this.config = this.loadConfig();
  }

  private ensureConfigDir(): void {
    if (!fs.existsSync(this.configDir)) {
      fs.mkdirSync(this.configDir, { recursive: true });
    }
  }

  private loadConfig(): Config {
    const defaultConfig: Config = {
      port: 3456,
      log_enabled: false,
      log_level: 'info',
      console_log_enabled: false,
      log_rotation_enabled: true,
      log_rotation_type: 'daily',
      log_max_size: '10M',
      log_max_files: 7,
      third_party_url: '',
      auth_token: '',
      proxy_host: '127.0.0.1'
    };

    if (fs.existsSync(this.configPath)) {
      try {
        const configData = fs.readFileSync(this.configPath, 'utf-8');
        const loadedConfig = JSON.parse(configData) as Partial<Config>;
        const mergedConfig = { ...defaultConfig, ...loadedConfig };
        console.log('Loaded config from file');
        return mergedConfig;
      } catch (error) {
        console.warn('Failed to load config, using defaults:', error);
      }
    }

    console.log('Creating default config (first run)');
    this.saveConfig(defaultConfig);
    return defaultConfig;
  }

  public getConfig(): Config {
    return { ...this.config };
  }

  public updateConfig(updates: Partial<Config>): Config {
    this.config = { ...this.config, ...updates };
    this.saveConfig(this.config);
    return { ...this.config };
  }

  public saveConfig(config: Config): void {
    this.ensureConfigDir();
    fs.writeFileSync(this.configPath, JSON.stringify(config, null, 2));
  }

  public getPublicConfig(): Omit<Config, 'auth_token'> {
    const { auth_token, ...publicConfig } = this.config;
    return publicConfig;
  }

  public getConfigPath(): string {
    return this.configPath;
  }

  public getLogsDir(): string {
    const logsDir = path.join(this.configDir, 'logs');
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    return logsDir;
  }

  public getLogFiles(): string[] {
    const logsDir = this.getLogsDir();
    try {
      const files = fs.readdirSync(logsDir)
        .filter(file => file.endsWith('.log'))
        .sort((a, b) => {
          const statA = fs.statSync(path.join(logsDir, a));
          const statB = fs.statSync(path.join(logsDir, b));
          return statB.mtimeMs - statA.mtimeMs;
        });
      return files.map(file => path.join(logsDir, file));
    } catch (error) {
      return [];
    }
  }

  public deleteLogFile(filePath: string): boolean {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to delete log file:', error);
      return false;
    }
  }

  public clearLogs(): number {
    const logFiles = this.getLogFiles();
    let deleted = 0;
    for (const file of logFiles) {
      if (this.deleteLogFile(file)) {
        deleted++;
      }
    }
    return deleted;
  }
}
