# Architecture & Plan d'Implémentation — **WebArcade**

> [!NOTE]
> **Concept** : Une extension de navigateur collaborative qui transforme chaque page web en un jeu d'arcade unique et sur-mesure (façon *WarioWare* mais sans limite de durée fixe), généré par IA à partir des vrais éléments HTML et du contenu du site, puis sauvegardé sur un dépôt GitHub centralisé pour tous les visiteurs suivants.

---

## 0. Synthèse des Décisions de Conception (Cahier des Charges)

Ces décisions ont été arrêtées lors de la phase de conception initiale et constituent la référence du projet :

1. **Interaction Visuelle avec la Page** :
   - Les vrais éléments du site (boutons, images, titres, paragraphes, cartes) sont utilisés comme acteurs du jeu.
   - Que ce soit par manipulation directe CSS/DOM ou par clonage positionné au pixel près (`getBoundingClientRect`), l'illusion visuelle doit être parfaite et les actions natives des éléments (liens, soumission de formulaires) sont bloquées pendant la partie.
   - Un système de **Snapshot & Rollback non-destructif** restaure intégralement la page dès qu'on quitte ou relance le jeu, sans recharger l'onglet.
2. **Liberté Créative & Durée des Jeux** :
   - **Aucune durée fixe imposée** : contrairement à un micro-jeu limité à 5 secondes, un jeu peut être rapide, long, infini (score attack, clicker/idle), un puzzle, un shooter, un boss fight ou un jeu d'adresse selon l'inspiration de l'IA.
   - **Créativité maximale** : l'IA écrit un vrai script JavaScript pilotant notre SDK `WebArcade` (`wa`) composé de 5 grandes briques (DOM, Spawn, Physique 2D, FX/Audio procédural, UI/Boucle de jeu) pour éviter que les jeux ne se ressemblent.
3. **Extraction de la Page & Multi-Modèles IA** :
   - Deux modes d'extraction supportés pour expérimentation : **Mode 1 (Cartographie sémantique + structurelle du DOM)** et **Mode 3 (Cartographie DOM + Screenshot via Vision)**. Le HTML brut complet est exclu.
   - Architecture **Multi-Provider** (OpenRouter + clés directes Gemini / OpenAI / Anthropic) avec sélecteur de modèle dans l'extension pour tester et comparer les LLMs.
4. **Déclenchement & Expérience « Pionnier »** :
   - Un **badge discret** sur la page (et dans l'icône de l'extension) indique si un jeu existe déjà (« 🎮 Jouer ! ») ou si l'utilisateur est le premier visiteur (« ✨ Générer le jeu de cette page ! »), avec une option « Mode Arcade Auto ».
   - Lors de la création par le premier visiteur (**Pionnier**), le jeu passe d'abord une **validation technique/sécurité automatique**, puis le Pionnier **teste le jeu en conditions réelles** et décide de cliquer sur **« Publier »** (ou de relancer la génération).
5. **Indexation & Stockage GitHub** :
   - **URL canonique intelligente** : Domaine + Chemin + paramètres significatifs nettoyés des trackers (`utm_*`, `fbclid`, etc.) et des ancres (`#`). Chaque article/page a son propre jeu.
   - **Dépôt Git (GitHub) comme base de données principale** via un micro-proxy : chaque jeu publié crée un commit JSON dans le dépôt public (`games/<domaine>/<slug-hash>.json`) et les joueurs suivants chargent le fichier directement via le CDN GitHub.
   - **Auto-vérification** au chargement : l'extension vérifie que les sélecteurs CSS requis par le jeu existent toujours sur la page ; sinon (ou si le jeu est cassé), un bouton **« Régénérer / Signaler »** est proposé.
6. **Fonctionnalités Communautaires** :
   - **Signature du Pionnier** : affichage du pseudo du joueur ayant découvert/publié le jeu + modèle d'IA utilisé.
   - **Explorateur « Jeux Récents / Aléatoires »** dans le popup de l'extension pour découvrir les dernières pages web transformées en jeux.

---

## 1. Vue d'Ensemble & Flux Utilisateur

