import type { Catalog } from '@webarcade/shared';
import {
  AVAILABLE_MODELS,
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type PageArcadeStatus,
} from '../shared-messages.js';

let currentSettings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let cachedCatalog: Catalog | null = null;
let activeTabId: number | undefined;

async function sendTabMessageWithAutoInject(tabId: number, msg: unknown): Promise<any> {
  try {
    return await chrome.tabs.sendMessage(tabId, msg);
  } catch {
    // Si l'onglet était déjà ouvert avant le chargement de l'extension, injecte content/index.js à la volée !
    if (chrome.scripting) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/index.js'],
      });
      await new Promise((r) => setTimeout(r, 150));
      return await chrome.tabs.sendMessage(tabId, msg);
    }
    throw new Error('Content Script non injecté sur cet onglet.');
  }
}

function setupTabs(): void {
  const tabs = document.querySelectorAll<HTMLButtonElement>('.wa-tab');
  const panels = document.querySelectorAll<HTMLElement>('.wa-panel');

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetId = tab.getAttribute('data-tab');
      tabs.forEach((t) => t.classList.remove('active'));
      panels.forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      if (targetId) {
        document.getElementById(targetId)?.classList.add('active');
      }
    });
  });
}

async function loadSettingsIntoForm(): Promise<void> {
  const selectModel = document.getElementById('select-model') as HTMLSelectElement;
  selectModel.innerHTML = AVAILABLE_MODELS.map(
    (m) => `<option value="${m.id}">${m.label}</option>`
  ).join('');

  try {
    const res = await chrome.runtime.sendMessage({ type: 'WA_GET_SETTINGS' });
    if (res?.ok && res.settings) {
      currentSettings = res.settings;
    }
  } catch {
    // garde DEFAULT_SETTINGS
  }

  (document.getElementById('input-username') as HTMLInputElement).value =
    currentSettings.pioneerUsername;
  selectModel.value = currentSettings.selectedModel;
  (document.getElementById('check-vision') as HTMLInputElement).checked =
    currentSettings.useVision;
  (document.getElementById('check-auto-arcade') as HTMLInputElement).checked =
    currentSettings.autoArcadeMode;
  (document.getElementById('input-server-url') as HTMLInputElement).value =
    currentSettings.serverBaseUrl;
}

async function inspectCurrentTab(): Promise<void> {
  const badgeEl = document.getElementById('page-status-badge')!;
  const titleEl = document.getElementById('page-game-title')!;
  const descEl = document.getElementById('page-game-desc')!;
  const sigBox = document.getElementById('pioneer-signature')!;
  const sigUser = document.getElementById('sig-username')!;
  const sigModel = document.getElementById('sig-model')!;

  const btnPlay = document.getElementById('btn-play-now')!;
  const btnGen = document.getElementById('btn-generate-now')!;
  const btnRegen = document.getElementById('btn-regenerate')!;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTabId = tab?.id;

    if (!activeTabId || !tab.url || tab.url.startsWith('chrome://')) {
      badgeEl.textContent = '⚠️ Page système non supportée';
      titleEl.textContent = 'Ouvre n\'importe quel site web';
      descEl.textContent =
        'Rends-toi sur Wikipedia, Hacker News, un blog ou un site marchand pour jouer !';
      btnGen.classList.add('hidden');
      return;
    }

    const res = await sendTabMessageWithAutoInject(activeTabId, { type: 'WA_GET_PAGE_STATUS' });
    const status = res?.status as PageArcadeStatus | undefined;

    if (status?.cartridge) {
      const c = status.cartridge;
      titleEl.textContent = c.meta.title;
      descEl.textContent = c.meta.description;
      sigUser.textContent = `@${c.pioneer.username}`;
      sigModel.textContent = c.pioneer.model;
      sigBox.classList.remove('hidden');

      if (status.selectorsValid) {
        badgeEl.textContent = status.isDraft
          ? '🧪 Brouillon Pionnier en test'
          : '🎮 Cartouche disponible !';
        badgeEl.style.color = '#00e676';
      } else {
        badgeEl.textContent = '⚠️ Sélecteurs DOM obsolètes';
        badgeEl.style.color = '#f59e0b';
      }

      btnPlay.classList.remove('hidden');
      btnRegen.classList.remove('hidden');
      btnGen.classList.add('hidden');
    } else {
      badgeEl.textContent = '✨ Aucun jeu — Tu es le Pionnier !';
      badgeEl.style.color = '#e9d5ff';
      titleEl.textContent = tab.title || 'Page prête à être transformée';
      descEl.textContent =
        'Personne n\'a encore généré le jeu de cette URL. Lance l\'IA pour créer et publier sa cartouche !';
      sigBox.classList.add('hidden');
      btnPlay.classList.add('hidden');
      btnRegen.classList.add('hidden');
      btnGen.classList.remove('hidden');
    }
  } catch {
    badgeEl.textContent = '✨ Prêt pour l\'arcade';
    titleEl.textContent = 'Rafraîchis l\'onglet pour activer WebArcade';
    descEl.textContent = 'Le Content Script s\'injecte au chargement de la page.';
  }
}

