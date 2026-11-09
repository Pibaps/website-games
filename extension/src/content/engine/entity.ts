import type { DestroyOptions, GameEntity } from '@webarcade/shared';
import type { FXEngine } from './fx.js';
import type { InputEngine } from './input.js';

let entityCounter = 0;

export interface EntityInitConfig {
  el: HTMLElement;
  sourceDomElement?: HTMLElement;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  tag?: string;
  physics?: boolean;
  vx?: number;
  vy?: number;
  bounce?: number;
  keepInBounds?: boolean;
  ttl?: number;
  fx: FXEngine;
  input: InputEngine;
}

export class GameEntityImpl implements GameEntity {
  public readonly id: string;
  public x: number;
  public y: number;
  public width: number;
  public height: number;
  public vx: number;
  public vy: number;
  public rotation = 0;
  public scale = 1;
  public opacity = 1;
  public text: string;
  public tag: string;
  public physics: boolean;
  public bounce: number;
  public keepInBounds: boolean;
  public destroyed = false;
  public data: Record<string, any> = {};

  public readonly el: HTMLElement;
  public readonly sourceDomElement?: HTMLElement;
  public ttl?: number;

  private fx: FXEngine;
  private input: InputEngine;
  private mouseFollow: { active: boolean; smoothing: number; lockAxis?: 'x' | 'y' } = {
    active: false,
    smoothing: 0.25,
  };
  private keyboardControl: {
    active: boolean;
    speed: number;
    mode: 'all' | 'horizontal' | 'vertical' | 'platformer';
  } = {
    active: false,
    speed: 320,
    mode: 'all',
  };
  private clickCallbacks: Array<(entity: GameEntity) => void> = [];
  private hoverCallbacks: Array<{ enter: (ent: GameEntity) => void; leave?: (ent: GameEntity) => void }> = [];
  private isDragging = false;
  private dragOffset = { x: 0, y: 0 };
  private onDropCallback?: (entity: GameEntity, dropX: number, dropY: number) => void;

  constructor(config: EntityInitConfig) {
    entityCounter += 1;
    this.id = `wa_ent_${entityCounter}`;
    this.el = config.el;
    this.sourceDomElement = config.sourceDomElement;
    this.x = config.x;
    this.y = config.y;
    this.width = Math.max(12, config.width);
    this.height = Math.max(12, config.height);
    this.text = config.text ?? (config.el.textContent || '').trim();
    this.tag = config.tag ?? 'entity';
    this.physics = config.physics ?? false;
    this.vx = config.vx ?? 0;
    this.vy = config.vy ?? 0;
    this.bounce = config.bounce ?? 0.6;
    this.keepInBounds = config.keepInBounds ?? false;
    this.ttl = config.ttl;
    this.fx = config.fx;
    this.input = config.input;

    this.el.setAttribute('data-wa-entity-id', this.id);
    this.syncDOM();
  }

  public followMouse(smoothing = 0.25, lockAxis?: 'x' | 'y'): GameEntity {
    this.mouseFollow = {
      active: true,
      smoothing: Math.max(0.02, Math.min(1, smoothing)),
      lockAxis,
    };
    return this;
  }

  public enableKeyboardControl(
    speed = 320,
    mode: 'all' | 'horizontal' | 'vertical' | 'platformer' = 'all'
  ): GameEntity {
    this.keyboardControl = {
      active: true,
      speed,
      mode,
    };
    this.keepInBounds = true;
    return this;
  }

  public tint(color: string | null): GameEntity {
    if (this.destroyed) return this;
    if (!color) {
      this.el.style.outline = '';
      this.el.style.boxShadow = '';
      this.el.style.filter = '';
    } else {
      this.el.style.outline = `2px solid ${color}`;
      this.el.style.boxShadow = `0 0 14px ${color}, inset 0 0 10px ${color}`;
    }
    return this;
  }

  public setText(text: string): GameEntity {
    if (this.destroyed) return this;
    this.text = String(text);
    this.el.textContent = this.text;
    return this;
  }

  public impulse(vx: number, vy: number): GameEntity {
    this.vx += vx;
    this.vy += vy;
    this.physics = true;
    return this;
  }

  public setPosition(x: number, y: number): GameEntity {
    this.x = x;
    this.y = y;
    this.syncDOM();
    return this;
  }

  public makeDraggable(onDrop?: (entity: GameEntity, dropX: number, dropY: number) => void): GameEntity {
    this.el.style.pointerEvents = 'auto';
    this.el.style.cursor = 'grab';
    this.onDropCallback = onDrop;

    this.el.addEventListener('mousedown', (e) => {
      if (this.destroyed) return;
      e.stopPropagation();
      this.isDragging = true;
      this.el.style.cursor = 'grabbing';
      this.dragOffset.x = this.input.mouse.x - this.x;
      this.dragOffset.y = this.input.mouse.y - this.y;
    });

    window.addEventListener('mouseup', () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.el.style.cursor = 'grab';
      if (this.onDropCallback) {
        try {
          this.onDropCallback(this, this.x, this.y);
        } catch {
          // ignore
        }
      }
    });

