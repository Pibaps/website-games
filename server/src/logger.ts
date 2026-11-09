import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_DIR = path.resolve(__dirname, '../../logs');
const LOG_FILE = path.join(LOG_DIR, 'webarcade-debug.log');

export interface DebugLogEntry {
  timestamp: string;
  source: 'SERVER' | 'EXT:CONTENT' | 'EXT:BG' | 'EXT:POPUP';
  level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
  event: string;
  details?: unknown;
  url?: string;
}

const memoryLogs: DebugLogEntry[] = [];
const MAX_MEMORY_LOGS = 300;

function ensureLogDir(): void {
  try {
    if (!fs.existsSync(LOG_DIR)) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
    }
  } catch {
    // ignore
  }
}

export function recordDebugLog(entry: Omit<DebugLogEntry, 'timestamp'> & { timestamp?: string }): DebugLogEntry {
  const fullEntry: DebugLogEntry = {
    timestamp: entry.timestamp || new Date().toISOString(),
    source: entry.source,
    level: entry.level,
    event: entry.event,
    details: entry.details,
    url: entry.url,
  };

  memoryLogs.push(fullEntry);
  if (memoryLogs.length > MAX_MEMORY_LOGS) {
    memoryLogs.shift();
  }

  const timeShort = fullEntry.timestamp.slice(11, 23);
  const detailsStr =
    fullEntry.details !== undefined
      ? typeof fullEntry.details === 'string'
        ? ` | ${fullEntry.details}`
        : ` | ${JSON.stringify(fullEntry.details)}`
      : '';
  const urlStr = fullEntry.url ? ` (${fullEntry.url})` : '';
  const formattedLine = `[${timeShort}] [${fullEntry.source}] [${fullEntry.level}] ${fullEntry.event}${urlStr}${detailsStr}`;

  if (fullEntry.level === 'ERROR') {
    console.error(`❌ ${formattedLine}`);
  } else if (fullEntry.level === 'WARN') {
    console.warn(`⚠️ ${formattedLine}`);
  } else {
    console.log(`🔹 ${formattedLine}`);
  }

  try {
    ensureLogDir();
    fs.appendFileSync(LOG_FILE, formattedLine + '\n', 'utf-8');
  } catch {
    // ignore file write error
  }

  return fullEntry;
}

export function getRecentLogs(limit = 100): DebugLogEntry[] {
  return memoryLogs.slice(-limit);
}

export function clearDebugLogs(): void {
  memoryLogs.length = 0;
  try {
    ensureLogDir();
    fs.writeFileSync(LOG_FILE, '', 'utf-8');
  } catch {
    // ignore
  }
}
