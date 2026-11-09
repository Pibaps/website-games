import type {
  EntityOptions,
  GameEntity,
  WebArcadeSDK,
} from '@webarcade/shared';
import { DOMSnapshotManager } from '../snapshot/snapshot-manager.js';
import { debugLogger } from '../debug-logger.js';
import { GameEntityImpl } from './entity.js';
import { FXEngine } from './fx.js';
import { InputEngine } from './input.js';
import { SoundEngine } from './sound.js';

interface CollisionSubscription {
  getGroupA: () => GameEntity[];
  getGroupB: () => GameEntity[];
  callback: (a: GameEntity, b: GameEntity) => void;
}

interface ScheduledTimer {
  id: number;
  intervalSec: number;
  remainingSec: number;
  repeating: boolean;
  cancelled: boolean;
  callback: () => void;
}

export interface EngineCallbacks {
  onRestartRequested?: () => void;
  onExitRequested?: () => void;
}

/**
 * Moteur principal WebArcade fournissant l'objet `wa` passé à `createGame(wa)`.
 */
export class WebArcadeEngine {
  private snapshot: DOMSnapshotManager;
  private stageEl: HTMLElement;
  private hudEl: HTMLElement;
  private statsContainerEl: HTMLElement;
  private progressBarContainerEl: HTMLElement;
  private announceEl: HTMLElement;
  private introCardEl: HTMLElement | null = null;
  private endScreenEl: HTMLElement | null = null;

  private fxEngine: FXEngine;
  private inputEngine: InputEngine;
  private soundEngine: SoundEngine;

  private entities: GameEntityImpl[] = [];
  private domElementToEntity = new Map<HTMLElement, GameEntityImpl>();
  private updateCallbacks: Array<(dt: number, elapsed: number) => void> = [];
  private collisionSubscriptions: CollisionSubscription[] = [];
  private timers: ScheduledTimer[] = [];
  private timerIdCounter = 0;

  private gravity = { x: 0, y: 0 };
  private statsMap = new Map<string, HTMLElement>();
  private rafId: number | null = null;
  private running = false;
  private ended = false;
  private lastTimestamp = 0;
  private elapsedSec = 0;
  private announceTimeoutId: number | null = null;
  private callbacks: EngineCallbacks;

  constructor(snapshot: DOMSnapshotManager, callbacks: EngineCallbacks = {}) {
    this.snapshot = snapshot;
    this.callbacks = callbacks;

    this.stageEl = document.createElement('div');
    this.stageEl.id = 'webarcade-stage';
    this.stageEl.style.cssText = `
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 2147483640;
      overflow: hidden;
    `;
    document.body.appendChild(this.stageEl);
    this.snapshot.registerCreatedNode(this.stageEl);

    this.hudEl = document.createElement('div');
    this.hudEl.id = 'webarcade-hud';
    this.hudEl.setAttribute('data-webarcade-ui', 'true');
    this.hudEl.style.cssText = `
      position: fixed;
      top: 12px;
      left: 16px;
      right: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      pointer-events: none;
      z-index: 2147483645;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
    `;

    this.statsContainerEl = document.createElement('div');
    this.statsContainerEl.style.cssText = `
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-self: flex-start;
      pointer-events: none;
    `;
    this.hudEl.appendChild(this.statsContainerEl);

    this.progressBarContainerEl = document.createElement('div');
    this.progressBarContainerEl.style.cssText = `
      margin-top: 8px;
      width: min(460px, 85vw);
      display: none;
      background: rgba(15, 18, 28, 0.88);
      border: 2px solid #00f0ff;
      border-radius: 999px;
      padding: 4px 10px;
      box-shadow: 0 4px 18px rgba(0, 240, 255, 0.35);
      color: #fff;
      font-size: 12px;
      font-weight: 800;
    `;
    this.hudEl.appendChild(this.progressBarContainerEl);

    this.announceEl = document.createElement('div');
    this.announceEl.style.cssText = `
      position: fixed;
      top: 42%;
      left: 50%;
      transform: translate(-50%, -50%) scale(0.8);
      opacity: 0;
      pointer-events: none;
      z-index: 2147483646;
      font-family: 'Impact', 'Arial Black', system-ui, sans-serif;
      font-size: clamp(32px, 5.5vw, 64px);
      font-weight: 900;
      letter-spacing: 2px;
      text-transform: uppercase;
      text-align: center;
      color: #ffea00;
      text-shadow: 0 4px 0 #ff0055, 0 8px 25px rgba(0,0,0,0.85);
      background: rgba(10, 12, 22, 0.82);
      border: 3px solid #ffea00;
      border-radius: 16px;
      padding: 14px 32px;
      transition: transform 0.22s cubic-bezier(0.18, 0.89, 0.32, 1.28), opacity 0.2s ease;
    `;
    document.body.appendChild(this.hudEl);
    document.body.appendChild(this.announceEl);
    this.snapshot.registerCreatedNode(this.hudEl);
    this.snapshot.registerCreatedNode(this.announceEl);

    this.fxEngine = new FXEngine(this.stageEl);
    this.inputEngine = new InputEngine();
    this.soundEngine = new SoundEngine();
  }

