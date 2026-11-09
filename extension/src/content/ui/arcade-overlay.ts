import type { Cartridge } from '@webarcade/shared';
import { AVAILABLE_MODELS, type ExtensionSettings } from '../../shared-messages.js';
import { debugLogger, type ClientLogEntry } from '../debug-logger.js';

export interface OverlayCallbacks {
  onPlayClicked: () => void;
  onGenerateClicked: (model: string, useVision: boolean) => void;
  onPublishClicked: (pioneerUsername: string) => void;
  onRestartClicked: () => void;
  onStopClicked: () => void;
  onDemoClicked: (index: number) => void;
}

/**
 * Interface utilisateur injectée sur la page :
 * - Console Debug temps-réel (Mode Dev/Debug avec logs détaillés, erreurs et télémétrie moteur)
 * - Badge flottant (« 🎮 Jouer ! », « ✨ Générer le jeu », « ⚠️ Jeu obsolète »)
 * - Panneau Atelier Pionnier (choix du modèle IA + toggle Vision + démos)
 * - Animation « Scan Arcade »
 * - Barre de contrôle en jeu
 */
export class ArcadePageOverlay {
  private rootEl: HTMLElement;
  private controlsContainerEl: HTMLElement;
  private debugPanelEl: HTMLElement;
  private debugLogListEl: HTMLElement;
  private debugMetricsEl: HTMLElement;
  private scanOverlayEl: HTMLElement | null = null;

  private callbacks: OverlayCallbacks;
  private settings: ExtensionSettings;
  private debugOpen = false;

  constructor(settings: ExtensionSettings, callbacks: OverlayCallbacks) {
    this.settings = settings;
    this.callbacks = callbacks;

    this.rootEl = document.createElement('div');
    this.rootEl.id = 'webarcade-ui-root';
    this.rootEl.setAttribute('data-webarcade-ui', 'true');
    this.rootEl.style.cssText = `
      position: fixed;
      bottom: 16px;
      right: 16px;
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 10px;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      color: #f8fafc;
      user-select: none;
      pointer-events: auto;
    `;

    // Panneau Console Debug au-dessus du badge principal
    this.debugPanelEl = document.createElement('div');
    this.debugPanelEl.id = 'webarcade-debug-drawer';
    this.debugPanelEl.style.cssText = `
      width: min(460px, 92vw);
      max-height: 320px;
      background: rgba(9, 13, 22, 0.96);
      border: 2px solid #38bdf8;
      border-radius: 14px;
      box-shadow: 0 16px 45px rgba(0, 0, 0, 0.75);
      display: none;
      flex-direction: column;
      overflow: hidden;
      font-family: 'Consolas', 'Monaco', monospace;
      font-size: 11px;
    `;

    this.debugPanelEl.innerHTML = `
      <div style="
        display:flex;justify-content:space-between;align-items:center;
        padding:7px 12px;background:#0f172a;border-bottom:1px solid #1e293b;
      ">
        <span style="font-weight:800;color:#38bdf8;">🐞 WebArcade Dev/Debug Console</span>
        <div style="display:flex;gap:6px;">
          <button id="wa-dbg-copy" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:5px;padding:2px 7px;font-size:10px;cursor:pointer;">📋 Copier</button>
          <button id="wa-dbg-clear" style="background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:5px;padding:2px 7px;font-size:10px;cursor:pointer;">🗑️ Vider</button>
          <button id="wa-dbg-close" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:13px;">✕</button>
        </div>
      </div>
      <div id="wa-dbg-metrics" style="
        padding:5px 12px;background:#131c31;border-bottom:1px solid #1e293b;
        color:#ffea00;font-size:10px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;
      ">
        <span>État: Initialisation...</span>
      </div>
      <div id="wa-dbg-logs" style="
        padding:8px 10px;overflow-y:auto;max-height:220px;display:flex;flex-direction:column;gap:4px;
        user-select:text;
      "></div>
    `;

    this.debugMetricsEl = this.debugPanelEl.querySelector('#wa-dbg-metrics') as HTMLElement;
    this.debugLogListEl = this.debugPanelEl.querySelector('#wa-dbg-logs') as HTMLElement;

    this.controlsContainerEl = document.createElement('div');
    this.controlsContainerEl.id = 'webarcade-controls-container';

    this.rootEl.appendChild(this.debugPanelEl);
    this.rootEl.appendChild(this.controlsContainerEl);
    document.body.appendChild(this.rootEl);

    this.setupDebugPanelEvents();
    this.renderDebugEntries(debugLogger.getEntries());

    debugLogger.subscribe((entries, latest) => {
      this.renderDebugEntries(entries);
      // Ouvre automatiquement le panneau Debug si une erreur survient
      if (latest.level === 'ERROR') {
        this.setDebugOpen(true);
      }
    });
  }

