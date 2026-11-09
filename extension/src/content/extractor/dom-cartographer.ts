import {
  normalizeUrl,
  type Cartridge,
  type ElementRole,
  type ExtractedElement,
  type PageContext,
} from '@webarcade/shared';

const CANDIDATE_TAGS = [
  'h1',
  'h2',
  'h3',
  'button',
  'a',
  'img',
  'p',
  'input',
  'li',
  'article',
  'section',
  'blockquote',
  'code',
];

/**
 * Génère un sélecteur CSS propre et stable pour un élément du DOM.
 */
export function buildRobustSelector(el: HTMLElement): string {
  if (el.id && /^[a-zA-Z][\w-]*$/.test(el.id)) {
    return `#${CSS.escape(el.id)}`;
  }

  const tag = el.tagName.toLowerCase();
  const validClasses = Array.from(el.classList).filter(
    (c) =>
      c.length >= 2 &&
      c.length <= 36 &&
      /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(c) &&
      !c.startsWith('wa-') &&
      !c.startsWith('js-')
  );

  if (validClasses.length > 0) {
    const classSel = `${tag}.${validClasses.slice(0, 2).map((c) => CSS.escape(c)).join('.')}`;
    try {
      if (document.querySelectorAll(classSel).length === 1) {
        return classSel;
      }
    } catch {
      // ignore
    }
  }

  // Remonte jusqu'à 3 niveaux parents pour construire un chemin concis
  const parts: string[] = [];
  let current: HTMLElement | null = el;
  let depth = 0;

  while (current && current !== document.body && depth < 3) {
    const curTag = current.tagName.toLowerCase();
    if (current.id && /^[a-zA-Z][\w-]*$/.test(current.id)) {
      parts.unshift(`#${CSS.escape(current.id)}`);
      break;
    }

    const curClasses = Array.from(current.classList).filter(
      (c) => c.length >= 2 && c.length <= 30 && /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(c)
    );

    let segment = curTag;
    if (curClasses.length > 0) {
      segment += `.${CSS.escape(curClasses[0])}`;
    } else if (current.parentElement) {
      const sameTagSiblings = Array.from(current.parentElement.children).filter(
        (sib) => sib.tagName === current!.tagName
      );
      if (sameTagSiblings.length > 1) {
        const idx = sameTagSiblings.indexOf(current) + 1;
        segment += `:nth-of-type(${idx})`;
      }
    }

    parts.unshift(segment);
    current = current.parentElement;
    depth += 1;
  }

  return parts.join(' > ') || tag;
}

/**
 * Calcule un sélecteur de groupe si plusieurs éléments similaires existent sur la page.
 */
function detectGroupSelector(el: HTMLElement): { groupSelector?: string; countSimilar?: number } {
  const tag = el.tagName.toLowerCase();
  const validClasses = Array.from(el.classList).filter(
    (c) => c.length >= 2 && c.length <= 32 && /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(c)
  );

  const candidates: string[] = [];
  if (validClasses.length > 0) {
    candidates.push(`${tag}.${CSS.escape(validClasses[0])}`);
  }
  const landmark = el.closest('main, article, nav, header, section, ul, ol');
  if (landmark) {
    const landmarkTag = landmark.tagName.toLowerCase();
    if (landmark.id && /^[a-zA-Z][\w-]*$/.test(landmark.id)) {
      candidates.push(`#${CSS.escape(landmark.id)} ${tag}`);
    } else {
      candidates.push(`${landmarkTag} ${tag}`);
    }
  }
  candidates.push(tag);

  for (const sel of candidates) {
    try {
      const matches = document.querySelectorAll(sel);
      if (matches.length >= 3 && matches.length <= 80) {
        return {
          groupSelector: sel,
          countSimilar: matches.length,
        };
      }
    } catch {
      // ignore
    }
  }
  return {};
}

function classifyElementRole(el: HTMLElement): ElementRole {
  const tag = el.tagName.toLowerCase();
  if (tag === 'h1' || tag === 'h2' || tag === 'h3') return 'heading';
  if (tag === 'button' || el.getAttribute('role') === 'button') return 'button';
  if (tag === 'img' || tag === 'svg') return 'image';
  if (tag === 'a') return 'link';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return 'input';
  if (tag === 'article' || el.classList.contains('card')) return 'card';
  if (tag === 'section' || tag === 'div') return 'container';
  return 'text';
}

