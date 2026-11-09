export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

export interface ClientLogEntry {
  id: number;
  timestamp: string;
  level: LogLevel;
  event: string;
  details?: string;
}

type LogListener = (entries: ClientLogEntry[], latest: ClientLogEntry) => void;

class ExtensionDebugLogger {
  private entries: ClientLogEntry[] = [];
  private listeners: LogListener[] = [];
  private counter = 0;

  public log(level: LogLevel, event: string, details?: unknown): void {
    const formattedDetails =
      details !== undefined
        ? typeof details === 'string'
          ? details
          : (() => {
              try {
                return JSON.stringify(details, null, 2);
              } catch {
                return String(details);
              }
            })()
        : undefined;

    const entry: ClientLogEntry = {
      id: ++this.counter,
      timestamp: new Date().toISOString(),
      level,
      event,
      details: formattedDetails,
    };

    this.entries.push(entry);
    if (this.entries.length > 200) {
      this.entries.shift();
    }

    // 1. Console navigateur
    const prefix = `[WebArcade ${level}] ${event}`;
    if (level === 'ERROR') {
      console.error(prefix, details ?? '');
    } else if (level === 'WARN') {
      console.warn(prefix, details ?? '');
    } else {
      console.log(prefix, details ?? '');
    }

    // 2. Notification de l'UI Debug sur la page
    for (const listener of this.listeners) {
      try {
        listener(this.entries, entry);
      } catch {
        // ignore
      }
    }

    // 3. Envoi asynchrone au Service Worker -> Serveur (/api/logs)
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime
          .sendMessage({
            type: 'WA_REMOTE_LOG',
            entry: {
              timestamp: entry.timestamp,
              source: 'EXT:CONTENT',
              level: entry.level,
              event: entry.event,
              details: entry.details,
              url: typeof window !== 'undefined' ? window.location.href : undefined,
            },
          })
          .catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  public info(event: string, details?: unknown): void {
    this.log('INFO', event, details);
  }

  public warn(event: string, details?: unknown): void {
    this.log('WARN', event, details);
  }

  public error(event: string, details?: unknown): void {
    this.log('ERROR', event, details);
  }

  public debug(event: string, details?: unknown): void {
    this.log('DEBUG', event, details);
  }

  public getEntries(): ClientLogEntry[] {
    return this.entries;
  }

  public clear(): void {
    this.entries = [];
    for (const listener of this.listeners) {
      try {
        listener(this.entries, {
          id: ++this.counter,
          timestamp: new Date().toISOString(),
          level: 'INFO',
          event: 'Logs effacés',
        });
      } catch {
        // ignore
      }
    }
  }

  public subscribe(listener: LogListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }
}

export const debugLogger = new ExtensionDebugLogger();
