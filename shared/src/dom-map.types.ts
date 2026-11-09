export type ElementRole =
  | 'heading'
  | 'button'
  | 'image'
  | 'link'
  | 'text'
  | 'input'
  | 'card'
  | 'container';

export interface ExtractedElement {
  id: string;               // Identifiant court attribué pour le prompt, ex: "el_1"
  selector: string;         // Sélecteur CSS unique et robuste (ex: "header nav a.logo", "#search-input")
  tag: string;              // "button", "img", "h1", "a", "p", "input", "div"
  role: ElementRole;
  text?: string;            // Texte visible tronqué à 120 caractères
  imgSrc?: string;          // URL ou alt de l'image si applicable
  rect: {                   // Position et taille réelles en pixels à l'écran
    x: number;
    y: number;
    width: number;
    height: number;
  };
  styles: {
    backgroundColor: string;
    color: string;
    fontSize: string;
  };
  countSimilar?: number;    // Si fait partie d'une liste/grille (ex: 12 cartes produits avec ".product-card")
  groupSelector?: string;   // Sélecteur permettant de cibler tout le groupe d'un coup !
}

export interface PageContext {
  url: string;
  canonicalKey: string;
  title: string;
  metaDescription?: string;
  language: string;
  themeColors: { background: string; primary: string; text: string };
  viewport: { width: number; height: number };
  elements: ExtractedElement[];       // Top 30-50 éléments/groupes interactifs ou visuels clés
  textSnippets: string[];             // Extraits textuels marquants pour nourrir l'humour/thème du jeu
  screenshotBase64?: string;          // Présent uniquement si le mode "DOM + Vision" est activé
}

export interface EntityOptions {
  physics?: boolean;
  bounce?: number;
  keepInBounds?: boolean;
  clone?: boolean;
  tag?: string;
}

export interface DestroyOptions {
  explode?: boolean;
}

export interface GameEntity {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  rotation: number;
  scale: number;
  opacity: number;
  text: string;
  tag: string;
  physics: boolean;
  bounce: number;
  keepInBounds: boolean;
  destroyed: boolean;
  data: Record<string, any>;

  /** Fait suivre le curseur de la souris avec un facteur de lissage (0.05 à 1, défaut: 0.25) */
  followMouse(smoothing?: number, lockAxis?: 'x' | 'y'): GameEntity;
  /** Permet de contrôler l'entité au clavier (flèches / WASD / ZQSD) */
  enableKeyboardControl(speed?: number, mode?: 'all' | 'horizontal' | 'vertical' | 'platformer'): GameEntity;
  /** Rend l'entité glissable à la souris (Drag & Drop) */
  makeDraggable(onDrop?: (entity: GameEntity, dropX: number, dropY: number) => void): GameEntity;
  /** Déclenche un callback au survol de la souris */
  onHover(onEnter: (entity: GameEntity) => void, onLeave?: (entity: GameEntity) => void): GameEntity;
  /** Applique une teinte / couleur de surbrillance */
  tint(color: string | null): GameEntity;
  /** Modifie le texte ou l'emoji affiché dans l'entité */
  setText(text: string): GameEntity;
  /** Applique une impulsion de vitesse */
  impulse(vx: number, vy: number): GameEntity;
  /** Déplace l'entité vers une position (x, y) */
  setPosition(x: number, y: number): GameEntity;
  /** Déclenche un callback quand l'utilisateur clique directement sur cette entité */
  onClick(callback: (entity: GameEntity) => void): GameEntity;
  /** Détruit l'entité (avec explosion de particules optionnelle) */
  destroy(options?: DestroyOptions): void;
}

export type SoundPreset =
  | 'jump'
  | 'shoot'
  | 'hit'
  | 'explosion'
  | 'coin'
  | 'powerup'
  | 'win'
  | 'lose'
  | 'click'
  | 'alarm';

export interface WebArcadeSDK {
  // === 1. SÉLECTION & TRANSFORMATION D'ÉLÉMENTS DU DOM ===
  dom: {
    /** Transforme le premier élément correspondant au sélecteur en Entité de jeu */
    fromSelector(selector: string, options?: EntityOptions): GameEntity | null;
    /** Transforme tous les éléments correspondants (ex: toutes les images ou tous les boutons) */
    fromSelectorAll(selector: string, options?: EntityOptions & { limit?: number }): GameEntity[];
    /** Clone un vrai élément du DOM pour en faire un projectile ou un ennemi réutilisable */
    cloneElement(source: GameEntity | string, x?: number, y?: number): GameEntity | null;
    /** Découpe un paragraphe en mots individuels manipulables physiquement */
    splitWords(selector: string): GameEntity[];
    /** Découpe un mot ou un titre en lettres physiques individuelles */
    splitLetters(selector: string): GameEntity[];
    /** Secoue visuellement un élément */
    wobble(entity: GameEntity | string, durationMs?: number): void;
  };