```mermaid
sequenceDiagram
    autonumber
    actor User as Internaute (Extension)
    participant CS as Content Script & Moteur WebArcade
    participant CDN as Dépôt GitHub Public (CDN)
    participant API as Micro-Proxy IA & Git

    User->>CS: Visite une URL (ex: fr.wikipedia.org/wiki/Ornithorynque)
    CS->>CS: Normalise l'URL -> clé canonique
    CS->>CDN: Vérifie si la cartouche existe (GET raw/games/...)
    
    alt Cartouche existante sur GitHub
        CDN-->>CS: Retourne la cartouche JSON
        CS->>CS: Auto-vérification des sélecteurs DOM requis
        alt Sélecteurs valides sur la page actuelle
            CS-->>User: Badge « 🎮 Jouer ! (Créé par @Pionnier) »
            User->>CS: Clique sur « Jouer » (ou lancement auto)
            CS->>CS: Snapshot DOM + Exécution du jeu en Sandbox (60 FPS)
        else Site mis à jour / Sélecteurs introuvables
            CS-->>User: Badge « ⚠️ Jeu obsolète — Régénérer ? »
        end
    else Aucune cartouche (Premier visiteur = Pionnier)
        CDN-->>CS: 404 Not Found
        CS-->>User: Badge « ✨ Générer le jeu de cette page ! »
        User->>CS: Choisit le modèle IA (optionnel) & lance la génération
        CS->>CS: Extrait la Cartographie DOM (+ Screenshot optionnel)
        CS->>API: POST /api/generate (Contexte + Modèle choisi)
        Note over CS,User: Animation d'attente « Scan Arcade » sur la page
        API->>API: Appel LLM + Validation statique AST/Sécurité
        API-->>CS: Retourne la Cartouche candidate (Brouillon)
        CS->>CS: Validation runtime + Lancement du jeu en mode Test
        User->>CS: Teste le jeu puis clique sur « 🚀 Publier » (ou « 🔄 Relancer »)
        CS->>API: POST /api/publish (Cartouche validée + Pseudo Pionnier)
        API->>CDN: Commit GitHub (cartouche.json + mise à jour catalog.json)
        API-->>CS: Confirmation de publication
    end
```

---

## 2. Structure du Monorepo TypeScript

```text
website-games/
├── package.json                   # Workspaces npm/pnpm (extension, server, shared)
├── tsconfig.base.json
├── shared/                        # Types et utilitaires partagés entre Extension et Serveur
│   └── src/
│       ├── cartridge.schema.ts    # Schéma Zod & types TypeScript d'une Cartouche
│       ├── url-normalizer.ts      # Algorithme de canonicalisation d'URL
│       ├── dom-map.types.ts       # Structure des données extraites d'une page
│       └── validator.ts           # Validation statique AST et règles de sécurité du script JS
├── extension/                     # Extension Navigateur Manifest V3 (Vite + TypeScript)
│   ├── manifest.json
│   └── src/
│       ├── background/            # Service Worker (capture screenshot, requêtes API/CDN)
│       ├── content/               # Content Script injecté dans les pages
│       │   ├── extractor/         # Cartographe DOM & générateur de sélecteurs CSS
│       │   ├── engine/            # Socle technique WebArcade (DOM, Physique, Audio, FX, UI)
│       │   ├── sandbox/           # Interpréteur JS isolé pour exécuter le script de la cartouche
│       │   ├── snapshot/          # Gestionnaire de Snapshot & Rollback non-destructif du DOM
│       │   └── ui/                # Badge flottant, barre de contrôle Pionnier, HUD Arcade
│       └── popup/                 # Explorateur « Jeux Récents / Page Aléatoire » & Réglages
├── server/                        # Micro-Proxy Node.js / TypeScript (Hono ou Fastify)
│   └── src/
│       ├── index.ts
│       ├── routes/
│       │   ├── generate.ts        # Génération IA + validation + auto-réparation
│       │   ├── publish.ts         # Publication vers GitHub (ou stockage local en dev)
│       │   └── catalog.ts         # Lecture du catalogue récent / aléatoire
│       ├── llm/                   # Adaptateurs Multi-Provider (OpenRouter, Gemini, OpenAI, Anthropic)
│       │   ├── prompt-builder.ts  # Construction du System Prompt & documentation du SDK
│       │   └── providers.ts
│       └── storage/
│           ├── github-store.ts    # Commit via Octokit REST API vers le repo public
│           └── local-store.ts     # Stockage fichier local (./games-repo) pour tests rapides
└── games-repo/                    # Miroir local / structure du dépôt GitHub des jeux
    ├── catalog.json               # Index des derniers jeux générés pour l'Explorateur
    └── games/
        └── fr.wikipedia.org/
            └── wiki_ornithorynque__8f3a19c2.json
```