async function loadCatalog(): Promise<void> {
  const countEl = document.getElementById('catalog-count')!;
  const listEl = document.getElementById('catalog-list')!;

  try {
    const res = await chrome.runtime.sendMessage({ type: 'WA_FETCH_CATALOG' });
    if (res?.ok && res.catalog) {
      const catalog = res.catalog as Catalog;
      cachedCatalog = catalog;
      countEl.textContent = `${catalog.totalGames} jeu(x) publié(s)`;

      if (catalog.recent.length === 0) {
        listEl.innerHTML = `<p class="muted">Aucun jeu publié pour le moment. Sois le premier Pionnier !</p>`;
        return;
      }

      listEl.innerHTML = catalog.recent
        .map(
          (entry) => `
          <div class="catalog-item" data-url="${escapeHtml(entry.url)}">
            <div class="catalog-item-title">🎮 ${escapeHtml(entry.title)}</div>
            <div class="catalog-item-url">${escapeHtml(entry.url)}</div>
            <div class="catalog-item-meta">
              <span>👑 @${escapeHtml(entry.pioneer)}</span>
              <span>🤖 ${escapeHtml(entry.model)}</span>
            </div>
          </div>
        `
        )
        .join('');

      listEl.querySelectorAll<HTMLElement>('.catalog-item').forEach((item) => {
        item.addEventListener('click', () => {
          const url = item.getAttribute('data-url');
          if (url) {
            chrome.tabs.create({ url });
          }
        });
      });
    }
  } catch {
    listEl.innerHTML = `<p class="muted">Impossible de charger le catalogue.</p>`;
  }
}

function setupActions(): void {
  document.getElementById('btn-play-now')?.addEventListener('click', async () => {
    if (!activeTabId) return;
    await sendTabMessageWithAutoInject(activeTabId, { type: 'WA_TRIGGER_PLAY' });
    window.close();
  });

  document.getElementById('btn-generate-now')?.addEventListener('click', async () => {
    if (!activeTabId) return;
    await sendTabMessageWithAutoInject(activeTabId, {
      type: 'WA_TRIGGER_GENERATE',
      model: currentSettings.selectedModel,
      useVision: currentSettings.useVision,
    });
    window.close();
  });

  document.getElementById('btn-regenerate')?.addEventListener('click', async () => {
    if (!activeTabId) return;
    await sendTabMessageWithAutoInject(activeTabId, {
      type: 'WA_TRIGGER_GENERATE',
      model: currentSettings.selectedModel,
      useVision: currentSettings.useVision,
    });
    window.close();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-demo]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!activeTabId) return;
      const index = Number(btn.getAttribute('data-demo') || 0);
      await sendTabMessageWithAutoInject(activeTabId, { type: 'WA_TRIGGER_DEMO', index });
      window.close();
    });
  });

  document.getElementById('btn-random-page')?.addEventListener('click', async () => {
    if (!cachedCatalog) {
      await loadCatalog();
    }
    const recent = cachedCatalog?.recent || [];
    if (recent.length > 0) {
      const randomEntry = recent[Math.floor(Math.random() * recent.length)];
      chrome.tabs.create({ url: randomEntry.url });
    }
  });

  document.getElementById('btn-refresh-catalog')?.addEventListener('click', () => {
    loadCatalog();
  });

  document.getElementById('btn-save-settings')?.addEventListener('click', async () => {
    const newSettings: Partial<ExtensionSettings> = {
      pioneerUsername:
        (document.getElementById('input-username') as HTMLInputElement).value.trim() ||
        'Pionnier',
      selectedModel: (document.getElementById('select-model') as HTMLSelectElement).value,
      useVision: (document.getElementById('check-vision') as HTMLInputElement).checked,
      autoArcadeMode: (document.getElementById('check-auto-arcade') as HTMLInputElement).checked,
      serverBaseUrl:
        (document.getElementById('input-server-url') as HTMLInputElement).value.trim() ||
        'http://localhost:3847',
    };

    const res = await chrome.runtime.sendMessage({
      type: 'WA_SAVE_SETTINGS',
      settings: newSettings,
    });
    if (res?.ok && res.settings) {
      currentSettings = res.settings;
    }

    const toast = document.getElementById('settings-saved-toast')!;
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 2000);
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

document.addEventListener('DOMContentLoaded', async () => {
  setupTabs();
  setupActions();
  await loadSettingsIntoForm();
  await inspectCurrentTab();
  await loadCatalog();
});
