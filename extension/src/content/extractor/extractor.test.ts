// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { extractPageContext, verifyCartridgeRequirements } from './dom-cartographer.js';
import { DEMO_CARTRIDGES } from '../sandbox/demo-cartridges.js';

describe('Jalon 2 — DOM Cartographer & Cartridge Selector Verification', () => {
  beforeEach(() => {
    // Polyfill CSS.escape pour JSDOM si absent
    if (typeof globalThis.CSS === 'undefined') {
      (globalThis as any).CSS = {};
    }
    if (typeof globalThis.CSS.escape !== 'function') {
      globalThis.CSS.escape = (s: string) => s.replace(/([^a-zA-Z0-9_-])/g, '\\$1');
    }

    document.title = 'Ornithorynque — Wikipédia';
    document.body.innerHTML = `
      <header>
        <h1 id="firstHeading">Ornithorynque</h1>
      </header>
      <main id="mw-content-text">
        <p class="lead">L'ornithorynque (Ornithorhynchus anatinus) est un mammifère semi-aquatique.</p>
        <p class="article-body">Il possède un bec de canard, une queue de castor et pond des œufs.</p>
        <p class="article-body">Les scientifiques britanniques ont longtemps cru à une supercherie.</p>
        <div class="product-card">Carte 1 — Échidné</div>
        <div class="product-card">Carte 2 — Koala</div>
        <div class="product-card">Carte 3 — Wombat</div>
        <button id="donate-btn">Faire un don à Wikimedia</button>
      </main>
    `;

    HTMLElement.prototype.getBoundingClientRect = function () {
      return {
        x: 40,
        y: 80,
        left: 40,
        top: 80,
        right: 340,
        bottom: 130,
        width: 300,
        height: 50,
        toJSON: () => {},
      } as DOMRect;
    };
  });

  it('extracts structured PageContext with selectors, roles, groups, and snippets', () => {
    const ctx = extractPageContext();
    expect(ctx.title).toContain('Ornithorynque');
    expect(ctx.elements.length).toBeGreaterThanOrEqual(4);

    const h1 = ctx.elements.find((e) => e.tag === 'h1');
    expect(h1).toBeDefined();
    expect(h1?.selector).toBe('#firstHeading');
    expect(h1?.role).toBe('heading');

    const pGroup = ctx.elements.find((e) => e.tag === 'p');
    expect(pGroup?.countSimilar).toBe(3);
    expect(pGroup?.groupSelector).toBeDefined();
    expect(ctx.textSnippets.length).toBeGreaterThanOrEqual(2);
  });

  it('verifies requiredSelectors against current page DOM', () => {
    const check = verifyCartridgeRequirements(DEMO_CARTRIDGES[0]);
    expect(check.valid).toBe(true);
    expect(check.matchRatio).toBe(1);
  });
});