function isElementVisible(el: HTMLElement, rect: DOMRect): boolean {
  if (el.closest('[data-webarcade-ui="true"]') || el.closest('#webarcade-stage')) {
    return false;
  }
  // Ignore les éléments trop petits ou sans dimension réelle
  if (rect.width < 18 || rect.height < 14) return false;

  // PRIORITÉ 100% : Les éléments doivent être réellement visibles dans le viewport actuel
  if (window.innerHeight > 0 && window.innerWidth > 0) {
    if (
      rect.bottom < 10 ||
      rect.top > window.innerHeight - 10 ||
      rect.right < 10 ||
      rect.left > window.innerWidth - 10
    ) {
      return false;
    }
  }

  const style = window.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    parseFloat(style.opacity || '1') < 0.1 ||
    style.pointerEvents === 'none'
  ) {
    return false;
  }

  // Élimine les conteneurs cachés dans des menus déroulants ou modales fermées (hauteur ou largeur nulle)
  // Dans un navigateur réel, offsetParent est null si l'élément ou un ancêtre est caché (sauf position: fixed)
  // Dans JSDOM (environnement de test), offsetParent est toujours null car le moteur de layout n'est pas actif.
  const isTestEnv = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
  if (!isTestEnv && el.offsetParent === null && style.position !== 'fixed') {
    return false;
  }

  return true;
}

/**
 * Extrait le contexte sémantique et structurel de la page courante (Mode 1 & Mode 3).
 */
export function extractPageContext(maxElements = 42): PageContext {
  const rawUrl = window.location.href;
  const norm = normalizeUrl(rawUrl);

  const metaDescEl = document.querySelector<HTMLMetaElement>(
    'meta[name="description"], meta[property="og:description"]'
  );
  const metaDescription = metaDescEl?.content?.trim().slice(0, 240) || undefined;

  const bodyStyle = window.getComputedStyle(document.body);
  const h1El = document.querySelector<HTMLElement>('h1, h2, a, button');
  const h1Style = h1El ? window.getComputedStyle(h1El) : bodyStyle;

  const themeColors = {
    background: bodyStyle.backgroundColor || '#ffffff',
    primary: h1Style.color || '#00f0ff',
    text: bodyStyle.color || '#111111',
  };

  const rawCandidates = Array.from(
    document.querySelectorAll<HTMLElement>(CANDIDATE_TAGS.join(','))
  );

  const elements: ExtractedElement[] = [];
  const seenSelectors = new Set<string>();
  const textSnippets: string[] = [];

  for (const el of rawCandidates) {
    if (elements.length >= maxElements) break;

    const rect = el.getBoundingClientRect();
    if (!isElementVisible(el, rect)) continue;

    const tag = el.tagName.toLowerCase();
    const role = classifyElementRole(el);
    const rawText = (
      el.textContent ||
      (el as HTMLInputElement).placeholder ||
      el.getAttribute('aria-label') ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim();

    if (role === 'text' && rawText.length < 10) continue;

    const selector = buildRobustSelector(el);
    if (seenSelectors.has(selector)) continue;
    seenSelectors.add(selector);

    const computed = window.getComputedStyle(el);
    const { groupSelector, countSimilar } = detectGroupSelector(el);

    let imgSrc: string | undefined;
    if (tag === 'img') {
      const img = el as HTMLImageElement;
      imgSrc = (img.alt || img.src || '').slice(0, 120);
    }

    elements.push({
      id: `el_${elements.length + 1}`,
      selector,
      tag,
      role,
      text: rawText ? rawText.slice(0, 120) : undefined,
      imgSrc,
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      styles: {
        backgroundColor: computed.backgroundColor || 'transparent',
        color: computed.color || '#000000',
        fontSize: computed.fontSize || '16px',
      },
      countSimilar,
      groupSelector,
    });

    if (
      rawText.length >= 18 &&
      textSnippets.length < 12 &&
      !textSnippets.includes(rawText.slice(0, 140))
    ) {
      textSnippets.push(rawText.slice(0, 140));
    }
  }

  return {
    url: norm.canonicalUrl,
    canonicalKey: norm.canonicalKey,
    title: (document.title || norm.hostname).slice(0, 140),
    metaDescription,
    language: document.documentElement.lang || navigator.language || 'fr',
    themeColors,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    elements,
    textSnippets,
  };
}

/**
 * Auto-vérification des sélecteurs requis d'une cartouche sur la page actuelle (Section 0.5 & 1).
 */
export function verifyCartridgeRequirements(cartridge: Cartridge): {
  valid: boolean;
  matchRatio: number;
  matched: string[];
  missing: string[];
} {
  const required = cartridge.requirements?.requiredSelectors ?? [];
  const minRatio = cartridge.requirements?.minMatchRatio ?? 0.66;

  if (required.length === 0) {
    return { valid: true, matchRatio: 1, matched: [], missing: [] };
  }

  const matched: string[] = [];
  const missing: string[] = [];

  for (const sel of required) {
    try {
      const found = document.querySelector(sel);
      if (found) {
        matched.push(sel);
      } else {
        missing.push(sel);
      }
    } catch {
      missing.push(sel);
    }
  }

  const matchRatio = matched.length / required.length;
  return {
    valid: matchRatio >= minRatio,
    matchRatio,
    matched,
    missing,
  };
}