  public updateSettings(settings: ExtensionSettings): void {
    this.settings = settings;
  }

  public setDebugOpen(open: boolean): void {
    this.debugOpen = open;
    this.debugPanelEl.style.display = open ? 'flex' : 'none';
  }

  public toggleDebugOpen(): void {
    this.setDebugOpen(!this.debugOpen);
  }

  public updateDiagnosticsBanner(text: string): void {
    this.debugMetricsEl.textContent = text;
  }

  private setupDebugPanelEvents(): void {
    this.debugPanelEl.querySelector('#wa-dbg-close')?.addEventListener('click', () => {
      this.setDebugOpen(false);
    });
    this.debugPanelEl.querySelector('#wa-dbg-clear')?.addEventListener('click', () => {
      debugLogger.clear();
    });
    this.debugPanelEl.querySelector('#wa-dbg-copy')?.addEventListener('click', () => {
      const text = debugLogger
        .getEntries()
        .map(
          (e) =>
            `[${e.timestamp.slice(11, 23)}] [${e.level}] ${e.event}${
              e.details ? `\n  ${e.details}` : ''
            }`
        )
        .join('\n');
      navigator.clipboard?.writeText(text).catch(() => {});
      debugLogger.info('Logs copiés dans le presse-papiers !');
    });
  }

  private renderDebugEntries(entries: ClientLogEntry[]): void {
    if (!this.debugLogListEl) return;
    this.debugLogListEl.innerHTML = entries
      .slice(-60)
      .map((e) => {
        const color =
          e.level === 'ERROR'
            ? '#ff4d6d'
            : e.level === 'WARN'
            ? '#fbbf24'
            : e.level === 'DEBUG'
            ? '#94a3b8'
            : '#38bdf8';
        return `
          <div style="line-height:1.35;border-bottom:1px solid rgba(255,255,255,0.05);padding-bottom:3px;">
            <span style="color:#64748b;">[${e.timestamp.slice(11, 19)}]</span>
            <strong style="color:${color};">[${e.level}]</strong>
            <span style="color:#e2e8f0;">${this.escape(e.event)}</span>
            ${
              e.details
                ? `<pre style="margin:2px 0 0 12px;color:#94a3b8;white-space:pre-wrap;word-break:break-all;font-size:10px;">${this.escape(
                    e.details.slice(0, 400)
                  )}</pre>`
                : ''
            }
          </div>
        `;
      })
      .join('');
    this.debugLogListEl.scrollTop = this.debugLogListEl.scrollHeight;
  }