  public showGameIntro(meta: { title: string; instruction: string; description: string; controls?: string[] }): void {
    if (this.introCardEl) {
      this.introCardEl.remove();
    }

    const card = document.createElement('div');
    card.id = 'webarcade-intro-banner';
    card.setAttribute('data-webarcade-ui', 'true');
    card.style.cssText = `
      position: fixed;
      top: 24px;
      left: 50%;
      transform: translateX(-50%);
      width: min(580px, 92vw);
      background: rgba(11, 15, 26, 0.94);
      border: 3px solid #ffea00;
      border-radius: 18px;
      padding: 16px 22px;
      box-shadow: 0 12px 35px rgba(0, 0, 0, 0.8), 0 0 20px rgba(255, 234, 0, 0.25);
      z-index: 2147483646;
      color: #f8fafc;
      font-family: 'Inter', system-ui, sans-serif;
      pointer-events: auto;
      text-align: center;
      animation: waSlideDown 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    `;

    const controlsBadges = (meta.controls || ['mouse'])
      .map(
        (c) =>
          `<span style="background:#1e293b;border:1px solid #475569;border-radius:6px;padding:3px 8px;font-size:11px;font-weight:700;color:#38bdf8;">🎮 ${this.escapeHtml(
            c
          )}</span>`
      )
      .join(' ');

    card.innerHTML = `
      <style>
        @keyframes waSlideDown {
          from { transform: translate(-50%, -30px); opacity: 0; }
          to { transform: translate(-50%, 0); opacity: 1; }
        }
      </style>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-size:11px;font-weight:800;letter-spacing:1px;color:#38bdf8;text-transform:uppercase;">🕹️ MISSION WEBARCADE</span>
        <div style="display:flex;gap:6px;align-items:center;">
          ${controlsBadges}
          <button id="wa-btn-dismiss-intro" style="background:none;border:none;color:#94a3b8;font-size:16px;cursor:pointer;padding:0 4px;">✕</button>
        </div>
      </div>
      <div style="font-family:'Impact','Arial Black',system-ui;font-size:clamp(20px, 3.2vw, 28px);font-weight:900;color:#ffea00;letter-spacing:1px;text-transform:uppercase;margin-bottom:6px;text-shadow:0 2px 0 #ff0055;">
        ${this.escapeHtml(meta.instruction || meta.title)}
      </div>
      <p style="font-size:13px;line-height:1.45;color:#e2e8f0;margin:0 0 10px 0;">
        ${this.escapeHtml(meta.description || 'Interagis avec les éléments de la page pour marquer des points !')}
      </p>
      <div style="display:flex;justify-content:center;gap:12px;">
        <button id="wa-btn-got-it" style="
          background:#ffea00;color:#0a0c16;border:none;border-radius:999px;
          padding:6px 18px;font-size:12px;font-weight:900;cursor:pointer;
          box-shadow:0 4px 14px rgba(255,234,0,0.4);
        ">C'est parti ! (OK)</button>
      </div>
    `;

    document.body.appendChild(card);
    this.snapshot.registerCreatedNode(card);
    this.introCardEl = card;

    const closeIntro = () => {
      if (this.introCardEl) {
        this.introCardEl.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
        this.introCardEl.style.opacity = '0';
        this.introCardEl.style.transform = 'translate(-50%, -20px)';
        setTimeout(() => {
          this.introCardEl?.remove();
          this.introCardEl = null;
        }, 220);
      }
    };

    card.querySelector('#wa-btn-dismiss-intro')?.addEventListener('click', closeIntro);
    card.querySelector('#wa-btn-got-it')?.addEventListener('click', closeIntro);

    // Auto-fermeture après 6.5 secondes si l'utilisateur ne clique pas
    window.setTimeout(() => {
      closeIntro();
    }, 6500);
  }

