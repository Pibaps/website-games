export interface ElementSnapshot {
  element: HTMLElement;
  originalCssText: string;
  originalHasStyleAttr: boolean;
  originalInnerHTML?: string;
  originalClassName: string;
}

/**
 * Gestionnaire de Snapshot & Rollback non-destructif du DOM.
 * Capture l'état exact de chaque élément du site avant sa transformation en acteur de jeu,
 * bloque les comportements natifs (navigation de liens, soumission de formulaires, scroll clavier)
 * pendant la partie, et restaure intégralement la page sans rechargement.
 */
export class DOMSnapshotManager {
  private touchedElements = new Map<HTMLElement, ElementSnapshot>();
  private createdNodes = new Set<Node>();
  private scrollPos = { x: 0, y: 0 };
  private bodyOriginalStyle = '';
  private bodyHadStyle = false;
  private isLocked = false;

  private boundBlockNavigation: (e: MouseEvent) => void;
  private boundBlockSubmit: (e: SubmitEvent) => void;
  private boundBlockGameKeys: (e: KeyboardEvent) => void;

  constructor() {
    this.boundBlockNavigation = this.handleNavigationIntercept.bind(this);
    this.boundBlockSubmit = this.handleSubmitIntercept.bind(this);
    this.boundBlockGameKeys = this.handleKeyIntercept.bind(this);
  }

  /**
   * Démarre une session de capture DOM et verrouille les actions natives de la page.
   */
  public capturePageState(): void {
    this.scrollPos = { x: window.scrollX, y: window.scrollY };
    if (document.body) {
      this.bodyHadStyle = document.body.hasAttribute('style');
      this.bodyOriginalStyle = document.body.style.cssText;
    }
    this.lockNativeInteractions();
  }

  /**
   * Enregistre l'état original d'un élément du DOM avant modification (position, visibilité, etc.).
   * Si `captureInnerHTML` est vrai (ex: pour `splitWords`), sauvegarde aussi le HTML interne.
   */
  public trackElement(el: HTMLElement, captureInnerHTML = false): void {
    const existing = this.touchedElements.get(el);
    if (existing) {
      if (captureInnerHTML && existing.originalInnerHTML === undefined) {
        existing.originalInnerHTML = el.innerHTML;
      }
      return;
    }

    this.touchedElements.set(el, {
      element: el,
      originalCssText: el.style.cssText,
      originalHasStyleAttr: el.hasAttribute('style'),
      originalInnerHTML: captureInnerHTML ? el.innerHTML : undefined,
      originalClassName: el.className,
    });
  }

  /**
   * Enregistre un nœud DOM créé dynamiquement par le moteur afin qu'il soit supprimé au rollback.
   */
  public registerCreatedNode(node: Node): void {
    this.createdNodes.add(node);
  }

  /**
   * Restaure intégralement la page dans son état d'origine, sans recharger l'onglet.
   */
  public rollback(): void {
    this.unlockNativeInteractions();

    // 1. Supprime tous les nœuds créés par le jeu (clones, sprites, effets)
    for (const node of this.createdNodes) {
      if (node.parentNode) {
        node.parentNode.removeChild(node);
      }
    }
    this.createdNodes.clear();

    // 2. Restaure tous les vrais éléments du DOM modifiés
    for (const [el, snap] of this.touchedElements.entries()) {
      if (snap.originalInnerHTML !== undefined) {
        el.innerHTML = snap.originalInnerHTML;
      }
      if (snap.originalHasStyleAttr) {
        el.style.cssText = snap.originalCssText;
      } else {
        el.removeAttribute('style');
      }
      if (el.className !== snap.originalClassName) {
        el.className = snap.originalClassName;
      }
      el.removeAttribute('data-wa-actor');
    }
    this.touchedElements.clear();

    // 3. Restaure le style de <body>
    if (document.body) {
      if (this.bodyHadStyle) {
        document.body.style.cssText = this.bodyOriginalStyle;
      } else {
        document.body.removeAttribute('style');
      }
    }

    // 4. Restaure la position de défilement
    try {
      window.scrollTo(this.scrollPos.x, this.scrollPos.y);
    } catch {
      // Ignore dans un environnement sans scrollTo (ex: JSDOM)
    }
  }

  private lockNativeInteractions(): void {
    if (this.isLocked) return;
    this.isLocked = true;
    window.addEventListener('click', this.boundBlockNavigation, true);
    window.addEventListener('auxclick', this.boundBlockNavigation, true);
    window.addEventListener('submit', this.boundBlockSubmit, true);
    window.addEventListener('keydown', this.boundBlockGameKeys, true);
  }

  private unlockNativeInteractions(): void {
    if (!this.isLocked) return;
    this.isLocked = false;
    window.removeEventListener('click', this.boundBlockNavigation, true);
    window.removeEventListener('auxclick', this.boundBlockNavigation, true);
    window.removeEventListener('submit', this.boundBlockSubmit, true);
    window.removeEventListener('keydown', this.boundBlockGameKeys, true);
  }

  private isWebArcadeInternalUI(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('[data-webarcade-ui="true"]'));
  }

  private handleNavigationIntercept(e: MouseEvent): void {
    if (this.isWebArcadeInternalUI(e.target)) return;
    // Bloque l'action native des liens, boutons et contrôles du site pendant la partie
    if (e.target instanceof Element) {
      const clickable = e.target.closest('a, button, input[type="submit"], input[type="button"], [role="button"]');
      if (clickable) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
  }

  private handleSubmitIntercept(e: SubmitEvent): void {
    if (this.isWebArcadeInternalUI(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  private handleKeyIntercept(e: KeyboardEvent): void {
    if (this.isWebArcadeInternalUI(e.target)) return;
    const gameScrollKeys = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    if (gameScrollKeys.includes(e.code)) {
      e.preventDefault();
    }
  }
}
