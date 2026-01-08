# Claude Code Proxy

A local HTTP proxy server for routing Anthropic API calls to third-party Claude Code subscription services.

## About

This project is developed using [claude-code-router](https://github.com/musistudio/claude-code-router) as a base. Most of the development tasks are done by AI.

## Features

- **Route Anthropic API Calls**: Forward all requests from opencode to third-party Claude Code services
- **Web-Based Settings UI**: Easy configuration through modern web interface
- **CLI Management**: Simple command-line tool for server control
- **Connection Testing**: Verify API connectivity with one click
- **File Logging**: Request/response logging with daily rotation
- **Console Logging**: Optional terminal output for debugging
- **Log Browser**: View and manage logs directly from web UI with real-time updates
- **Statistics Dashboard**: Track request counts, success rates, and response times
- **Configuration Persistence**: Settings preserved across restarts

## Quick Start

### 1. Install & Build

```bash
npm install
npm run build
npm link
```

### 2. Start Proxy

```bash
claude-code-subscription start
```

### 3. Configure Settings

Open browser to `http://127.0.0.1:3456/settings` and configure:

- **Third-Party URL**: Your Claude Code subscription service URL
- **Auth Token**: Your API key from the service
- **Port**: Local proxy port (default: 3456)
- **Host**: Local bind address (default: 127.0.0.1)

### 4. Activate in Terminal

```bash
export ANTHROPIC_AUTH_TOKEN="your-api-key"
export ANTHROPIC_BASE_URL="http://127.0.0.1:3456"
```

## CLI Commands

```bash
claude-code-subscription start      # Start proxy server
claude-code-subscription stop       # Stop proxy server
claude-code-subscription restart    # Restart proxy server
claude-code-subscription status     # Check server status
claude-code-subscription settings   # Open settings page in browser
claude-code-subscription logs       # Show logs (if enabled)
```

## Configuration

### Config File Location

`~/.claude-code-subscription/config.json`

### Config Structure

```json
{
  "port": 3456,
  "proxy_host": "127.0.0.1",
  "third_party_url": "https://your-service.com/api",
  "auth_token": "your-api-key",
  "log_enabled": false,
  "log_level": "info",
  "console_log_enabled": false,
  "log_rotation_enabled": true,
  "log_rotation_type": "daily",
  "log_max_size": "10M",
  "log_max_files": 7
}
```

### Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `port` | Local proxy server port | 3456 |
| `proxy_host` | Local bind address | 127.0.0.1 |
| `third_party_url` | Third-party service API endpoint | (required) |
| `auth_token` | Authentication token | (required) |
| `log_enabled` | Enable file logging | false |
| `log_level` | Log verbosity: error, warn, info, debug | info |
| `console_log_enabled` | Enable console output | false |
| `log_rotation_enabled` | Enable automatic log rotation | true |
| `log_rotation_type` | Rotation interval: daily, weekly, monthly | daily |
| `log_max_size` | Max file size before rotation: 5M, 10M, 20M, 50M, 100M | 10M |
| `log_max_files` | Number of log files to keep | 7 |

## Logging

### Log Files

- **Location**: `~/.claude-code-subscription/logs/`
- **Format**: `proxy-YYYY-MM-DD.log`

### Log Rotation

Configure log rotation in the settings page:

- **Enable/Disable**: Toggle automatic log rotation
- **Rotation Type**: Daily, Weekly, or Monthly
- **Max File Size**: 5MB to 100MB per file
- **Max Files**: Number of log files to keep (1-30)

### Log Levels

- `error` - Critical errors only
- `warn` - Warnings and issues
- `info` - General information (default)
- `debug` - Detailed debugging

### Log Management

Via Web UI (`http://127.0.0.1:3456/settings`):

- **View logs** with real-time updates
- **Statistics**: Request counts, success rates, response times
- **Delete selected**: Remove specific log file
- **Delete before date**: Remove logs older than specified date
- **Delete all**: Clear all log files
- **Download**: Export current log file

### View Logs

```bash
# Via CLI
claude-code-subscription logs

# Via terminal (real-time)
tail -f ~/.claude-code-subscription/logs/proxy-*.log | jq

# Via Web UI
# Go to http://127.0.0.1:3456/settings and scroll to Logs section
```

## Debugging

### Enable Debug Mode

1. Open settings page: `http://127.0.0.1:3456/settings`
2. Check "Enable File Logging"
3. Set Log Level to "debug"
4. Check "Enable Console Logging" for terminal output
5. Save Configuration

### Debug Commands

```bash
# Check if proxy is running
curl http://127.0.0.1:3456/

# Test API connection
curl http://127.0.0.1:3456/api/settings/test

# Check current config
curl http://127.0.0.1:3456/api/settings

# View logs in real-time with formatting
tail -f ~/.claude-code-subscription/logs/proxy-*.log | jq

# Check port usage
lsof -i :3456

# Kill process on port
kill $(lsof -t -i :3456)

# View log statistics
curl "http://127.0.0.1:3456/api/logs?stats=true" | jq

# Check environment variables
echo $ANTHROPIC_BASE_URL
echo $ANTHROPIC_AUTH_TOKEN
```

### Common Issues

#### Port Already in Use

```bash
lsof -i :3456
claude-code-subscription stop
claude-code-subscription start
```

#### Connection Test Fails

1. Verify API token is correct
2. Check third-party URL format
3. Test direct connection:
```bash
curl -H "Authorization: Bearer YOUR_TOKEN" YOUR_SERVICE_URL/v1/models
```

#### Logs Not Appearing

```bash
# Check log directory exists
ls -la ~/.claude-code-subscription/logs/

# Verify logging is enabled in config
cat ~/.claude-code-subscription/config.json | jq '.log_enabled'

# Restart proxy
claude-code-subscription restart
```

## Development

### Project Structure

```
claude-code-subscription/
├── src/
│   ├── server.ts      # Main Express server
│   ├── config.ts      # Configuration management
│   ├── proxy.ts       # Proxy request handler
│   ├── cli.ts         # CLI command tool
│   └── ui/
│       ├── index.html # Settings page
│       ├── styles.css # UI styles
│       └── app.js     # UI logic
├── dist/              # Compiled output
├── package.json
├── tsconfig.json
└── README.md
```

### Development Commands

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Build and watch for changes
npm run build -- --watch

# Run directly without building
npx ts-node src/cli.ts start

# Link for global CLI access
npm link

# Unlink
npm unlink -g claude-code-subscription
```

### Making Changes

1. Edit source files in `src/`
2. Run `npm run build`
3. Restart the server: `claude-code-subscription restart`

### Testing Changes

```bash
# Quick test cycle
npm run build && claude-code-subscription restart

# Test with console logging
# Enable "Console Logging" in settings, then watch terminal

# Test API endpoints
curl http://127.0.0.1:3456/api/settings | jq
curl http://127.0.0.1:3456/api/logs | jq
```

### Adding New Features

1. **Config changes**: Update `src/config.ts` interface and defaults
2. **API endpoints**: Add routes in `src/server.ts`
3. **UI changes**: Edit files in `src/ui/`
4. **Proxy logic**: Modify `src/proxy.ts`

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Health check and server info |
| `/settings` | GET | Settings UI page |
| `/api/settings` | GET | Get current configuration |
| `/api/settings` | POST | Update configuration |
| `/api/settings/test` | GET | Test connection to third-party service |
| `/api/logs` | GET | Get log entries |
| `/api/logs?stats=true` | GET | Get log statistics |
| `/api/logs` | DELETE | Delete all log files |
| `/v1/*` | ALL | Proxy to third-party service |

## Architecture

```
┌─────────────┐      ┌──────────────────┐      ┌─────────────────┐
│  opencode   │ ───▶ │   Local Proxy    │ ───▶ │ Third-Party API │
│             │      │ (127.0.0.1:3456) │      │                 │
└─────────────┘      └──────────────────┘      └─────────────────┘
                              │
                              ├─ Adds auth headers
                              ├─ Forwards requests
                              ├─ Logs activity
                              └─ Returns responses
```

## License

MIT License
