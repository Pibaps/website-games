import { normalizeUrl, type Cartridge } from '@webarcade/shared';
import {
  DEFAULT_SETTINGS,
  type ContentScriptMessage,
  type ExtensionSettings,
  type PageArcadeStatus,
} from '../shared-messages.js';
import { debugLogger } from './debug-logger.js';
import { WebArcadeEngine } from './engine/webarcade-engine.js';
import {
  extractPageContext,
  verifyCartridgeRequirements,
} from './extractor/dom-cartographer.js';
import { DEMO_CARTRIDGES } from './sandbox/demo-cartridges.js';
import { executeCartridgeInSandbox } from './sandbox/sandbox-runner.js';
import { DOMSnapshotManager } from './snapshot/snapshot-manager.js';
import { ArcadePageOverlay } from './ui/arcade-overlay.js';

class WebArcadeContentController {
  private settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
  private overlay: ArcadePageOverlay;
  private snapshot: DOMSnapshotManager | null = null;
  private engine: WebArcadeEngine | null = null;
  private diagIntervalId: number | null = null;

  private currentCartridge: Cartridge | null = null;
  private isDraft = false;
  private isPlaying = false;
  private selectorsValid = true;
  private matchRatio = 1;

  constructor() {
    this.overlay = new ArcadePageOverlay(this.settings, {
      onPlayClicked: () => {
        if (this.currentCartridge) {
          this.launchCartridge(this.currentCartridge, this.isDraft);
        } else {
          debugLogger.warn('Aucune cartouche chargée lors du clic sur Jouer -> Lancement Démo #1');
          this.launchCartridge(DEMO_CARTRIDGES[0], true);
        }
      },
      onGenerateClicked: (model, useVision) => {
        this.generateNewGame(model, useVision);
      },
      onPublishClicked: (pioneerUsername) => {
        this.publishCurrentDraft(pioneerUsername);
      },
      onRestartClicked: () => {
        if (this.currentCartridge) {
          this.launchCartridge(this.currentCartridge, this.isDraft);
        }
      },
      onStopClicked: () => {
        debugLogger.info('Arrêt du jeu demandé par l\'utilisateur -> Rollback DOM');
        this.stopGameAndRollback();
      },
      onDemoClicked: (index) => {
        const demo = DEMO_CARTRIDGES[index] || DEMO_CARTRIDGES[0];
        this.currentCartridge = demo;
        this.isDraft = true;
        this.launchCartridge(demo, true);
      },
    });

    this.setupKeyboardEscape();
    this.setupMessageListener();
    this.initPageCheck();
  }

