// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { DOMSnapshotManager } from '../snapshot/snapshot-manager.js';
import { WebArcadeEngine } from './webarcade-engine.js';
import { executeCartridgeInSandbox } from '../sandbox/sandbox-runner.js';
import { DEMO_CARTRIDGES } from '../sandbox/demo-cartridges.js';

describe('Jalon 1 — DOMSnapshotManager, WebArcadeEngine & Sval Sandbox', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <header>
        <h1 id="main-title" style="color: rgb(255, 0, 0);">Bienvenue sur Ornithorynque Wiki</h1>
      </header>
      <main>
        <p class="intro">L'ornithorynque est un animal semi-aquatique endémique d'Australie.</p>
        <p class="details">Les premiers naturalistes européens ont cru à un canular taxonomique.</p>
        <button id="cta-btn">Lire l'article</button>
        <a href="https://example.com/link">Lien externe</a>
      </main>
    `;
    window.scrollTo = () => {};
    // Simule des dimensions non nulles dans JSDOM pour getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      return {
        x: 100,
        y: 100,
        left: 100,
        top: 100,
        right: 300,
        bottom: 150,
        width: 200,
        height: 50,
        toJSON: () => {},
      } as DOMRect;
    };
  });

  it('captures and rolls back DOM modifications and splitWords non-destructively', () => {
    const titleEl = document.getElementById('main-title')!;
    const introEl = document.querySelector('.intro') as HTMLElement;
    const originalHTML = document.body.innerHTML;

    const snapshot = new DOMSnapshotManager();
    snapshot.capturePageState();

    const engine = new WebArcadeEngine(snapshot);
    const wa = engine.getSDK();

    const titleEntity = wa.dom.fromSelector('#main-title');
    expect(titleEntity).not.toBeNull();
    expect(titleEl.style.visibility).toBe('hidden');

    const wordEntities = wa.dom.splitWords('.intro');
    expect(wordEntities.length).toBeGreaterThan(3);

    // Exécute quelques frames puis rollback
    engine.tickFrame(0.016);
    engine.stop();
    snapshot.rollback();

    expect(document.getElementById('webarcade-stage')).toBeNull();
    expect(titleEl.style.visibility).toBe('');
    expect(titleEl.style.color).toBe('rgb(255, 0, 0)');
    expect(introEl.textContent).toBe(
      "L'ornithorynque est un animal semi-aquatique endémique d'Australie."
    );
    expect(document.body.innerHTML).toBe(originalHTML);
  });

  it('executes all 3 demo cartridges inside the Sval sandbox without error', () => {
    for (const cartridge of DEMO_CARTRIDGES) {
      const snapshot = new DOMSnapshotManager();
      snapshot.capturePageState();
      const engine = new WebArcadeEngine(snapshot);
      const wa = engine.getSDK();

      const res = executeCartridgeInSandbox(cartridge.script, wa);
      expect(res.errors).toEqual([]);
      expect(res.success).toBe(true);

      // Simule 30 frames (0.5 seconde à 60 FPS)
      for (let f = 0; f < 30; f++) {
        engine.tickFrame(1 / 60);
      }

      engine.stop();
      snapshot.rollback();
    }
  });

  it('detects collisions via wa.physics.onCollide and updates HUD stats', () => {
    const snapshot = new DOMSnapshotManager();
    snapshot.capturePageState();
    const engine = new WebArcadeEngine(snapshot);
    const wa = engine.getSDK();

    let collided = false;
    const a = wa.spawn.sprite({ x: 100, y: 100, width: 40, height: 40, emoji: '🚀' });
    const b = wa.spawn.sprite({ x: 110, y: 100, width: 40, height: 40, emoji: '👾' });

    wa.physics.onCollide(a, b, () => {
      collided = true;
      wa.ui.setStat('Score', 500);
    });

    engine.tickFrame(0.016);
    expect(collided).toBe(true);
    expect(document.getElementById('webarcade-hud')?.textContent).toContain('500');

    engine.stop();
    snapshot.rollback();
  });
});
