document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('settingsForm');
  const testButton = document.getElementById('testConnection');
  const resultDiv = document.getElementById('result');
  const logEnabled = document.getElementById('logEnabled');
  const consoleLogEnabled = document.getElementById('consoleLogEnabled');
  const logLevelGroup = document.getElementById('logLevelGroup');
  const logRotationGroup = document.getElementById('logRotationGroup');
  const logRotationEnabled = document.getElementById('logRotationEnabled');
  const serverStatus = document.getElementById('serverStatus');
  const statusEl = document.getElementById('status');
  const logsControls = document.getElementById('logsControls');
  const logsActions = document.getElementById('logsActions');
  const deleteLogs = document.getElementById('deleteLogs');
  const deleteSelectedLog = document.getElementById('deleteSelectedLog');
  const deleteBeforeDate = document.getElementById('deleteBeforeDate');
  const deleteBeforeDateBtn = document.getElementById('deleteBeforeDateBtn');
  const refreshLogs = document.getElementById('refreshLogs');
  const downloadLog = document.getElementById('downloadLog');
  const logFileSelect = document.getElementById('logFileSelect');
  const realtimeLogs = document.getElementById('realtimeLogs');
  const pauseLogs = document.getElementById('pauseLogs');
  const logStats = document.getElementById('logStats');
  const logContent = document.getElementById('logContent');

  let settings = {};
  let currentLogFile = '';
  let realtimeEnabled = false;
  let realtimePaused = false;
  let logUpdateInterval = null;

  async function loadSettings() {
    try {
      const response = await fetch('/api/settings');
      if (!response.ok) throw new Error('Failed to load settings');
      
      settings = await response.json();
      
      document.getElementById('thirdPartyUrl').value = settings.third_party_url || '';
      document.getElementById('authToken').value = settings.auth_token || '';
      document.getElementById('port').value = settings.port || '3456';
      document.getElementById('proxyHost').value = settings.proxy_host || '127.0.0.1';
      document.getElementById('logLevel').value = settings.log_level || 'info';
      
      logEnabled.checked = settings.log_enabled || false;
      consoleLogEnabled.checked = settings.console_log_enabled || false;
      logLevelGroup.style.display = logEnabled.checked ? 'block' : 'none';
      logRotationGroup.style.display = logEnabled.checked ? 'block' : 'none';
      
      // Load log rotation settings
      if (logRotationEnabled) {
        logRotationEnabled.checked = settings.log_rotation_enabled !== false;
      }
      document.getElementById('logRotationType').value = settings.log_rotation_type || 'daily';
      document.getElementById('logMaxSize').value = settings.log_max_size || '10M';
      document.getElementById('logMaxFiles').value = settings.log_max_files || 7;
      
      if (logEnabled.checked) {
        logsControls.style.display = 'block';
        await loadLogs();
        await loadLogFiles();
        await loadStats();
      } else {
        logsControls.style.display = 'none';
        logContent.innerHTML = '';
        logStats.innerHTML = '';
        clearLogControls();
      }

      await checkServerStatus();
    } catch (error) {
      showResult('Failed to load settings', 'error');
      logContent.textContent = 'Failed to load settings';
    }
  }

  async function loadLogFiles() {
    try {
      const response = await fetch('/api/logs');
      if (!response.ok) throw new Error('Failed to load log files');

      const data = await response.json();

      if (!data.success) {
        if (logsMessage) {
          logsMessage.textContent = data.message || 'Failed to load log files';
          logsMessage.className = '';
        }
        logsControls.style.display = 'none';
        logsContainer.innerHTML = '';
        return;
      }

      const files = data.logs || [];

      logFileSelect.innerHTML = '<option value="">All Files (Latest)</option>';
      for (const file of files) {
        const option = document.createElement('option');
        option.value = file.path;
        option.textContent = file.file;
        logFileSelect.appendChild(option);
      }

      realtimeEnabled = true;
      pauseLogs.disabled = false;
      pauseLogs.textContent = 'Pause';
      
      if (!currentLogFile) {
        currentLogFile = files.length > 0 ? files[0].path : '';
      }
    } catch (error) {
      console.error('Failed to load log files:', error);
      if (logsMessage) {
        logsMessage.textContent = 'Failed to load log files: ' + error.message;
        logsMessage.className = '';
      }
    }
  }

  async function loadLogs(fileToLoad) {
    try {
      const fileParam = fileToLoad ? `?file=${encodeURIComponent(fileToLoad)}` : '';
      const response = await fetch('/api/logs' + fileParam);
      if (!response.ok) throw new Error('Failed to load logs');

      const data = await response.json();

      if (!data.success) {
        logContent.textContent = data.message || 'Failed to load logs';
        return;
      }

      logsActions.style.display = 'flex';
      logContent.innerHTML = '';

      if (data.logs && data.logs.length > 0) {
        // Collect all log entries from all files
        const allEntries = [];
        
        for (const log of data.logs) {
          if (log.lines && log.lines.length > 0) {
            for (const line of log.lines) {
              try {
                const parsed = JSON.parse(line);
                allEntries.push({ ...parsed, _file: log.file });
              } catch (e) {
                // Skip invalid JSON
              }
            }
          }
        }

        // Sort by time descending (newest first)
        allEntries.sort((a, b) => {
          const timeA = new Date(a.time || 0).getTime();
          const timeB = new Date(b.time || 0).getTime();
          return timeB - timeA;
        });

        if (allEntries.length === 0) {
          logContent.textContent = 'No log entries available';
          return;
        }

        for (const entry of allEntries) {
          const logEntry = document.createElement('div');
          logEntry.className = `log-entry ${entry.level || 'info'}`;

          // Format the log entry in readable format
          const formatted = formatLogEntry(entry);
          logEntry.innerHTML = formatted;

          logContent.appendChild(logEntry);
        }
      } else {
        logContent.textContent = 'No log entries available';
      }
    } catch (error) {
      console.error('Failed to load logs:', error);
      logContent.textContent = 'Failed to load logs: ' + error.message;
      logsActions.style.display = 'none';
    }
  }

  function formatLogEntry(entry) {
    const time = entry.time ? new Date(entry.time).toLocaleString() : 'N/A';
    const levelName = getLevelName(entry.level);
    const msg = entry.msg || '';
    
    let html = `<div class="log-header">`;
    html += `<span class="log-level-badge ${levelName}">${levelName.toUpperCase()}</span>`;
    html += `<span class="log-timestamp">${time}</span>`;
    html += `</div>`;
    
    if (msg) {
      html += `<div class="log-message">${escapeHtml(msg)}</div>`;
    }

    // Format additional details
    const details = [];
    
    if (entry.method) details.push(`<strong>Method:</strong> ${entry.method}`);
    if (entry.path) details.push(`<strong>Path:</strong> ${entry.path}`);
    if (entry.status) details.push(`<strong>Status:</strong> ${entry.status}`);
    if (entry.duration_ms) details.push(`<strong>Duration:</strong> ${entry.duration_ms}ms`);
    if (entry.url) details.push(`<strong>URL:</strong> ${escapeHtml(entry.url)}`);
    
    if (details.length > 0) {
      html += `<div class="log-details">${details.join(' | ')}</div>`;
    }

    return html;
  }

  function getLevelName(level) {
    // Pino uses numeric levels: 10=trace, 20=debug, 30=info, 40=warn, 50=error, 60=fatal
    if (typeof level === 'string') return level;
    if (level <= 10) return 'trace';
    if (level <= 20) return 'debug';
    if (level <= 30) return 'info';
    if (level <= 40) return 'warn';
    if (level <= 50) return 'error';
    return 'fatal';
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  async function loadStats() {
    try {
      const response = await fetch('/api/logs?stats=true');
      if (!response.ok) throw new Error('Failed to load stats');

      const data = await response.json();

      if (!data.success || !data.stats) {
        logStats.classList.remove('has-data');
        return;
      }

      const stats = data.stats;
      logStats.innerHTML = `
        <div class="log-stats-title">Statistics</div>
        <div class="log-stats-content">
          <div>Total Requests: <strong>${stats.totalRequests || 0}</strong></div>
          <div>Successful: <strong>${stats.successful || 0}</strong></div>
          <div>Failed: <strong>${stats.failed || 0}</strong></div>
          <div>Avg Duration: <strong>${stats.avgDuration || '0.00'}ms</strong></div>
          <div>Last Request: <strong>${stats.lastRequest || 'N/A'}</strong></div>
        </div>
      `;
      logStats.classList.add('has-data');
    } catch (error) {
      console.error('Failed to load stats:', error);
      logStats.classList.remove('has-data');
    }
  }

  function clearLogControls() {
    logContent.innerHTML = '';
    logStats.innerHTML = '';
    logStats.classList.remove('has-data');
    currentLogFile = '';
    logFileSelect.value = '';
  }

  function showResult(message, type) {
    resultDiv.textContent = message;
    resultDiv.className = 'result-message ' + type;
    resultDiv.style.display = 'block';

    setTimeout(() => {
      hideResult();
    }, 3000);
  }

  function hideResult() {
    resultDiv.style.display = 'none';
  }

  async function checkServerStatus() {
    try {
      const response = await fetch('/');
      if (response.ok) {
        serverStatus.innerHTML = '<p>✓ Server is running</p>';
        serverStatus.className = 'status-panel running';
        if (statusEl) statusEl.classList.add('connected');
      } else {
        serverStatus.innerHTML = '<p>✗ Server is not responding</p>';
        serverStatus.className = 'status-panel stopped';
        if (statusEl) statusEl.classList.remove('connected');
      }
    } catch (error) {
      serverStatus.innerHTML = '<p>✗ Cannot connect to server</p>';
      serverStatus.className = 'status-panel stopped';
      if (statusEl) statusEl.classList.remove('connected');
    }
  }

  async function saveSettings(formData) {
    try {
      // Convert FormData to object with proper types
      const settings = Object.fromEntries(formData);
      
      // Convert checkbox values to booleans
      settings.log_enabled = logEnabled.checked;
      settings.console_log_enabled = consoleLogEnabled.checked;
      settings.log_rotation_enabled = logRotationEnabled ? logRotationEnabled.checked : true;
      
      // Convert port and max files to numbers
      settings.port = parseInt(settings.port, 10) || 3456;
      settings.log_max_files = parseInt(settings.log_max_files, 10) || 7;

      const response = await fetch('/api/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(settings),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to save settings');
      }

      const data = await response.json();
      showResult('Settings saved successfully!', 'success');

      if (data.config.log_enabled) {
        await loadLogs();
        await loadLogFiles();
        await loadStats();
      } else {
        logsActions.style.display = 'none';
        logContent.innerHTML = '';
        logStats.innerHTML = '';
        clearLogControls();
      }
    } catch (error) {
      showResult(error.message || 'Failed to save settings', 'error');
    }
  }

  async function testConnection() {
    testButton.disabled = true;
    testButton.textContent = 'Testing...';
    showResult('Testing connection...', 'success');

    try {
      const formData = new FormData(form);
      const tempSettings = Object.fromEntries(formData);
      
      const response = await fetch('/api/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(tempSettings),
      });

      if (!response.ok) {
        throw new Error('Failed to update settings for testing');
      }

      const testResponse = await fetch('/api/settings/test');
      if (!testResponse.ok) throw new Error('Failed to test connection');
      
      const result = await testResponse.json();
      
      if (result.success) {
        showResult('✓ Connection successful!', 'success');
      } else {
        showResult('✗ Connection failed: ' + result.message, 'error');
      }
    } catch (error) {
      showResult('✗ Connection test failed: ' + error.message, 'error');
    } finally {
      testButton.disabled = false;
      testButton.textContent = 'Test Connection';
    }
  }

  async function startRealtimeUpdates() {
    if (logUpdateInterval) {
      clearInterval(logUpdateInterval);
    }

    realtimeEnabled = true;
    realtimeLogs.checked = true;
    realtimePaused = false;
    pauseLogs.disabled = false;
    pauseLogs.textContent = 'Pause';

    // Immediately refresh logs when starting real-time updates
    const fileToLoad = currentLogFile || '';
    await loadLogs(fileToLoad);
    await loadStats();

    logUpdateInterval = setInterval(async () => {
      if (realtimePaused) return;
      
      const fileToLoad = currentLogFile || '';
      await loadLogs(fileToLoad);
      await loadStats();
      
      const logEntries = logContent.querySelectorAll('.log-entry');
      if (logEntries.length > 0) {
        logEntries[0].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 2000);
  }

  function stopRealtimeUpdates() {
    if (logUpdateInterval) {
      clearInterval(logUpdateInterval);
      logUpdateInterval = null;
    }

    realtimeEnabled = false;
    if (realtimeLogs) {
      realtimeLogs.checked = false;
    }
  }

  function pauseRealtimeUpdates() {
    realtimePaused = !realtimePaused;
    pauseLogs.textContent = realtimePaused ? 'Resume' : 'Pause';

    if (realtimeLogs) {
      const indicator = realtimeLogs.parentElement.querySelector('.realtime-indicator');
      if (indicator) {
        indicator.classList.toggle('paused', realtimePaused);
      }
    }
  }

  async function deleteAllLogs() {
    if (!confirm('Are you sure you want to delete all log files?')) {
      return;
    }

    try {
      const response = await fetch('/api/logs', {
        method: 'DELETE',
      });
      const data = await response.json();
      
      if (data.success) {
        showResult(data.message || 'All log files deleted', 'success');
        clearLogControls();
        await loadLogFiles();
        logFileSelect.value = '';
        currentLogFile = '';
      } else {
        showResult('Failed to delete logs', 'error');
      }
    } catch (error) {
      console.error('Failed to delete logs:', error);
      showResult('Failed to delete logs', 'error');
    }
  }

  async function deleteSelectedLogFile() {
    if (!currentLogFile) {
      showResult('No log file selected', 'error');
      return;
    }

    const filename = currentLogFile.split('/').pop();
    if (!confirm(`Delete log file: ${filename}?`)) {
      return;
    }

    try {
      const response = await fetch(`/api/logs/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      const data = await response.json();
      
      if (data.success) {
        showResult(data.message, 'success');
        currentLogFile = '';
        logFileSelect.value = '';
        await loadLogFiles();
        await loadLogs();
        await loadStats();
      } else {
        showResult(data.message || 'Failed to delete log file', 'error');
      }
    } catch (error) {
      console.error('Failed to delete log file:', error);
      showResult('Failed to delete log file', 'error');
    }
  }

  async function deleteLogsBeforeDate() {
    const dateValue = deleteBeforeDate.value;
    if (!dateValue) {
      showResult('Please select a date', 'error');
      return;
    }

    if (!confirm(`Delete all logs before ${dateValue}?`)) {
      return;
    }

    try {
      const response = await fetch(`/api/logs/before/${dateValue}`, {
        method: 'DELETE',
      });
      const data = await response.json();
      
      if (data.success) {
        showResult(data.message, 'success');
        await loadLogFiles();
        await loadLogs();
        await loadStats();
      } else {
        showResult(data.message || 'Failed to delete logs', 'error');
      }
    } catch (error) {
      console.error('Failed to delete logs:', error);
      showResult('Failed to delete logs', 'error');
    }
  }

  async function downloadCurrentLog() {
    if (!currentLogFile) {
      showResult('No log file selected', 'error');
      return;
    }

    try {
      const response = await fetch('/api/logs?file=' + encodeURIComponent(currentLogFile));
      if (!response.ok) throw new Error('Failed to load log for download');

      const data = await response.json();

      if (!data.success || !data.logs || data.logs.length === 0) {
        showResult('Failed to load log for download', 'error');
        return;
      }

      const logData = data.logs[0].lines.join('\n');
      const blob = new Blob([logData], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = data.logs[0].file;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showResult('Log file downloaded', 'success');
    } catch (error) {
      console.error('Failed to download log:', error);
      showResult('Failed to download log', 'error');
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(form);
    await saveSettings(formData);
  });

  testButton.addEventListener('click', testConnection);

  logEnabled.addEventListener('change', () => {
      logLevelGroup.style.display = logEnabled.checked ? 'block' : 'none';
      logRotationGroup.style.display = logEnabled.checked ? 'block' : 'none';
      if (logEnabled.checked) {
        logsControls.style.display = 'block';
        loadLogs();
        loadLogFiles();
        loadStats();
      } else {
        logsControls.style.display = 'none';
        logContent.innerHTML = '';
        logStats.innerHTML = '';
        clearLogControls();
        stopRealtimeUpdates();
      }
  });

  if (realtimeLogs) {
    realtimeLogs.addEventListener('change', () => {
      if (realtimeLogs.checked) {
        startRealtimeUpdates();
      } else {
        stopRealtimeUpdates();
      }
    });
  }

  if (pauseLogs) {
    pauseLogs.addEventListener('click', pauseRealtimeUpdates);
  }

  if (refreshLogs) {
    refreshLogs.addEventListener('click', async () => {
      await loadLogs(currentLogFile || '');
      await loadLogFiles();
      showResult('Logs refreshed', 'success');
    });
  }

  if (deleteLogs) {
    deleteLogs.addEventListener('click', deleteAllLogs);
  }

  if (deleteSelectedLog) {
    deleteSelectedLog.addEventListener('click', deleteSelectedLogFile);
  }

  if (deleteBeforeDateBtn) {
    deleteBeforeDateBtn.addEventListener('click', deleteLogsBeforeDate);
  }

  if (downloadLog) {
    downloadLog.addEventListener('click', downloadCurrentLog);
  }

  if (logFileSelect) {
    logFileSelect.addEventListener('change', async (e) => {
      currentLogFile = e.target.value;
      await loadLogs(currentLogFile);
      await loadStats();
    });
  }

  await loadSettings();
  await checkServerStatus();
  await loadLogs();
});