  private setupKeyboardEscape(): void {
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && this.isPlaying) {
          e.preventDefault();
          e.stopPropagation();
          debugLogger.info('Touche ESC pressée -> Arrêt du jeu & Rollback DOM');
          this.stopGameAndRollback();
        }
      },
      true
    );
  }

  private async initPageCheck(): Promise<void> {
    const norm = normalizeUrl(window.location.href);
    debugLogger.info(`Content Script initialisé sur ${norm.canonicalUrl}`, {
      canonicalKey: norm.canonicalKey,
      cartridgeId: norm.cartridgeId,
    });

    try {
      const settingsRes = await chrome.runtime.sendMessage({ type: 'WA_GET_SETTINGS' });
      if (settingsRes?.ok && settingsRes.settings) {
        this.settings = settingsRes.settings;
        this.overlay.updateSettings(this.settings);
      }

      if (this.settings.debugMode) {
        this.overlay.setDebugOpen(true);
      }

      const checkRes = await chrome.runtime.sendMessage({
        type: 'WA_CHECK_CARTRIDGE',
        url: window.location.href,
      });

      if (checkRes?.ok && checkRes.found && checkRes.cartridge) {
        this.currentCartridge = checkRes.cartridge as Cartridge;
        this.isDraft = false;
        const reqCheck = verifyCartridgeRequirements(this.currentCartridge);
        this.selectorsValid = reqCheck.valid;
        this.matchRatio = reqCheck.matchRatio;

        debugLogger.info(
          `Cartouche trouvée : "${this.currentCartridge.meta.title}" (source=${checkRes.source || 'server'})`,
          {
            selectorsValid: reqCheck.valid,
            matchRatio: reqCheck.matchRatio,
            matched: reqCheck.matched,
            missing: reqCheck.missing,
          }
        );

        this.overlay.updateDiagnosticsBanner(
          `Prêt | Cartouche: "${this.currentCartridge.meta.title}" | Sélecteurs: ${Math.round(
            reqCheck.matchRatio * 100
          )}%`
        );

        this.overlay.renderIdleBadge({
          hasCartridge: true,
          selectorsValid: this.selectorsValid,
          cartridge: this.currentCartridge,
        });

        if (this.settings.autoArcadeMode && this.selectorsValid) {
          this.launchCartridge(this.currentCartridge, false);
        }
      } else {
        debugLogger.info('Aucune cartouche existante pour cette page -> Mode Pionnier prêt');
        this.overlay.updateDiagnosticsBanner(`Mode Pionnier | ID: ${norm.cartridgeId}`);
        this.overlay.renderIdleBadge({
          hasCartridge: false,
          selectorsValid: false,
          cartridge: null,
        });
      }
    } catch (err: any) {
      debugLogger.error(`Erreur lors de initPageCheck : ${err?.message || String(err)}`);
      this.overlay.renderIdleBadge({
        hasCartridge: false,
        selectorsValid: false,
        cartridge: null,
      });
    }
  }

  public launchCartridge(cartridge: Cartridge, isDraft: boolean, statusMsg?: string): void {
    this.stopGameAndRollback(false);

    debugLogger.info(`🚀 Lancement de la cartouche "${cartridge.meta.title}" (brouillon=${isDraft})`, {
      id: cartridge.id,
      model: cartridge.pioneer.model,
      instruction: cartridge.meta.instruction,
      scriptLength: cartridge.script.length,
    });

    this.currentCartridge = cartridge;
    this.isDraft = isDraft;
    this.isPlaying = true;

    this.snapshot = new DOMSnapshotManager();
    this.snapshot.capturePageState();

    this.engine = new WebArcadeEngine(this.snapshot, {
      onRestartRequested: () => this.launchCartridge(cartridge, isDraft),
      onExitRequested: () => this.stopGameAndRollback(),
    });

    const wa = this.engine.getSDK();
    const execResult = executeCartridgeInSandbox(cartridge.script, wa);

    if (!execResult.success) {
      debugLogger.error(
        `❌ Échec d'exécution du script de la cartouche dans la sandbox Sval`,
        execResult.errors
      );
      this.overlay.setDebugOpen(true);
      this.stopGameAndRollback();
      return;
    }

    const diag = this.engine.getDiagnostics();
    debugLogger.info(
      `✅ Moteur WebArcade démarré à 60 FPS ! Entités initiales: ${diag.entityCount}, Timers: ${diag.timerCount}, Callbacks onUpdate: ${diag.updateCallbackCount}, Collisions: ${diag.collisionCount}`
    );

    this.engine.start();
    this.engine.showGameIntro(cartridge.meta);
    this.overlay.renderActiveGameBar(cartridge, isDraft, statusMsg);

    this.diagIntervalId = window.setInterval(() => {
      if (!this.engine) return;
      const d = this.engine.getDiagnostics();
      this.overlay.updateDiagnosticsBanner(
        `EN JEU (${d.elapsedSec}s) | Entités: ${d.entityCount} | Timers: ${d.timerCount} | onUpdate: ${d.updateCallbackCount}`
      );
    }, 500);
  }

  public stopGameAndRollback(restoreIdleBadge = true): void {
    if (this.diagIntervalId !== null) {
      clearInterval(this.diagIntervalId);
      this.diagIntervalId = null;
    }
    if (this.engine) {
      this.engine.stop();
      this.engine = null;
    }
    if (this.snapshot) {
      this.snapshot.rollback();
      this.snapshot = null;
    }
    this.isPlaying = false;

    if (restoreIdleBadge) {
      this.overlay.updateDiagnosticsBanner('État: En attente (Page restaurée)');
      this.overlay.renderIdleBadge({
        hasCartridge: Boolean(this.currentCartridge && !this.isDraft),
        selectorsValid: this.selectorsValid,
        cartridge: this.currentCartridge,
      });
    }
  }

  public async generateNewGame(model?: string, useVision?: boolean): Promise<void> {
    this.stopGameAndRollback(false);

    const chosenModel = model || this.settings.selectedModel;
    const visionEnabled = useVision ?? this.settings.useVision;

    debugLogger.info(`Extraction du contexte DOM de la page en cours...`);
    const context = extractPageContext();
    debugLogger.info(
      `Contexte DOM extrait : ${context.elements.length} éléments clés, ${context.textSnippets.length} extraits textuels`,
      {
        title: context.title,
        sampleSelectors: context.elements.slice(0, 6).map((e) => `${e.role}: ${e.selector}`),
      }
    );

    if (visionEnabled) {
      try {
        debugLogger.info('Capture du screenshot de l\'onglet (Mode Vision)...');
        const snapRes = await chrome.runtime.sendMessage({ type: 'WA_CAPTURE_SCREENSHOT' });
        if (snapRes?.ok && snapRes.screenshotBase64) {
          context.screenshotBase64 = snapRes.screenshotBase64;
          debugLogger.info(`Screenshot capturé (${Math.round(snapRes.screenshotBase64.length / 1024)} Ko)`);
        }
      } catch (err: any) {
        debugLogger.warn(`Impossible de capturer le screenshot : ${err?.message || err}`);
      }
    }

    this.overlay.showScanAnimation(chosenModel);
    this.overlay.updateDiagnosticsBanner(`Appel IA en cours (${chosenModel})...`);
    debugLogger.info(`Envoi de la requête de génération au serveur (modèle="${chosenModel}")...`);

    try {
      const genRes = await chrome.runtime.sendMessage({
        type: 'WA_GENERATE_GAME',
        context,
        model: chosenModel,
        pioneerUsername: this.settings.pioneerUsername,
        useVision: visionEnabled,
      });

      this.overlay.hideScanAnimation();

      if (genRes?.ok && genRes.cartridge) {
        const draftCartridge = genRes.cartridge as Cartridge;
        debugLogger.info(
          `🎉 Cartouche reçue du serveur : "${draftCartridge.meta.title}"`,
          {
            instruction: draftCartridge.meta.instruction,
            description: draftCartridge.meta.description,
            retried: genRes.retried,
          }
        );
        this.launchCartridge(draftCartridge, true);
      } else {
        debugLogger.error(
          `Erreur retournée par /api/generate : ${genRes?.error || 'Erreur inconnue'}`,
          genRes?.validationErrors
        );
        this.overlay.setDebugOpen(true);
        this.overlay.renderPioneerLauncher();
      }
    } catch (err: any) {
      this.overlay.hideScanAnimation();
      debugLogger.error(`Exception lors de WA_GENERATE_GAME : ${err?.message || String(err)}`);
      this.overlay.setDebugOpen(true);
      this.overlay.renderPioneerLauncher();
    }
  }

  private async publishCurrentDraft(pioneerUsername: string): Promise<void> {
    if (!this.currentCartridge) return;
    this.currentCartridge.pioneer.username = pioneerUsername;

    debugLogger.info(`Publication de la cartouche "${this.currentCartridge.meta.title}" par @${pioneerUsername}...`);

    await chrome.runtime.sendMessage({
      type: 'WA_SAVE_SETTINGS',
      settings: { pioneerUsername },
    });
    this.settings.pioneerUsername = pioneerUsername;

    const res = await chrome.runtime.sendMessage({
      type: 'WA_PUBLISH_GAME',
      cartridge: this.currentCartridge,
    });

    if (res?.ok) {
      this.isDraft = false;
      this.selectorsValid = true;
      debugLogger.info(`✅ Cartouche publiée avec succès dans ${res.repoPath} !`, res);
      this.overlay.renderActiveGameBar(
        this.currentCartridge,
        false,
        res.publishedToGitHub
          ? '✅ Publié sur GitHub & Catalogue !'
          : '✅ Sauvegardé dans games-repo/ !'
      );
    } else {
      debugLogger.error(`❌ Échec de publication : ${res?.error || 'Erreur inconnue'}`);
      this.overlay.renderActiveGameBar(
        this.currentCartridge,
        true,
        `⚠️ ${res?.error || 'Erreur de publication'}`
      );
    }
  }

  public getStatus(): PageArcadeStatus {
    const norm = normalizeUrl(window.location.href);
    return {
      url: norm.canonicalUrl,
      canonicalKey: norm.canonicalKey,
      cartridgeId: norm.cartridgeId,
      hasCartridge: Boolean(this.currentCartridge && !this.isDraft),
      selectorsValid: this.selectorsValid,
      matchRatio: this.matchRatio,
      cartridge: this.currentCartridge,
      isDraft: this.isDraft,
      isPlaying: this.isPlaying,
    };
  }

  private setupMessageListener(): void {
    chrome.runtime.onMessage.addListener(
      (msg: ContentScriptMessage, _sender, sendResponse) => {
        debugLogger.info(`Message reçu depuis le Popup : ${msg.type}`);
        switch (msg.type) {
          case 'WA_GET_PAGE_STATUS': {
            sendResponse({ ok: true, status: this.getStatus() });
            break;
          }
          case 'WA_TRIGGER_PLAY': {
            if (this.currentCartridge) {
              this.launchCartridge(this.currentCartridge, this.isDraft);
            } else {
              this.launchCartridge(DEMO_CARTRIDGES[0], true);
            }
            sendResponse({ ok: true, status: this.getStatus() });
            break;
          }
          case 'WA_TRIGGER_GENERATE': {
            this.overlay.setDebugOpen(true);
            this.generateNewGame(msg.model, msg.useVision);
            sendResponse({ ok: true });
            break;
          }
          case 'WA_TRIGGER_DEMO': {
            const idx = msg.index ?? 0;
            const demo = DEMO_CARTRIDGES[idx] || DEMO_CARTRIDGES[0];
            this.launchCartridge(demo, true);
            sendResponse({ ok: true });
            break;
          }
          default:
            sendResponse({ ok: false });
        }
        return false;
      }
    );
  }
}

if (typeof window !== 'undefined' && !(window as any).__WEBARCADE_INITIALIZED__) {
  (window as any).__WEBARCADE_INITIALIZED__ = true;
  new WebArcadeContentController();
}