  /**
   * Affiche le badge flottant lorsque aucun jeu n'est en cours d'exécution.
   */
  public renderIdleBadge(state: {
    hasCartridge: boolean;
    selectorsValid: boolean;
    cartridge: Cartridge | null;
  }): void {
    this.hideScanAnimation();

    if (state.hasCartridge && state.cartridge) {
      const c = state.cartridge;
      this.controlsContainerEl.innerHTML = `
        <div style="
          display:flex;
          align-items:center;
          gap:8px;
          background:linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%);
          border:2px solid ${state.selectorsValid ? '#00e676' : '#f59e0b'};
          border-radius:999px;
          padding:7px 14px;
          box-shadow:0 8px 28px rgba(0,230,118,0.28);
        ">
          <button id="wa-badge-play" style="
            display:flex;align-items:center;gap:8px;background:#00e676;color:#052e16;
            border:none;border-radius:999px;padding:7px 14px;font-weight:900;font-size:13px;cursor:pointer;
          ">
            🎮 Jouer ! (${this.escape(c.meta.title.slice(0, 26))})
          </button>
          <button id="wa-btn-open-workshop" title="Générer un nouveau jeu avec l'IA ou tester une démo" style="
            background:#3b0764;color:#e9d5ff;border:1px solid #c084fc;border-radius:999px;
            padding:6px 10px;font-size:11px;font-weight:700;cursor:pointer;
          ">✨ IA / Démo</button>
          <button id="wa-btn-toggle-debug" title="Ouvrir/Fermer la console Debug" style="
            background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:999px;
            padding:6px 10px;font-size:11px;font-weight:700;cursor:pointer;
          ">🐞 Logs</button>
        </div>
      `;

      this.controlsContainerEl
        .querySelector('#wa-badge-play')
        ?.addEventListener('click', (e) => {
          e.stopPropagation();
          debugLogger.info('Clic utilisateur sur le bouton "🎮 Jouer !"');
          this.callbacks.onPlayClicked();
        });

      this.controlsContainerEl
        .querySelector('#wa-btn-open-workshop')
        ?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.renderPioneerLauncher();
        });