---

## 3. Normalisation & Indexation des URLs

### 3.1 Algorithme de Canonicalisation (`shared/src/url-normalizer.ts`)
1. **Protocole & Hôte** : Conversion en minuscules, suppression du préfixe `www.` (`https://www.Lemonde.fr` $\rightarrow$ `lemonde.fr`).
2. **Chemin (`pathname`)** : Suppression du slash final (`/article/` $\rightarrow$ `/article`), décodage URI propre.
3. **Filtrage des Query Parameters** :
   - **Liste noire (supprimés systématiquement)** : `utm_*`, `fbclid`, `gclid`, `msclkid`, `mc_cid`, `mc_eid`, `ref`, `source`, `_ga`, `_gl`, `igshid`, `si`.
   - **Conservation & Tri** : Les paramètres significatifs restants (ex: `v`, `q`, `id`, `page`, `search`, `p`) sont conservés et triés par ordre alphabétique.
4. **Suppression du Hash (`#...`)** : Ignoré sauf s'il s'agit d'un routeur SPA (`#!/...` ou `#/...`).
5. **Chemin de stockage GitHub** :
   - Dossier : `games/<hostname>/`
   - Nom de fichier : `<slug-lisible-max-50-chars>__<hash-sha256-8-chars>.json`
   - Exemple : `https://fr.wikipedia.org/wiki/Ornithorynque` $\rightarrow$ `games/fr.wikipedia.org/wiki_ornithorynque__8f3a19c2.json`.

---

## 4. Extracteur de Page (DOM Cartographer + Vision)

### 4.1 Interfaces de Contexte (`shared/src/dom-map.types.ts`)
L'extracteur analyse les éléments visibles dans le viewport ou proches pour garder un prompt compact (< 4 000 tokens) :

```typescript
export interface ExtractedElement {
  id: string;               // Identifiant court attribué pour le prompt, ex: "el_1"
  selector: string;         // Sélecteur CSS unique et robuste (ex: "header nav a.logo", "#search-input")
  tag: string;              // "button", "img", "h1", "a", "p", "input", "div"
  role: 'heading' | 'button' | 'image' | 'link' | 'text' | 'input' | 'card' | 'container';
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
```

---

## 5. Format d'une Cartouche de Jeu (`.json`)

Chaque fichier commité dans `games/<domain>/<slug>__<hash>.json` sur GitHub suit ce schéma strict :

```json
{
  "version": "1.0",
  "id": "fr.wikipedia.org/wiki_ornithorynque__8f3a19c2",
  "url": "https://fr.wikipedia.org/wiki/Ornithorynque",
  "createdAt": "2026-11-08T22:50:00Z",
  "pioneer": {
    "username": "Pibaps",
    "model": "anthropic/claude-sonnet-4-5",
    "visionUsed": true
  },
  "meta": {
    "title": "Ornithorynque Défense Tactique",
    "instruction": "REPOUSSE LES NATURALISTES !",
    "description": "Les scientifiques du 18e siècle croient que tu es un canular ! Utilise l'image de l'ornithorynque pour tirer des aiguillons venimeux sur les paragraphes sceptiques avant qu'ils n'atteignent le sommaire.",
    "controls": ["mouse", "click"],
    "tags": ["shooter", "absurde", "wikipedia"]
  },
  "requirements": {
    "requiredSelectors": [
      "h1#firstHeading",
      ".infobox img",
      "#mw-content-text p"
    ],
    "minMatchRatio": 0.66
  },
  "script": "function createGame(wa) { ... }"
}
```

### 5.1 Index Global `catalog.json` (pour le Popup Explorateur)
À la racine du dépôt `games-repo/catalog.json`, le serveur maintient la liste des derniers jeux publiés (max 200 entrées récentes + liste légère des URLs pour le bouton « Page Aléatoire ») :

```json
{
  "updatedAt": "2026-11-08T22:50:00Z",
  "totalGames": 42,
  "recent": [
    {
      "id": "fr.wikipedia.org/wiki_ornithorynque__8f3a19c2",
      "url": "https://fr.wikipedia.org/wiki/Ornithorynque",
      "title": "Ornithorynque Défense Tactique",
      "instruction": "REPOUSSE LES NATURALISTES !",
      "pioneer": "Pibaps",
      "model": "anthropic/claude-sonnet-4-5",
      "createdAt": "2026-11-08T22:50:00Z"
    }
  ]
}
```