    return this;
  }

  public onHover(onEnter: (entity: GameEntity) => void, onLeave?: (entity: GameEntity) => void): GameEntity {
    this.el.style.pointerEvents = 'auto';
    this.el.addEventListener('mouseenter', () => {
      if (this.destroyed) return;
      try {
        onEnter(this);
      } catch {
        // ignore
      }
    });
    if (onLeave) {
      this.el.addEventListener('mouseleave', () => {
        if (this.destroyed) return;
        try {
          onLeave(this);
        } catch {
          // ignore
        }
      });
    }
    return this;
  }

  public onClick(callback: (entity: GameEntity) => void): GameEntity {
    if (typeof callback !== 'function') return this;
    if (this.clickCallbacks.length === 0) {
      this.el.style.pointerEvents = 'auto';
      this.el.style.cursor = 'pointer';
      this.el.addEventListener('mousedown', (e) => {
        if (this.destroyed) return;
        e.stopPropagation();
        for (const cb of this.clickCallbacks) {
          try {
            cb(this);
          } catch {
            // ignore error
          }
        }
      });
    }
    this.clickCallbacks.push(callback);
    return this;
  }

  public destroy(options?: DestroyOptions): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (options?.explode) {
      this.fx.particles(this.x, this.y, { count: 14, color: '#ff5533' });
    }
    this.el.remove();
  }

  public step(dt: number, gravity: { x: number; y: number }, viewport: { width: number; height: number }): void {
    if (this.destroyed) return;

    if (this.ttl !== undefined) {
      this.ttl -= dt;
      if (this.ttl <= 0) {
        this.destroy();
        return;
      }
    }

    // Suivi souris
    if (this.isDragging) {
      this.x = this.input.mouse.x - this.dragOffset.x;
      this.y = this.input.mouse.y - this.dragOffset.y;
      this.vx = 0;
      this.vy = 0;
    } else if (this.mouseFollow.active) {
      const factor = 1 - Math.pow(1 - this.mouseFollow.smoothing, dt * 60);
      if (this.mouseFollow.lockAxis !== 'y') {
        this.x += (this.input.mouse.x - this.x) * factor;
      }
      if (this.mouseFollow.lockAxis !== 'x') {
        this.y += (this.input.mouse.y - this.y) * factor;
      }
    }

    // Contrôle clavier
    if (this.keyboardControl.active) {
      const spd = this.keyboardControl.speed;
      const left =
        this.input.isKeyDown('ArrowLeft') ||
        this.input.isKeyDown('KeyA') ||
        this.input.isKeyDown('KeyQ');
      const right =
        this.input.isKeyDown('ArrowRight') ||
        this.input.isKeyDown('KeyD');
      const up =
        this.input.isKeyDown('ArrowUp') ||
        this.input.isKeyDown('KeyW') ||
        this.input.isKeyDown('KeyZ');
      const down =
        this.input.isKeyDown('ArrowDown') ||
        this.input.isKeyDown('KeyS');

      if (this.keyboardControl.mode !== 'vertical') {
        if (left) this.x -= spd * dt;
        if (right) this.x += spd * dt;
      }
      if (this.keyboardControl.mode === 'all' || this.keyboardControl.mode === 'vertical') {
        if (up) this.y -= spd * dt;
        if (down) this.y += spd * dt;
      } else if (this.keyboardControl.mode === 'platformer') {
        if ((up || this.input.wasKeyJustPressed('Space')) && Math.abs(this.vy) < 5) {
          this.vy = -480;
          this.physics = true;
        }
      }
    }

    // Physique & Vitesse
    if (this.physics) {
      this.vx += gravity.x * dt;
      this.vy += gravity.y * dt;
    }

    if (this.vx !== 0 || this.vy !== 0) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
    }

    // Maintien dans les bords de l'écran
    if (this.keepInBounds) {
      const halfW = this.width / 2;
      const halfH = this.height / 2;
      if (this.x - halfW < 0) {
        this.x = halfW;
        this.vx = Math.abs(this.vx) * this.bounce;
      } else if (this.x + halfW > viewport.width) {
        this.x = viewport.width - halfW;
        this.vx = -Math.abs(this.vx) * this.bounce;
      }
      if (this.y - halfH < 0) {
        this.y = halfH;
        this.vy = Math.abs(this.vy) * this.bounce;
      } else if (this.y + halfH > viewport.height) {
        this.y = viewport.height - halfH;
        this.vy = -Math.abs(this.vy) * this.bounce;
      }
    }

    this.syncDOM();
  }

  public syncDOM(): void {
    if (this.destroyed) return;
    const left = this.x - this.width / 2;
    const top = this.y - this.height / 2;
    this.el.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0) rotate(${this.rotation.toFixed(1)}deg) scale(${this.scale.toFixed(2)})`;
    this.el.style.opacity = String(this.opacity);
  }
}