      this.controlsContainerEl
        .querySelector('#wa-btn-toggle-debug')
        ?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.toggleDebugOpen();
        });
      return;
    }

    // Aucun jeu : Visiteur = Pionnier
    this.controlsContainerEl.innerHTML = `
      <div style="
        display:flex;
        align-items:center;
        gap:8px;
        background:linear-gradient(135deg, #1e1b4b 0%, #3b0764 100%);
        border:2px solid #c084fc;
        border-radius:999px;
        padding:7px 14px;
        box-shadow:0 8px 28px rgba(192,132,252,0.35);
      ">
        <button id="wa-badge-pioneer" style="
          display:flex;align-items:center;gap:8px;background:linear-gradient(90deg, #a855f7, #ec4899);
          color:#fff;border:none;border-radius:999px;padding:7px 14px;font-weight:800;font-size:13px;cursor:pointer;
        ">
          ✨ Générer le jeu de cette page !
        </button>
        <button id="wa-btn-toggle-debug" title="Ouvrir/Fermer la console Debug" style="
          background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:999px;
          padding:6px 10px;font-size:11px;font-weight:700;cursor:pointer;
        ">🐞 Logs</button>
      </div>
    `;
    this.controlsContainerEl
      .querySelector('#wa-badge-pioneer')
      ?.addEventListener('click', (e) => {
        e.stopPropagation();
        debugLogger.info('Ouverture de l\'Atelier Pionnier WebArcade');
        this.renderPioneerLauncher();
      });
    this.controlsContainerEl
      .querySelector('#wa-btn-toggle-debug')
      ?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleDebugOpen();
      });
  }

  /**
   * Panneau de lancement Pionnier (choix du modèle IA + toggle Vision Screenshot + démos).
   */
  public renderPioneerLauncher(): void {
    const modelOptions = AVAILABLE_MODELS.map(
      (m) =>
        `<option value="${this.escape(m.id)}" ${
          m.id === this.settings.selectedModel ? 'selected' : ''
        }>${this.escape(m.label)}</option>`
    ).join('');

    this.controlsContainerEl.innerHTML = `
      <div style="
        width:340px;
        background:#0f172a;
        border:2px solid #c084fc;
        border-radius:16px;
        padding:16px;
        box-shadow:0 16px 40px rgba(0,0,0,0.65);
        color:#f8fafc;
      ">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span style="font-weight:900;font-size:14px;color:#e9d5ff;">✨ Atelier Pionnier WebArcade</span>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="wa-launcher-debug" style="background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:6px;padding:3px 7px;font-size:10px;cursor:pointer;">🐞 Logs</button>
            <button id="wa-close-launcher" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:16px;">✕</button>
          </div>
        </div>

        <label style="display:block;font-size:11px;color:#cbd5e1;margin-bottom:4px;">Modèle d'IA :</label>
        <select id="wa-select-model" style="
          width:100%;padding:7px 10px;border-radius:8px;border:1px solid #334155;
          background:#1e293b;color:#f8fafc;font-size:12px;margin-bottom:10px;
        ">${modelOptions}</select>

        <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#cbd5e1;margin-bottom:12px;cursor:pointer;">
          <input type="checkbox" id="wa-check-vision" ${this.settings.useVision ? 'checked' : ''} />
          <span>📸 Inclure un Screenshot (Mode DOM + Vision)</span>
        </label>

        <button id="wa-start-gen" style="
          width:100%;
          background:linear-gradient(90deg, #a855f7, #ec4899);
          color:#fff;
          border:none;
          border-radius:10px;
          padding:10px;
          font-weight:800;
          font-size:13px;
          cursor:pointer;
          margin-bottom:8px;
        ">⚡ Générer le jeu sur-mesure</button>

        <div style="border-top:1px solid #1e293b;padding-top:8px;margin-top:4px;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;color:#64748b;">Tester une démo :</span>
          <div style="display:flex;gap:4px;">
            <button class="wa-demo-btn" data-idx="0" style="background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;">#1 Shooter</button>
            <button class="wa-demo-btn" data-idx="1" style="background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;">#2 Breakout</button>
            <button class="wa-demo-btn" data-idx="2" style="background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;">#3 Mots</button>
          </div>
        </div>
      </div>
    `;

    this.controlsContainerEl.querySelector('#wa-launcher-debug')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleDebugOpen();
    });

    this.controlsContainerEl.querySelector('#wa-close-launcher')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.renderIdleBadge({ hasCartridge: false, selectorsValid: false, cartridge: null });
    });

    this.controlsContainerEl.querySelector('#wa-start-gen')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const selectEl = this.controlsContainerEl.querySelector('#wa-select-model') as HTMLSelectElement;
      const visionEl = this.controlsContainerEl.querySelector('#wa-check-vision') as HTMLInputElement;
      this.setDebugOpen(true);
      this.callbacks.onGenerateClicked(
        selectEl?.value || this.settings.selectedModel,
        Boolean(visionEl?.checked)
      );
    });

    this.controlsContainerEl.querySelectorAll('.wa-demo-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number((btn as HTMLElement).getAttribute('data-idx') || 0);
        debugLogger.info(`Lancement manuel de la Cartouche Démo #${idx + 1}`);
        this.callbacks.onDemoClicked(idx);
      });
    });
  }

  /**
   * Affiche l'animation « Scan Arcade » sur la page pendant l'appel au LLM.
   */
  public showScanAnimation(modelName: string): void {
    this.hideScanAnimation();
    const overlay = document.createElement('div');
    overlay.setAttribute('data-webarcade-ui', 'true');
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      pointer-events: none;
      background: radial-gradient(circle at center, rgba(168,85,247,0.12) 0%, rgba(15,23,42,0.55) 100%);
      overflow: hidden;
      font-family: 'Inter', system-ui, sans-serif;
    `;

    overlay.innerHTML = `
      <style>
        @keyframes waLaserScan {
          0% { top: 0%; opacity: 0.9; }
          50% { top: 96%; opacity: 1; }
          100% { top: 0%; opacity: 0.9; }
        }
      </style>
      <div style="
        position:absolute;left:0;right:0;height:4px;
        background:linear-gradient(90deg, transparent, #00f0ff, #c084fc, #00f0ff, transparent);
        box-shadow:0 0 24px 6px rgba(0,240,255,0.75);
        animation:waLaserScan 2.2s ease-in-out infinite;
      "></div>
    `;

    document.body.appendChild(overlay);
    this.scanOverlayEl = overlay;
    this.controlsContainerEl.innerHTML = `
      <div style="
        background:rgba(15,23,42,0.95);
        border:2px solid #00f0ff;
        border-radius:14px;
        padding:12px 18px;
        color:#f8fafc;
        box-shadow:0 10px 30px rgba(0,0,0,0.6);
      ">
        <div style="font-weight:900;font-size:13px;color:#00f0ff;margin-bottom:3px;">
          🔍 SCAN ARCADE EN COURS...
        </div>
        <div style="font-size:11px;color:#cbd5e1;">
          Modèle : <strong>${this.escape(modelName)}</strong> (voir les logs ci-dessus)
        </div>
      </div>
    `;
  }

  public hideScanAnimation(): void {
    if (this.scanOverlayEl) {
      this.scanOverlayEl.remove();
      this.scanOverlayEl = null;
    }
  }

  /**
   * Affiche la barre de contrôle en cours de partie (avec options Pionnier si brouillon).
   */
  public renderActiveGameBar(cartridge: Cartridge, isDraft: boolean, statusMsg?: string): void {
    this.hideScanAnimation();

    this.controlsContainerEl.innerHTML = `
      <div style="
        display:flex;
        flex-wrap:wrap;
        align-items:center;
        gap:8px;
        background:rgba(15, 23, 42, 0.94);
        border:2px solid ${isDraft ? '#c084fc' : '#00e676'};
        border-radius:14px;
        padding:8px 12px;
        box-shadow:0 10px 30px rgba(0,0,0,0.65);
      ">
        <div style="display:flex;flex-direction:column;margin-right:6px;">
          <span style="font-size:12px;font-weight:800;color:#ffea00;">
            🎮 ${this.escape(cartridge.meta.title)}
          </span>
          <span style="font-size:10px;color:#94a3b8;">
            ${
              statusMsg
                ? this.escape(statusMsg)
                : isDraft
                ? 'Mode Test Pionnier — Clique/Bouge la souris !'
                : `Par @${this.escape(cartridge.pioneer.username)}`
            }
          </span>
        </div>

        ${
          isDraft
            ? `
          <input id="wa-input-pioneer" type="text" value="${this.escape(
            this.settings.pioneerUsername
          )}" placeholder="Ton pseudo" style="
            width:90px;padding:5px 8px;border-radius:8px;border:1px solid #475569;
            background:#1e293b;color:#fff;font-size:11px;
          " />
          <button id="wa-bar-publish" style="
            background:#00e676;color:#052e16;border:none;border-radius:8px;
            padding:6px 12px;font-size:12px;font-weight:800;cursor:pointer;
          ">🚀 Publier</button>
          <button id="wa-bar-reroll" style="
            background:#a855f7;color:#fff;border:none;border-radius:8px;
            padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;
          ">🔄 Relancer l'IA</button>
        `
            : ''
        }

        <button id="wa-bar-restart" style="
          background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:8px;
          padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;
        ">🔁 Rejouer</button>
        <button id="wa-bar-debug" style="
          background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:8px;
          padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;
        ">🐞 Logs</button>
        <button id="wa-bar-stop" style="
          background:#ef4444;color:#fff;border:none;border-radius:8px;
          padding:6px 10px;font-size:12px;font-weight:800;cursor:pointer;
        ">✕ Quitter (ESC)</button>
      </div>
    `;

    this.controlsContainerEl.querySelector('#wa-bar-publish')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const inputEl = this.controlsContainerEl.querySelector('#wa-input-pioneer') as HTMLInputElement;
      const username = inputEl?.value?.trim() || this.settings.pioneerUsername || 'Pionnier';
      this.callbacks.onPublishClicked(username);
    });

    this.controlsContainerEl.querySelector('#wa-bar-reroll')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onGenerateClicked(this.settings.selectedModel, this.settings.useVision);
    });

    this.controlsContainerEl.querySelector('#wa-bar-restart')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onRestartClicked();
    });

    this.controlsContainerEl.querySelector('#wa-bar-debug')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleDebugOpen();
    });

    this.controlsContainerEl.querySelector('#wa-bar-stop')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onStopClicked();
    });
  }

  private escape(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