---

## 6. Spécification du Socle Technique : SDK `WebArcade` (`wa`)

Le script généré par l'IA définit `function createGame(wa)` qui reçoit l'instance `wa` (**WebArcade SDK**).

### 6.1 Interfaces TypeScript du SDK (`wa`)

```typescript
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
  };

  // === 2. CRÉATION D'ENTITÉS LIBRES (SPRITES, TEXTES, FORMES, ZONES) ===
  spawn: {
    /** Crée un sprite avec un emoji, du texte ou une forme géométrique */
    sprite(config: {
      x: number; y: number;
      width?: number; height?: number;
      text?: string; emoji?: string;
      color?: string; bg?: string; borderRadius?: number;
      physics?: boolean;
    }): GameEntity;
    /** Tire un projectile depuis une entité ou une position vers une cible ou un angle */
    projectile(config: {
      from: { x: number; y: number } | GameEntity;
      to?: { x: number; y: number } | GameEntity;
      angle?: number;
      speed: number;
      emoji?: string; text?: string; color?: string; size?: number;
      ttl?: number; // Durée de vie en secondes
    }): GameEntity;
  };

  // === 3. PHYSIQUE 2D & COLLISIONS ===
  physics: {
    /** Définit la gravité globale (par défaut { x: 0, y: 0 }) */
    setGravity(x: number, y: number): void;
    /** Teste si deux entités (DOM ou Sprites) se touchent */
    overlaps(a: GameEntity, b: GameEntity): boolean;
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
    play(preset: 'jump' | 'shoot' | 'hit' | 'explosion' | 'coin' | 'powerup' | 'win' | 'lose' | 'click' | 'alarm'): void;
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
```

### 6.2 Exemple Concret de Script Généré par l'IA
Voici un exemple de script `createGame(wa)` valide montrant comment les vrais éléments de la page deviennent un jeu complet :

```javascript
function createGame(wa) {
  let score = 0;
  let lives = 3;
  wa.ui.setStat('Score', score);
  wa.ui.setStat('Vies', '❤️❤️❤️');
  wa.ui.announce('DÉFENDS LE TITRE !', 2000);

  // Le titre H1 de la page est la cible à défendre
  const title = wa.dom.fromSelector('h1') || wa.spawn.sprite({
    x: wa.viewport.width / 2, y: 80, text: 'TITRE DU SITE', bg: '#222', color: '#fff'
  });

  // Les boutons du site deviennent des tourelles cliquables ou des ennemis
  const paragraphs = wa.dom.fromSelectorAll('p', { limit: 15 });
  const bullets = [];
  const activeEnemies = [];

  // Le joueur contrôle un bouclier/vaisseau créé à partir du logo ou d'un bouton
  const player = wa.dom.fromSelector('img, button') || wa.spawn.sprite({
    x: wa.viewport.width / 2, y: wa.viewport.height - 100, emoji: '🛡️'
  });
  player.followMouse(0.25);

  // Toutes les 1.5 secondes, un vrai paragraphe de la page se détache et attaque le titre !
  wa.every(1.5, () => {
    const candidate = wa.random.pick(paragraphs);
    if (candidate && !candidate.data.active) {
      candidate.data.active = true;
      candidate.data.hp = 3;
      candidate.tint('#ff4444');
      activeEnemies.push(candidate);
      wa.sound.play('alarm');
    }
  });

  wa.onUpdate((dt) => {
    // Tir au clic de souris
    if (wa.input.mouse.justPressed) {
      const b = wa.spawn.projectile({
        from: player,
        to: title,
        angle: -Math.PI / 2,
        speed: 550,
        emoji: '⚡'
      });
      bullets.push(b);
      wa.sound.play('shoot');
    }

    // Déplacement des paragraphes ennemis vers le titre H1
    for (let i = activeEnemies.length - 1; i >= 0; i--) {
      const enemy = activeEnemies[i];
      wa.physics.moveTowards(enemy, title, 90);

      if (wa.physics.overlaps(enemy, title)) {
        enemy.destroy({ explode: true });
        activeEnemies.splice(i, 1);
        lives--;
        wa.fx.shake(12, 300);
        wa.sound.play('explosion');
        wa.ui.setStat('Vies', '❤️'.repeat(Math.max(0, lives)));
        if (lives <= 0) {
          wa.ui.gameOver('Le titre principal a été dévoré par le texte !');
        }
      }
    }
  });

  // Collisions tirs <-> paragraphes ennemis
  wa.physics.onCollide(bullets, activeEnemies, (bullet, enemy) => {
    bullet.destroy();
    enemy.data.hp -= 1;
    wa.fx.particles(bullet.x, bullet.y, { count: 8, color: '#ffcc00' });
    wa.sound.play('hit');

    if (enemy.data.hp <= 0) {
      score += 100;
      wa.ui.setStat('Score', score);
      wa.fx.floatingText(enemy.x, enemy.y, '+100', '#00ff88');
      enemy.destroy({ explode: true });
      const idx = activeEnemies.indexOf(enemy);
      if (idx !== -1) activeEnemies.splice(idx, 1);
      wa.sound.play('coin');
    }
  });
}
```

