interface Particle {
  el: HTMLElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface FloatingLabel {
  el: HTMLElement;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
}

/**
 * Moteur d'effets visuels ("Juice") : Shake, Particules, Floating Text, Flash.
 */
export class FXEngine {
  private stage: HTMLElement;
  private particlesList: Particle[] = [];
  private labelsList: FloatingLabel[] = [];
  private shakeRemainingMs = 0;
  private shakeIntensity = 0;

  constructor(stage: HTMLElement) {
    this.stage = stage;
  }

  public shake(intensity = 8, durationMs = 250): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(40, intensity));
    this.shakeRemainingMs = Math.max(this.shakeRemainingMs, Math.min(2000, durationMs));
  }

  public particles(
    x: number,
    y: number,
    options?: { count?: number; color?: string; emoji?: string }
  ): void {
    const count = Math.min(40, Math.max(1, options?.count ?? 12));
    const color = options?.color ?? '#ffcc00';
    const emoji = options?.emoji;

    for (let i = 0; i < count; i++) {
      const el = document.createElement('div');
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 240;
      const size = emoji ? 18 : 6 + Math.random() * 6;

      el.style.cssText = `
        position: fixed;
        left: 0;
        top: 0;
        pointer-events: none;
        z-index: 2147483642;
        will-change: transform, opacity;
      `;

      if (emoji) {
        el.textContent = emoji;
        el.style.fontSize = `${size}px`;
        el.style.lineHeight = '1';
      } else {
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.borderRadius = '50%';
        el.style.backgroundColor = color;
        el.style.boxShadow = `0 0 8px ${color}`;
      }

      this.stage.appendChild(el);
      this.particlesList.push({
        el,
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.35,
        size,
      });
    }
  }

  public floatingText(x: number, y: number, text: string, color = '#00ff88'): void {
    const el = document.createElement('div');
    el.textContent = String(text);
    el.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      pointer-events: none;
      z-index: 2147483643;
      font-family: 'Impact', 'Arial Black', system-ui, sans-serif;
      font-weight: 900;
      font-size: 20px;
      color: ${color};
      text-shadow: 0 2px 0 #000, 0 0 10px rgba(0,0,0,0.75);
      white-space: nowrap;
      will-change: transform, opacity;
    `;
    this.stage.appendChild(el);
    this.labelsList.push({
      el,
      x,
      y,
      vy: -75,
      life: 0,
      maxLife: 0.85,
    });
  }

  public flash(color = 'rgba(255, 255, 255, 0.45)', durationMs = 150): void {
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      background: ${color};
      pointer-events: none;
      z-index: 2147483644;
      transition: opacity ${Math.max(50, durationMs)}ms ease-out;
      opacity: 1;
    `;
    this.stage.appendChild(overlay);
    requestAnimationFrame(() => {
      overlay.style.opacity = '0';
      setTimeout(() => {
        overlay.remove();
      }, durationMs + 30);
    });
  }

  public update(dt: number): void {
    // 1. Shake de la page / stage
    if (this.shakeRemainingMs > 0) {
      this.shakeRemainingMs -= dt * 1000;
      if (this.shakeRemainingMs <= 0) {
        this.shakeRemainingMs = 0;
        this.shakeIntensity = 0;
        document.body.style.transform = '';
      } else {
        const dx = (Math.random() * 2 - 1) * this.shakeIntensity;
        const dy = (Math.random() * 2 - 1) * this.shakeIntensity;
        document.body.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      }
    }

    // 2. Mise à jour des particules
    for (let i = this.particlesList.length - 1; i >= 0; i--) {
      const p = this.particlesList[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.el.remove();
        this.particlesList.splice(i, 1);
        continue;
      }
      p.vy += 320 * dt; // Gravité légère sur les particules
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const ratio = 1 - p.life / p.maxLife;
      p.el.style.opacity = ratio.toFixed(2);
      p.el.style.transform = `translate3d(${(p.x - p.size / 2).toFixed(1)}px, ${(p.y - p.size / 2).toFixed(1)}px, 0) scale(${ratio.toFixed(2)})`;
    }

    // 3. Mise à jour des textes flottants
    for (let i = this.labelsList.length - 1; i >= 0; i--) {
      const lbl = this.labelsList[i];
      lbl.life += dt;
      if (lbl.life >= lbl.maxLife) {
        lbl.el.remove();
        this.labelsList.splice(i, 1);
        continue;
      }
      lbl.y += lbl.vy * dt;
      const ratio = 1 - lbl.life / lbl.maxLife;
      lbl.el.style.opacity = Math.min(1, ratio * 1.4).toFixed(2);
      lbl.el.style.transform = `translate3d(${lbl.x.toFixed(1)}px, ${lbl.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(1 + (1 - ratio) * 0.25).toFixed(2)})`;
    }
  }

  public dispose(): void {
    document.body.style.transform = '';
    for (const p of this.particlesList) p.el.remove();
    for (const l of this.labelsList) l.el.remove();
    this.particlesList = [];
    this.labelsList = [];
  }
}