  public getSDK(): WebArcadeSDK {
    const self = this;

    return {
      dom: {
        fromSelector(selector: string, options?: EntityOptions): GameEntity | null {
          const el = self.safeQuerySelector(selector);
          if (!el) {
            debugLogger.warn(`wa.dom.fromSelector("${selector}") -> Aucun élément visible trouvé (fallback sprite recommandé)`);
            return null;
          }
          const ent = self.promoteDomElement(el, options);
          debugLogger.info(`wa.dom.fromSelector("${selector}") -> Entité créée (${el.tagName.toLowerCase()} à x=${Math.round(ent?.x || 0)}, y=${Math.round(ent?.y || 0)})`);
          return ent;
        },

        fromSelectorAll(
          selector: string,
          options?: EntityOptions & { limit?: number }
        ): GameEntity[] {
          const all = self.safeQuerySelectorAll(selector);
          const limit = options?.limit ?? 30;
          const results: GameEntity[] = [];
          for (const el of all) {
            if (results.length >= limit) break;
            const ent = self.promoteDomElement(el, options);
            if (ent) results.push(ent);
          }
          debugLogger.info(`wa.dom.fromSelectorAll("${selector}") -> ${results.length} entité(s) promue(s)`);
          return results;
        },

        cloneElement(source: GameEntity | string, x?: number, y?: number): GameEntity | null {
          let baseEl: HTMLElement | null = null;
          let fallbackX = window.innerWidth / 2;
          let fallbackY = window.innerHeight / 2;

          if (typeof source === 'string') {
            baseEl = self.safeQuerySelector(source);
            if (baseEl) {
              const r = baseEl.getBoundingClientRect();
              fallbackX = r.left + r.width / 2;
              fallbackY = r.top + r.height / 2;
            }
          } else if (source && (source as GameEntityImpl).el) {
            const impl = source as GameEntityImpl;
            baseEl = impl.sourceDomElement || impl.el;
            fallbackX = impl.x;
            fallbackY = impl.y;
          }

          if (!baseEl) return null;
          return self.promoteDomElement(
            baseEl,
            { clone: true },
            x ?? fallbackX,
            y ?? fallbackY
          );
        },

        splitWords(selector: string): GameEntity[] {
          const container = self.safeQuerySelector(selector);
          if (!container) return [];
          self.snapshot.trackElement(container, true);

          const rawText = (container.textContent || '').trim();
          if (!rawText) return [];
          const words = rawText.split(/\s+/).slice(0, 45);
          container.innerHTML = '';

          const spans: HTMLElement[] = [];
          words.forEach((word, index) => {
            const span = document.createElement('span');
            span.textContent = word;
            span.style.display = 'inline-block';
            span.style.marginRight = '0.32em';
            container.appendChild(span);
            if (index < words.length - 1) {
              container.appendChild(document.createTextNode(' '));
            }
            spans.push(span);
          });

          const entities: GameEntity[] = [];
          for (const sp of spans) {
            const ent = self.promoteDomElement(sp);
            if (ent) entities.push(ent);
          }
          return entities;
        },

        splitLetters(selector: string): GameEntity[] {
          const container = self.safeQuerySelector(selector);
          if (!container) return [];
          self.snapshot.trackElement(container, true);

          const rawText = (container.textContent || '').trim();
          if (!rawText) return [];
          const chars = rawText.slice(0, 30).split('');
          container.innerHTML = '';

          const spans: HTMLElement[] = [];
          chars.forEach((ch) => {
            const span = document.createElement('span');
            span.textContent = ch === ' ' ? '\u00A0' : ch;
            span.style.display = 'inline-block';
            container.appendChild(span);
            spans.push(span);
          });

          const entities: GameEntity[] = [];
          for (const sp of spans) {
            const ent = self.promoteDomElement(sp);
            if (ent) entities.push(ent);
          }
          return entities;
        },

        wobble(entity: GameEntity | string, durationMs = 600): void {
          let el: HTMLElement | null = null;
          if (typeof entity === 'string') {
            el = self.safeQuerySelector(entity);
          } else if (entity && (entity as any).el) {
            el = (entity as any).el;
          }
          if (!el) return;
          const origTransform = el.style.transform;
          let start = performance.now();
          const step = (now: number) => {
            const elapsed = now - start;
            if (elapsed >= durationMs) {
              el!.style.transform = origTransform;
              return;
            }
            const angle = Math.sin(elapsed / 40) * 8 * (1 - elapsed / durationMs);
            el!.style.transform = `${origTransform} rotate(${angle}deg)`;
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        },
      },

      spawn: {
        sprite(config): GameEntity {
          const el = document.createElement('div');
          const content = config.emoji || config.text || '👾';
          const width = config.width ?? (config.emoji && !config.text ? 44 : Math.max(44, content.length * 11 + 24));
          const height = config.height ?? 44;

          el.style.cssText = `
            position: fixed;
            left: 0;
            top: 0;
            width: ${width}px;
            height: ${height}px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-family: 'Inter', system-ui, sans-serif;
            font-weight: 800;
            font-size: ${config.emoji && !config.text ? Math.round(height * 0.72) : 14}px;
            color: ${config.color ?? '#ffffff'};
            background: ${config.bg ?? (config.emoji && !config.text ? 'transparent' : '#1e293b')};
            border-radius: ${config.borderRadius ?? 10}px;
            user-select: none;
            pointer-events: none;
            box-sizing: border-box;
            padding: 4px 8px;
            text-align: center;
            will-change: transform;
          `;
          el.textContent = content;
          self.stageEl.appendChild(el);

          const entity = new GameEntityImpl({
            el,
            x: config.x,
            y: config.y,
            width,
            height,
            text: content,
            tag: 'sprite',
            physics: config.physics ?? false,
            vx: config.vx ?? 0,
            vy: config.vy ?? 0,
            bounce: config.bounce ?? 0.6,
            keepInBounds: config.keepInBounds ?? false,
            fx: self.fxEngine,
            input: self.inputEngine,
          });
          self.entities.push(entity);
          return entity;
        },

        projectile(config): GameEntity {
          const startX = config.from.x;
          const startY = config.from.y;
          let angle = config.angle ?? -Math.PI / 2;

          if (config.to) {
            angle = Math.atan2(config.to.y - startY, config.to.x - startX);
          }

          const size = config.size ?? 24;
          const vx = Math.cos(angle) * config.speed;
          const vy = Math.sin(angle) * config.speed;
          const el = document.createElement('div');
          const content = config.emoji || config.text || '⚡';

          el.style.cssText = `
            position: fixed;
            left: 0;
            top: 0;
            width: ${size}px;
            height: ${size}px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: ${Math.round(size * 0.8)}px;
            font-weight: 800;
            color: ${config.color ?? '#ffea00'};
            background: ${config.emoji || config.text ? 'transparent' : (config.color ?? '#ffea00')};
            border-radius: 50%;
            pointer-events: none;
            user-select: none;
            will-change: transform;
          `;
          if (config.emoji || config.text) {
            el.textContent = content;
          }
          self.stageEl.appendChild(el);

          const proj = new GameEntityImpl({
            el,
            x: startX,
            y: startY,
            width: size,
            height: size,
            text: content,
            tag: 'projectile',
            physics: false,
            vx,
            vy,
            ttl: config.ttl ?? 3.5,
            fx: self.fxEngine,
            input: self.inputEngine,
          });
          self.entities.push(proj);
          return proj;
        },
      },

      physics: {
        setGravity(x: number, y: number): void {
          self.gravity.x = Number(x) || 0;
          self.gravity.y = Number(y) || 0;
        },

        overlaps(a: GameEntity | null | undefined, b: GameEntity | null | undefined): boolean {
          if (!a || !b || a.destroyed || b.destroyed || a === b) return false;
          const ax1 = a.x - a.width / 2;
          const ax2 = a.x + a.width / 2;
          const ay1 = a.y - a.height / 2;
          const ay2 = a.y + a.height / 2;

          const bx1 = b.x - b.width / 2;
          const bx2 = b.x + b.width / 2;
          const by1 = b.y - b.height / 2;
          const by2 = b.y + b.height / 2;

          return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
        },

        onCollide(groupA, groupB, callback): void {
          const toList = (g: GameEntity | GameEntity[]): GameEntity[] =>
            Array.isArray(g) ? g : g ? [g] : [];
          self.collisionSubscriptions.push({
            getGroupA: () => toList(groupA),
            getGroupB: () => toList(groupB),
            callback,
          });
        },

        distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
          if (!a || !b) return Infinity;
          return Math.hypot(a.x - b.x, a.y - b.y);
        },

        moveTowards(entity: GameEntity, target: { x: number; y: number }, speed: number): void {
          if (!entity || !target || entity.destroyed) return;
          const dx = target.x - entity.x;
          const dy = target.y - entity.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 1) return;
          const step = speed * (1 / 60);
          entity.x += (dx / dist) * Math.min(dist, step);
          entity.y += (dy / dist) * Math.min(dist, step);
          if (entity instanceof GameEntityImpl) {
            entity.syncDOM();
          }
        },
      },

      input: {
        mouse: self.inputEngine.mouse,
        isKeyDown: (key: string) => self.inputEngine.isKeyDown(key),
        wasKeyJustPressed: (key: string) => self.inputEngine.wasKeyJustPressed(key),
        onKeyPress: (cb: (key: string) => void) => self.inputEngine.onKeyPress(cb),
      },

      fx: {
        shake: (intensity?: number, durationMs?: number) =>
          self.fxEngine.shake(intensity, durationMs),
        particles: (x: number, y: number, opts?) => self.fxEngine.particles(x, y, opts),
        floatingText: (x: number, y: number, text: string, color?: string) =>
          self.fxEngine.floatingText(x, y, text, color),
        flash: (color?: string, durationMs?: number) => self.fxEngine.flash(color, durationMs),
      },

      sound: {
        play: (preset) => self.soundEngine.play(preset),
        tone: (freq, durationMs, type) => self.soundEngine.tone(freq, durationMs, type),
      },

      ui: {
        announce(text: string, durationMs = 1800): void {
          self.showAnnouncement(text, durationMs);
        },
        setStat(label: string, value: string | number): void {
          self.updateHudStat(label, value);
        },
        setProgressBar(label: string, current: number, max: number, color = '#00f0ff'): void {
          self.updateProgressBar(label, current, max, color);
        },
        victory(message = 'VICTOIRE !'): void {
          self.showEndScreen('victory', message);
        },
        gameOver(message = 'GAME OVER'): void {
          self.showEndScreen('gameover', message);
        },
      },

      onUpdate(callback: (dt: number, elapsed: number) => void): void {
        if (typeof callback === 'function') {
          self.updateCallbacks.push(callback);
        }
      },

      every(seconds: number, callback: () => void): { cancel: () => void } {
        const interval = Math.max(0.05, Number(seconds) || 1);
        const timer: ScheduledTimer = {
          id: ++self.timerIdCounter,
          intervalSec: interval,
          remainingSec: interval,
          repeating: true,
          cancelled: false,
          callback,
        };
        self.timers.push(timer);
        return {
          cancel: () => {
            timer.cancelled = true;
          },
        };
      },

      after(seconds: number, callback: () => void): { cancel: () => void } {
        const delay = Math.max(0.01, Number(seconds) || 0.5);
        const timer: ScheduledTimer = {
          id: ++self.timerIdCounter,
          intervalSec: delay,
          remainingSec: delay,
          repeating: false,
          cancelled: false,
          callback,
        };
        self.timers.push(timer);
        return {
          cancel: () => {
            timer.cancelled = true;
          },
        };
      },

      random: {
        int(min: number, max: number): number {
          const lo = Math.ceil(Math.min(min, max));
          const hi = Math.floor(Math.max(min, max));
          return Math.floor(Math.random() * (hi - lo + 1)) + lo;
        },
        float(min: number, max: number): number {
          const lo = Math.min(min, max);
          const hi = Math.max(min, max);
          return Math.random() * (hi - lo) + lo;
        },
        pick<T>(array: T[]): T {
          if (!Array.isArray(array) || array.length === 0) return undefined as unknown as T;
          return array[Math.floor(Math.random() * array.length)];
        },
      },

      get viewport() {
        return {
          width: window.innerWidth,
          height: window.innerHeight,
        };
      },
    };
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.ended = false;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop.bind(this));
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.announceTimeoutId !== null) {
      clearTimeout(this.announceTimeoutId);
      this.announceTimeoutId = null;
    }
    this.fxEngine.dispose();
    this.inputEngine.dispose();
    this.soundEngine.dispose();
  }

  private loop(now: number): void {
    if (!this.running) return;

    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (!this.ended) {
      this.elapsedSec += dt;
      this.tickFrame(dt);
    } else {
      this.fxEngine.update(dt);
    }

    this.inputEngine.endFrame();
    if (this.running) {
      this.rafId = requestAnimationFrame(this.loop.bind(this));
    }
  }

  /**
   * Exécute un pas de simulation (utile aussi pour les tests unitaires synchrones).
   */
  public tickFrame(dt: number): void {
    const viewport = { width: window.innerWidth, height: window.innerHeight };

    // 1. Timers (every / after)
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      if (t.cancelled) {
        this.timers.splice(i, 1);
        continue;
      }
      t.remainingSec -= dt;
      if (t.remainingSec <= 0) {
        try {
          t.callback();
        } catch (err) {
          console.warn('[WebArcade] Erreur dans un timer:', err);
        }
        if (t.repeating && !t.cancelled) {
          t.remainingSec = t.intervalSec;
        } else {
          this.timers.splice(i, 1);
        }
      }
    }

    // 2. Callbacks onUpdate
    for (const cb of this.updateCallbacks) {
      if (this.ended) break;
      try {
        cb(dt, this.elapsedSec);
      } catch (err: any) {
        debugLogger.error(`Erreur runtime dans wa.onUpdate : ${err?.message || String(err)}`);
      }
    }

    // 3. Mise à jour physique des entités
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const ent = this.entities[i];
      if (ent.destroyed) {
        this.entities.splice(i, 1);
        continue;
      }
      ent.step(dt, this.gravity, viewport);
    }

    // 4. Vérification des collisions enregistrées via onCollide
    const sdk = this.getSDK();
    for (const sub of this.collisionSubscriptions) {
      if (this.ended) break;
      const listA = sub.getGroupA().slice();
      const listB = sub.getGroupB().slice();
      for (const a of listA) {
        if (!a || a.destroyed) continue;
        for (const b of listB) {
          if (!b || b.destroyed || a === b) continue;
          if (sdk.physics.overlaps(a, b)) {
            try {
              sub.callback(a, b);
            } catch (err) {
              console.warn('[WebArcade] Erreur dans onCollide:', err);
            }
            if (a.destroyed) break;
          }
        }
      }
    }

    // 5. Effets visuels
    this.fxEngine.update(dt);
  }

  public getDiagnostics() {
    return {
      entityCount: this.entities.length,
      timerCount: this.timers.length,
      updateCallbackCount: this.updateCallbacks.length,
      collisionCount: this.collisionSubscriptions.length,
      elapsedSec: Number(this.elapsedSec.toFixed(1)),
      running: this.running,
      ended: this.ended,
    };
  }

  private safeQuerySelector(selector: string): HTMLElement | null {
    try {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(selector));
      // 1. Privilégie un élément visible directement dans le viewport actuel
      for (const el of candidates) {
        if (this.isValidGameActorCandidate(el, true)) {
          return el;
        }
      }
      // 2. Sinon accepte un élément valide hors-viewport (qui sera repositionné dans l'écran)
      for (const el of candidates) {
        if (this.isValidGameActorCandidate(el, false)) {
          return el;
        }
      }
    } catch (err: any) {
      debugLogger.warn(`Sélecteur CSS invalide dans safeQuerySelector("${selector}"): ${err?.message || err}`);
    }
    return null;
  }

  private safeQuerySelectorAll(selector: string): HTMLElement[] {
    try {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(selector));
      const inViewport = candidates.filter((el) => this.isValidGameActorCandidate(el, true));
      if (inViewport.length > 0) {
        return inViewport;
      }
      return candidates.filter((el) => this.isValidGameActorCandidate(el, false));
    } catch {
      return [];
    }
  }

  private isValidGameActorCandidate(el: HTMLElement, requireInViewport = false): boolean {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.closest('[data-webarcade-ui="true"]') || el.closest('#webarcade-stage')) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 12) return false;

    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') < 0.1) {
      return false;
    }

    if (requireInViewport) {
      if (
        rect.bottom < 10 ||
        rect.top > window.innerHeight - 10 ||
        rect.right < 10 ||
        rect.left > window.innerWidth - 10
      ) {
        return false;
      }
    }
    return true;
  }

  private promoteDomElement(
    sourceEl: HTMLElement,
    options?: EntityOptions,
    overrideX?: number,
    overrideY?: number
  ): GameEntityImpl | null {
    const isClone = options?.clone === true;
    if (!isClone && this.domElementToEntity.has(sourceEl)) {
      return this.domElementToEntity.get(sourceEl)!;
    }

    const rect = sourceEl.getBoundingClientRect();
    const width = Math.min(Math.max(28, rect.width || 90), window.innerWidth * 0.7);
    const height = Math.min(Math.max(24, rect.height || 36), window.innerHeight * 0.45);

    const rawX = overrideX ?? rect.left + rect.width / 2;
    const rawY = overrideY ?? rect.top + rect.height / 2;
    // Garantit que l'acteur apparaît toujours dans la zone visible de l'écran !
    const centerX = Math.max(width / 2 + 12, Math.min(window.innerWidth - width / 2 - 12, rawX));
    const centerY = Math.max(height / 2 + 40, Math.min(window.innerHeight - height / 2 - 40, rawY));

    const computed = window.getComputedStyle(sourceEl);
    const actorEl = sourceEl.cloneNode(true) as HTMLElement;

    if (sourceEl.tagName.toLowerCase() === 'img') {
      const srcImg = sourceEl as HTMLImageElement;
      const dstImg = actorEl as HTMLImageElement;
      if (srcImg.currentSrc || srcImg.src) {
        dstImg.src = srcImg.currentSrc || srcImg.src;
      }
    }

    // Copie les styles essentiels pour préserver l'illusion visuelle parfaite
    actorEl.removeAttribute('id');
    actorEl.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      margin: 0 !important;
      width: ${width}px;
      height: ${height}px;
      font-family: ${computed.fontFamily};
      font-size: ${computed.fontSize};
      font-weight: ${computed.fontWeight};
      line-height: ${computed.lineHeight};
      color: ${computed.color};
      background-color: ${
        computed.backgroundColor !== 'rgba(0, 0, 0, 0)' && computed.backgroundColor !== 'transparent'
          ? computed.backgroundColor
          : 'rgba(15, 23, 42, 0.78)'
      };
      border: ${computed.borderWidth !== '0px' ? computed.border : '1px solid rgba(255,255,255,0.22)'};
      border-radius: ${computed.borderRadius !== '0px' ? computed.borderRadius : '8px'};
      padding: ${computed.padding !== '0px' ? computed.padding : '4px 8px'};
      box-sizing: border-box;
      overflow: hidden;
      pointer-events: none;
      user-select: none;
      z-index: 2147483641;
      will-change: transform;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
    `;

    this.stageEl.appendChild(actorEl);

    if (!isClone) {
      this.snapshot.trackElement(sourceEl);
      sourceEl.style.visibility = 'hidden';
      sourceEl.setAttribute('data-wa-actor', 'true');
    }

    const entity = new GameEntityImpl({
      el: actorEl,
      sourceDomElement: sourceEl,
      x: centerX,
      y: centerY,
      width,
      height,
      text: (sourceEl.textContent || '').trim(),
      tag: options?.tag ?? sourceEl.tagName.toLowerCase(),
      physics: options?.physics ?? false,
      bounce: options?.bounce ?? 0.6,
      keepInBounds: options?.keepInBounds ?? false,
      fx: this.fxEngine,
      input: this.inputEngine,
    });

    if (!isClone) {
      this.domElementToEntity.set(sourceEl, entity);
    }
    this.entities.push(entity);
    return entity;
  }

  private showAnnouncement(text: string, durationMs: number): void {
    this.announceEl.textContent = text;
    this.announceEl.style.opacity = '1';
    this.announceEl.style.transform = 'translate(-50%, -50%) scale(1)';

    if (this.announceTimeoutId !== null) {
      clearTimeout(this.announceTimeoutId);
    }
    this.announceTimeoutId = window.setTimeout(() => {
      this.announceEl.style.opacity = '0';
      this.announceEl.style.transform = 'translate(-50%, -50%) scale(0.8)';
    }, Math.max(400, durationMs));
  }

  private updateHudStat(label: string, value: string | number): void {
    let badge = this.statsMap.get(label);
    if (!badge) {
      badge = document.createElement('div');
      badge.style.cssText = `
        background: rgba(12, 16, 28, 0.9);
        border: 2px solid #00f0ff;
        border-radius: 10px;
        padding: 6px 12px;
        color: #f8fafc;
        font-size: 14px;
        font-weight: 800;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
        display: flex;
        align-items: center;
        gap: 6px;
      `;
      this.statsContainerEl.appendChild(badge);
      this.statsMap.set(label, badge);
    }
    badge.innerHTML = `<span style="color:#94a3b8;font-size:12px;text-transform:uppercase;">${this.escapeHtml(
      label
    )}</span> <span style="color:#ffea00;font-size:15px;">${this.escapeHtml(String(value))}</span>`;
  }

  private updateProgressBar(label: string, current: number, max: number, color: string): void {
    const safeMax = Math.max(1, max);
    const pct = Math.max(0, Math.min(100, (current / safeMax) * 100));
    this.progressBarContainerEl.style.display = 'block';
    this.progressBarContainerEl.style.borderColor = color;
    this.progressBarContainerEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;margin-bottom:3px;">
        <span>${this.escapeHtml(label)}</span>
        <span>${Math.round(current)} / ${Math.round(safeMax)}</span>
      </div>
      <div style="height:8px;background:rgba(255,255,255,0.12);border-radius:999px;overflow:hidden;">
        <div style="height:100%;width:${pct.toFixed(1)}%;background:${color};transition:width 0.12s ease;"></div>
      </div>
    `;
  }

  private showEndScreen(type: 'victory' | 'gameover', message: string): void {
    if (this.ended) return;
    this.ended = true;

    const isVictory = type === 'victory';
    this.soundEngine.play(isVictory ? 'win' : 'lose');
    if (isVictory) {
      this.fxEngine.particles(window.innerWidth / 2, window.innerHeight / 2, {
        count: 35,
        color: '#00ff88',
      });
    } else {
      this.fxEngine.shake(14, 400);
    }

    const overlay = document.createElement('div');
    overlay.setAttribute('data-webarcade-ui', 'true');
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(8, 10, 20, 0.78);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2147483646;
      font-family: 'Inter', system-ui, sans-serif;
    `;

    const accent = isVictory ? '#00ff88' : '#ff3366';
    const title = isVictory ? '🏆 VICTOIRE !' : '💥 GAME OVER';

    const card = document.createElement('div');
    card.style.cssText = `
      background: #0f172a;
      border: 3px solid ${accent};
      border-radius: 20px;
      padding: 28px 36px;
      max-width: 460px;
      text-align: center;
      color: #f8fafc;
      box-shadow: 0 20px 50px rgba(0,0,0,0.7), 0 0 30px ${accent}44;
    `;
    card.innerHTML = `
      <div style="font-size:36px;font-weight:900;color:${accent};letter-spacing:1px;margin-bottom:10px;">
        ${title}
      </div>
      <p style="font-size:16px;line-height:1.5;color:#cbd5e1;margin:0 0 24px 0;">
        ${this.escapeHtml(message)}
      </p>
      <div style="display:flex;gap:12px;justify-content:center;">
        <button id="wa-btn-replay" style="
          background:${accent};
          color:#090d16;
          border:none;
          border-radius:10px;
          padding:10px 20px;
          font-size:14px;
          font-weight:800;
          cursor:pointer;
        ">🔄 Rejouer</button>
        <button id="wa-btn-exit" style="
          background:#1e293b;
          color:#e2e8f0;
          border:1px solid #475569;
          border-radius:10px;
          padding:10px 20px;
          font-size:14px;
          font-weight:700;
          cursor:pointer;
        ">✕ Quitter (ESC)</button>
      </div>
    `;

    overlay.appendChild(card);
    document.body.appendChild(overlay);
    this.snapshot.registerCreatedNode(overlay);
    this.endScreenEl = overlay;

    card.querySelector('#wa-btn-replay')?.addEventListener('click', () => {
      this.callbacks.onRestartRequested?.();
    });
    card.querySelector('#wa-btn-exit')?.addEventListener('click', () => {
      this.callbacks.onExitRequested?.();
    });
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
