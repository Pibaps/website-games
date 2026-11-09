import { normalizeUrl, type Cartridge, type Catalog } from '@webarcade/shared';
import { DEMO_CARTRIDGES } from '../content/sandbox/demo-cartridges.js';
import {
  DEFAULT_SETTINGS,
  type BackgroundRequestMessage,
  type ExtensionSettings,
} from '../shared-messages.js';

async function getSettings(): Promise<ExtensionSettings> {
  try {
    const stored = await chrome.storage.local.get('webarcade_settings');
    return {
      ...DEFAULT_SETTINGS,
      ...(stored?.webarcade_settings || {}),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function saveSettings(partial: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const current = await getSettings();
  const updated = { ...current, ...partial };
  try {
    await chrome.storage.local.set({ webarcade_settings: updated });
  } catch {
    // ignore storage errors
  }
  return updated;
}

async function sendRemoteLog(entry: {
  timestamp?: string;
  source: 'EXT:CONTENT' | 'EXT:BG' | 'EXT:POPUP';
  level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
  event: string;
  details?: unknown;
  url?: string;
}): Promise<void> {
  try {
    const settings = await getSettings();
    const base = (settings.serverBaseUrl || 'http://localhost:3847').replace(/\/+$/, '');
    await fetch(`${base}/api/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
  } catch {
    // Serveur hors-ligne : ignore silencieusement
  }
}

function updateTabBadge(tabId: number | undefined, hasGame: boolean): void {
  if (!tabId || !chrome.action) return;
  try {
    chrome.action.setBadgeText({
      tabId,
      text: hasGame ? 'JEU' : 'NEW',
    });
    chrome.action.setBadgeBackgroundColor({
      tabId,
      color: hasGame ? '#00e676' : '#a855f7',
    });
  } catch {
    // ignore
  }
}

async function checkCartridgeForUrl(
  rawUrl: string,
  tabId?: number
): Promise<{ found: boolean; cartridge: Cartridge | null; source?: string }> {
  const norm = normalizeUrl(rawUrl);
  const settings = await getSettings();

  await sendRemoteLog({
    source: 'EXT:BG',
    level: 'INFO',
    event: `Vérification cartouche pour canonicalKey="${norm.canonicalKey}" (id=${norm.cartridgeId})`,
    url: rawUrl,
  });

  // 1. Si un CDN GitHub Raw est configuré, tente un GET direct
  if (settings.githubRawBaseUrl) {
    try {
      const baseUrl = settings.githubRawBaseUrl.replace(/\/+$/, '');
      const res = await fetch(`${baseUrl}/${norm.repoPath}`, { cache: 'no-cache' });
      if (res.ok) {
        const cartridge = (await res.json()) as Cartridge;
        updateTabBadge(tabId, true);
        return { found: true, cartridge, source: 'github-cdn' };
      }
    } catch {
      // continue vers le micro-proxy
    }
  }

  // 2. Interroge le Micro-Proxy WebArcade (/api/cartridge?url=...)
  try {
    const base = settings.serverBaseUrl.replace(/\/+$/, '');
    const res = await fetch(`${base}/api/cartridge?url=${encodeURIComponent(rawUrl)}`);
    if (res.ok) {
      const data = await res.json();
      if (data?.found && data?.cartridge) {
        updateTabBadge(tabId, true);
        await sendRemoteLog({
          source: 'EXT:BG',
          level: 'INFO',
          event: `Cartouche trouvée sur le serveur local : "${data.cartridge.meta?.title}"`,
          url: rawUrl,
        });
        return { found: true, cartridge: data.cartridge as Cartridge, source: 'local-server' };
      }
    }
  } catch (err: any) {
    await sendRemoteLog({
      source: 'EXT:BG',
      level: 'WARN',
      event: `Serveur local injoignable lors de WA_CHECK_CARTRIDGE : ${err?.message || String(err)}`,
      url: rawUrl,
    });
  }

  // 3. Fallback sur les cartouches de démonstration pré-embarquées
  const demoMatch = DEMO_CARTRIDGES.find(
    (c) => c.id === norm.cartridgeId || normalizeUrl(c.url).canonicalKey === norm.canonicalKey
  );
  if (demoMatch) {
    updateTabBadge(tabId, true);
    await sendRemoteLog({
      source: 'EXT:BG',
      level: 'INFO',
      event: `Cartouche de démo embarquée correspondante trouvée : "${demoMatch.meta.title}"`,
      url: rawUrl,
    });
    return { found: true, cartridge: demoMatch, source: 'embedded-demo' };
  }

  updateTabBadge(tabId, false);
  await sendRemoteLog({
    source: 'EXT:BG',
    level: 'INFO',
    event: `Aucune cartouche existante pour cette URL -> Mode Pionnier activé`,
    url: rawUrl,
  });
  return { found: false, cartridge: null };
}

async function captureVisibleTabScreenshot(windowId?: number): Promise<string | undefined> {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId ?? chrome.windows.WINDOW_ID_CURRENT, {
      format: 'jpeg',
      quality: 68,
    });
    return dataUrl;
  } catch (err: any) {
    console.warn('[WebArcade SW] Impossible de capturer le screenshot:', err);
    await sendRemoteLog({
      source: 'EXT:BG',
      level: 'WARN',
      event: `Échec captureVisibleTab: ${err?.message || String(err)}`,
    });
    return undefined;
  }
}

chrome.runtime.onMessage.addListener(
  (message: BackgroundRequestMessage, sender, sendResponse) => {
    const tabId = sender.tab?.id;
    const windowId = sender.tab?.windowId;

    (async () => {
      switch (message.type) {
        case 'WA_REMOTE_LOG': {
          await sendRemoteLog(message.entry);
          sendResponse({ ok: true });
          break;
        }

        case 'WA_GET_SETTINGS': {
          const settings = await getSettings();
          sendResponse({ ok: true, settings });
          break;
        }

        case 'WA_SAVE_SETTINGS': {
          const settings = await saveSettings(message.settings);
          sendResponse({ ok: true, settings });
          break;
        }

        case 'WA_CHECK_CARTRIDGE': {
          const result = await checkCartridgeForUrl(message.url, tabId);
          sendResponse({ ok: true, ...result });
          break;
        }

        case 'WA_CAPTURE_SCREENSHOT': {
          const screenshotBase64 = await captureVisibleTabScreenshot(windowId);
          sendResponse({ ok: true, screenshotBase64 });
          break;
        }

        case 'WA_GENERATE_GAME': {
          const settings = await getSettings();
          const base = settings.serverBaseUrl.replace(/\/+$/, '');
          await sendRemoteLog({
            source: 'EXT:BG',
            level: 'INFO',
            event: `Envoi POST /api/generate vers ${base} (modèle=${message.model || settings.selectedModel})`,
            url: message.context?.url,
          });
          try {
            const res = await fetch(`${base}/api/generate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                context: message.context,
                model: message.model || settings.selectedModel,
                pioneerUsername: message.pioneerUsername || settings.pioneerUsername,
                useVision: message.useVision,
              }),
            });
            const data = await res.json();
            if (!res.ok || !data.cartridge) {
              const errMsg = data?.error || `Erreur serveur HTTP ${res.status}`;
              await sendRemoteLog({
                source: 'EXT:BG',
                level: 'ERROR',
                event: `Échec /api/generate : ${errMsg}`,
                details: data?.validationErrors || data,
                url: message.context?.url,
              });
              sendResponse({
                ok: false,
                error: errMsg,
                validationErrors: data?.validationErrors,
              });
              return;
            }
            sendResponse({ ok: true, cartridge: data.cartridge as Cartridge, retried: data.retried });
          } catch (err: any) {
            const errMsg = `Serveur WebArcade injoignable (${base}) : ${err?.message || String(err)}`;
            await sendRemoteLog({
              source: 'EXT:BG',
              level: 'ERROR',
              event: errMsg,
              url: message.context?.url,
            });
            sendResponse({
              ok: false,
              error: errMsg,
            });
          }
          break;
        }

        case 'WA_PUBLISH_GAME': {
          const settings = await getSettings();
          const base = settings.serverBaseUrl.replace(/\/+$/, '');
          try {
            const res = await fetch(`${base}/api/publish`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                cartridge: message.cartridge,
              }),
            });
            const data = await res.json();
            if (!res.ok) {
              sendResponse({
                ok: false,
                error: data?.error || `Erreur publication HTTP ${res.status}`,
              });
              return;
            }
            updateTabBadge(tabId, true);
            sendResponse({ ok: true, ...data });
          } catch (err: any) {
            sendResponse({
              ok: false,
              error: `Impossible de publier sur le serveur (${base}) : ${err?.message || String(err)}`,
            });
          }
          break;
        }

        case 'WA_FETCH_CATALOG': {
          const settings = await getSettings();
          const base = settings.serverBaseUrl.replace(/\/+$/, '');
          try {
            const res = await fetch(`${base}/api/catalog`);
            if (res.ok) {
              const catalog = (await res.json()) as Catalog;
              sendResponse({ ok: true, catalog });
              return;
            }
          } catch {
            // Fallback sur un catalogue local construit depuis DEMO_CARTRIDGES
          }
          const fallbackCatalog: Catalog = {
            updatedAt: new Date().toISOString(),
            totalGames: DEMO_CARTRIDGES.length,
            recent: DEMO_CARTRIDGES.map((c) => ({
              id: c.id,
              url: c.url,
              title: c.meta.title,
              instruction: c.meta.instruction,
              pioneer: c.pioneer.username,
              model: c.pioneer.model,
              createdAt: c.createdAt,
            })),
          };
          sendResponse({ ok: true, catalog: fallbackCatalog });
          break;
        }

        default:
          sendResponse({ ok: false, error: 'Action inconnue' });
      }
    })();

    return true; // Réponse asynchrone
  }
);