  // === 2. CRÉATION D'ENTITÉS LIBRES (SPRITES, TEXTES, FORMES, ZONES) ===
  spawn: {
    /** Crée un sprite avec un emoji, du texte ou une forme géométrique */
    sprite(config: {
      x: number;
      y: number;
      width?: number;
      height?: number;
      text?: string;
      emoji?: string;
      color?: string;
      bg?: string;
      borderRadius?: number;
      physics?: boolean;
      vx?: number;
      vy?: number;
      bounce?: number;
      keepInBounds?: boolean;
    }): GameEntity;
    /** Tire un projectile depuis une entité ou une position vers une cible ou un angle */
    projectile(config: {
      from: { x: number; y: number } | GameEntity;
      to?: { x: number; y: number } | GameEntity;
      angle?: number;
      speed: number;
      emoji?: string;
      text?: string;
      color?: string;
      size?: number;
      ttl?: number; // Durée de vie en secondes
    }): GameEntity;
  };

  // === 3. PHYSIQUE 2D & COLLISIONS ===
  physics: {
    /** Définit la gravité globale (par défaut { x: 0, y: 0 }) */
    setGravity(x: number, y: number): void;
    /** Teste si deux entités (DOM ou Sprites) se touchent */
    overlaps(a: GameEntity | null | undefined, b: GameEntity | null | undefined): boolean;
    /** Teste les collisions entre deux groupes et déclenche le callback */
    onCollide(
      groupA: GameEntity | GameEntity[],
      groupB: GameEntity | GameEntity[],
      callback: (a: GameEntity, b: GameEntity) => void
    ): void;
    /** Distance en pixels entre deux entités ou points */
    distance(a: { x: number; y: number }, b: { x: number; y: number }): number;
    /** Déplace une entité vers une cible à une vitesse donnée */
    moveTowards(entity: GameEntity, target: { x: number; y: number }, speed: number): void;
  };

  // === 4. INPUTS (SOURIS & CLAVIER) ===
  input: {
    mouse: { x: number; y: number; isDown: boolean; justPressed: boolean };
    /** Vérifie si une touche est maintenue ('ArrowLeft', 'ArrowRight', 'Space', 'KeyW', etc.) */
    isKeyDown(key: string): boolean;
    /** Vérifie si une touche vient d'être pressée à cette frame */
    wasKeyJustPressed(key: string): boolean;
    /** Écoute la frappe de caractères pour les jeux de dactylographie / quiz */
    onKeyPress(callback: (key: string) => void): void;
  };

  // === 5. EFFETS VISUELS (« JUICE ») & AUDIO PROCÉDURAL ===
  fx: {
    /** Fait trembler la page */
    shake(intensity?: number, durationMs?: number): void;
    /** Explosion de particules à une position */
    particles(x: number, y: number, options?: { count?: number; color?: string; emoji?: string }): void;
    /** Texte flottant animé (ex: "+100", "CRITIQUE !", "NON !") */
    floatingText(x: number, y: number, text: string, color?: string): void;
    /** Flash lumineux plein écran */
    flash(color?: string, durationMs?: number): void;
  };

  sound: {
    /** Synthétiseur WebAudio intégré (aucun fichier externe requis) */
    play(preset: SoundPreset): void;
    /** Note personnalisée (fréquence Hz, durée, type d'onde) */
    tone(freq: number, durationMs: number, type?: 'sine' | 'square' | 'sawtooth' | 'triangle'): void;
  };

  // === 6. HUD, ÉTAT & BOUCLE DE JEU ===
  ui: {
    /** Affiche une consigne géante façon WarioWare au milieu de l'écran */
    announce(text: string, durationMs?: number): void;
    /** Affiche ou met à jour une statistique dans le HUD (ex: setStat('Score', 42), setStat('Vies', '❤️❤️❤️')) */
    setStat(label: string, value: string | number): void;
    /** Affiche une barre de progression ou de boss en haut de l'écran */
    setProgressBar(label: string, current: number, max: number, color?: string): void;
    /** Déclenche un écran de victoire (avec option de continuer ou rejouer) */
    victory(message?: string): void;
    /** Déclenche un écran de Game Over (avec bouton Rejouer instantané) */
    gameOver(message?: string): void;
  };

  // === 7. CYCLE DE VIE & TIMERS ===
  /** Appelé à chaque frame (60 FPS), dt = temps écoulé en secondes (ex: 0.016) */
  onUpdate(callback: (dt: number, elapsed: number) => void): void;
  /** Exécute une fonction toutes les X secondes */
  every(seconds: number, callback: () => void): { cancel: () => void };
  /** Exécute une fonction après X secondes */
  after(seconds: number, callback: () => void): { cancel: () => void };
  /** Utilitaires aléatoires */
  random: {
    int(min: number, max: number): number;
    float(min: number, max: number): number;
    pick<T>(array: T[]): T;
  };
  viewport: { width: number; height: number };
}