---

## 7. Sécurité & Exécution Sandboxée (Manifest V3)

1. **Validation Statique AST (`acorn`)** :
   - Avant d'être envoyé au client (et re-vérifié par le client avant exécution), le script JS est parsé en arbre syntaxique (AST).
   - Tout identifiant global sensible (`window`, `document`, `globalThis`, `eval`, `Function`, `fetch`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `sessionStorage`, `cookie`, `chrome`, `browser`, `navigator`, `location`) est formellement banni.
2. **Interpréteur Sandboxé (`sval`)** :
   - Le Content Script exécute `createGame(wa)` dans une instance `Sval({ ecmaVer: 2022, sandBox: true })` où seul `wa` (et `Math`, `Number`, `String`, `Array`, `Object`, `JSON`) existe dans le scope global.
   - Permet de tourner à **60 FPS en mode synchrone** sur n'importe quel site web sans jamais être bloqué par les règles `Content-Security-Policy` (CSP) du site ni par les restrictions de Chrome Manifest V3 sur le code distant.

---

## 8. Plan d'Implémentation du MVP (5 Jalons)

### Jalon 1 : Fondations & Socle Moteur `WebArcade` (Local)
- Initialisation du monorepo TypeScript (`shared`, `extension`, `server`, `games-repo`).
- Implémentation du `DOMSnapshotManager` (capture et restauration parfaite de la page avec `ESC`).
- Implémentation des 5 briques du SDK `WebArcade` (`dom`, `spawn`, `physics`, `input`, `fx`/`sound` WebAudio, `ui`).
- Intégration de l'interpréteur sandboxé (`sval`) et test avec 3 cartouches de démonstration sur n'importe quelle page web.

### Jalon 2 : Extracteur de Contexte (DOM Cartographer + Screenshot)
- Création de l'analyseur de page dans le Content Script (détection des éléments visibles, calcul des sélecteurs CSS uniques et des groupes répétés, extraction de la palette de couleurs et des textes).
- Ajout de la capture de screenshot via `chrome.tabs.captureVisibleTab` dans le Background Service Worker.
- Création du normaliseur d'URL (`url-normalizer.ts`).

### Jalon 3 : Micro-Proxy Multi-Modèles & Validation
- Mise en place du serveur Node.js/TypeScript.
- Intégration des fournisseurs IA (OpenRouter + Gemini / OpenAI / Anthropic) avec support multimodal (Texte + Image).
- Rédaction du System Prompt `WebArcade` et du validateur AST (`acorn`) avec boucle d'auto-correction (1 retry automatique si le LLM fait une erreur de syntaxe).

### Jalon 4 : Stockage GitHub & Flux « Pionnier »
- Implémentation du stockage hybride : écriture locale dans `games-repo/` + publication vers GitHub via l'API REST (`Octokit`) avec mise à jour automatique de `catalog.json`.
- Interface sur la page : Badge discret (« Jouer » vs « Générer le jeu »), animation de scan pendant la génération, barre d'outils Pionnier (« Publier », « Relancer l'IA », choix du modèle + toggle Screenshot).

### Jalon 5 : Popup Explorateur & Expérience Communautaire
- Création du Popup de l'extension affichant :
  - Le statut de la page courante (signature du Pionnier, modèle IA utilisé, bouton « Régénérer / Signaler »).
  - L'onglet **Explorateur** listant les derniers jeux publiés sur le dépôt GitHub + bouton **« 🎲 Page Aléatoire »**.
  - Les réglages (Pseudo Pionnier, Mode Arcade Auto, sélection du modèle IA de test).
