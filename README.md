# 🎮 WebArcade — Le Web entier transformé en salle d'arcade collaborative

**WebArcade** est une extension de navigateur collaborative (Manifest V3) qui transforme chaque page web en un mini-jeu d'arcade absurde et personnalisé (façon *WarioWare*, sans limite de durée imposée), généré sur mesure par une IA à partir des **vrais éléments HTML** et du contenu du site.

- **Le Pionnier (1er visiteur d'une URL)** déclenche la génération du jeu via notre moteur commun (`WebArcade SDK`), teste le jeu directement sur la page et le sauvegarde en un clic.
- **En mode 100 % local (sans GitHub)**, les cartouches publiées sont stockées directement sur votre disque dans `./games-repo/` et apparaissent immédiatement dans l'onglet **Explorateur** de l'extension.
- **En mode communautaire (optionnel)**, le serveur publie automatiquement chaque cartouche sur un dépôt GitHub public via `Octokit`.

---

## 🛠️ Ce qui est implémenté dans ce dépôt

L'architecture complète définie dans **[`ARCHITECTURE.md`](./ARCHITECTURE.md)** est implémentée à travers un monorepo TypeScript en 3 packages (`shared`, `extension`, `server`) + le dépôt local des cartouches (`games-repo/`) :

1. **`@webarcade/shared` (`shared/src/`)** :
   - `url-normalizer.ts` : Canonicalisation d'URL (suppression de `www.`, des trackers `utm_*`/`fbclid`, tri des query params) et génération déterministe d'identifiants `<domaine>/<slug>__<hash-sha256-8-chars>`.
   - `cartridge.schema.ts` : Validation Zod des cartouches `.json` et de l'index `catalog.json`.
   - `validator.ts` : Analyseur syntaxique AST (`acorn`) bloquant tout accès aux objets sensibles du navigateur (`window`, `document`, `fetch`, `eval`, `localStorage`, `.cookie`, `.innerHTML`, etc.).
2. **`@webarcade/extension` (`extension/src/`)** :
   - **Snapshot & Rollback DOM (`snapshot/snapshot-manager.ts`)** : Capture l'état exact des éléments de la page avant le jeu, bloque les clics natifs sur les liens/formulaires pendant la partie et restaure la page à l'identique dès qu'on appuie sur `ESC` ou « Quitter ».
   - **Moteur `WebArcade` (`engine/`)** : Implémentation complète du SDK `wa` à 60 FPS (`wa.dom`, `wa.spawn`, `wa.physics`, `wa.input`, `wa.fx`, synthétiseur WebAudio procédural `wa.sound`, HUD `wa.ui`).
   - **Sandbox JS (`sandbox/sandbox-runner.ts`)** : Exécution isolée du script `createGame(wa)` via l'interpréteur `sval` (compatible Content-Security-Policy et Manifest V3).
   - **Cartographe DOM & Vision (`extractor/dom-cartographer.ts` & `background/service-worker.ts`)** : Extraction des éléments visibles, calcul de sélecteurs CSS uniques et de groupes répétés (`groupSelector`), et capture optionnelle de screenshot via `chrome.tabs.captureVisibleTab`.
   - **Interface Pionnier & Popup (`content/ui/arcade-overlay.ts` & `popup/`)** : Badge flottant sur la page, animation laser « Scan Arcade », barre d'outils Pionnier (sélecteur de modèle, toggle Vision, bouton « Publier », « Relancer l'IA ») et Popup Explorateur (« Jeux Récents », « 🎲 Page Aléatoire », « Réglages »).
3. **`@webarcade/server` (`server/src/`)** :
   - Micro-Proxy HTTP (`Hono`) sur `http://localhost:3847`.
   - Adaptateurs multi-modèles (`llm/providers.ts`) : **OpenRouter** (y compris `openrouter/free` et tous les modèles `:free`), **Google Gemini** (clé gratuite Google AI Studio), **OpenAI**, **Anthropic**, ainsi qu'un générateur procédural hors-ligne (`demo/instant-arcade`).
   - Boucle d'auto-réparation : si le LLM génère un JSON ou un script JS invalide, le serveur lui renvoie automatiquement les erreurs AST pour correction (1 retry).
   - Stockage local automatique dans `./games-repo/` (`storage/local-store.ts`), sans nécessiter de token GitHub.

---

## 🚀 Guide Pas-à-Pas : Essayer WebArcade en local (sans déploiement GitHub)

### Étape 1 — Installer et compiler le projet

À la racine du dépôt, ouvrez un terminal et lancez :

```bash
npm install
npm run build
```

> Cette commande compile `@webarcade/shared`, `@webarcade/server` et génère le dossier d'extension prêt à charger dans **`extension/dist/`**.

---

### Étape 2 — Configurer votre fournisseur IA gratuit en local (`.env`)

Copiez le fichier `.env.example` en `.env` à la racine du projet :

```powershell
Copy-Item .env.example .env
```

Ouvrez le fichier `.env` et choisissez **l'une des options suivantes** (laissez `GITHUB_TOKEN=` vide pour rester 100 % en local dans `./games-repo/`) :

#### Option A — Avec les modèles gratuits **OpenRouter** (`openrouter/free` ou `:free`)
1. Créez un compte gratuit sur [openrouter.ai](https://openrouter.ai/) et générez une clé dans **Keys**.
2. Dans votre fichier `.env`, renseignez uniquement :
   ```env
   PORT=3847
   OPENROUTER_API_KEY=sk-or-v1-votre_cle_ici
   DEFAULT_MODEL=openrouter/free
   ```

#### Option B — Avec les modèles gratuits **Google Gemini** (`gemini-3.5-flash-lite`, `gemini-3.6-flash`, etc.)
1. Récupérez une clé API gratuite sur [Google AI Studio (aistudio.google.com)](https://aistudio.google.com/apikey).
2. Dans votre fichier `.env`, renseignez :
   ```env
   PORT=3847
   GEMINI_API_KEY=AIzaSyVotreCleGeminiIci
   DEFAULT_MODEL=google/gemini-3.5-flash-lite
   ```

*(Vous pouvez bien sûr renseigner les deux clés `OPENROUTER_API_KEY` et `GEMINI_API_KEY` en même temps pour basculer librement d'un modèle à l'autre dans l'interface de l'extension !)*

---

### Étape 3 — Démarrer le serveur local

Lancez le micro-proxy dans votre terminal :

```bash
npm run dev:server
```

Vous verrez s'afficher :
```text
🎮 [WebArcade Server] Micro-Proxy actif sur http://localhost:3847
```
*(Vous pouvez vérifier son état en ouvrant `http://localhost:3847/api/health` dans votre navigateur).*

---

### Étape 4 — Charger l'extension dans Chrome / Brave / Edge

1. Ouvrez un onglet sur **`chrome://extensions`** (ou `brave://extensions` / `edge://extensions`).
2. Activez le bouton **Mode développeur** (*Developer mode*) en haut à droite.
3. Cliquez sur **Charger l'extension non empaquetée** (*Load unpacked*) en haut à gauche.
4. Sélectionnez le dossier **`extension/dist`** situé dans ce projet (`website-games/extension/dist`).
5. Épinglez l'icône 🕹️ **WebArcade** dans la barre de votre navigateur.

---

### Étape 5 — Générer, tester et sauvegarder un jeu en local

1. **Rendez-vous sur n'importe quel site web** (par exemple un article Wikipédia, un blog, Hacker News, etc.).
2. En bas à droite de la page, cliquez sur le badge violet **« ✨ Générer le jeu de cette page ! »** (ou ouvrez le popup de l'extension).
3. Dans l'**Atelier Pionnier WebArcade** qui s'ouvre :
   - Choisissez votre modèle dans la liste déroulante :
     - `🆓 OpenRouter Free Router (Auto-modèle gratuit)` (`openrouter/free`)
     - `🆓 Gemini 2.5 Flash (Gratuit Google AI Studio / OpenRouter)` (`google/gemini-2.5-flash`)
     - `🆓 DeepSeek V3 (:free via OpenRouter)` (`deepseek/deepseek-chat-v3-0324:free`)
     - `🆓 Qwen 2.5 Coder 32B (:free via OpenRouter)` (`qwen/qwen-2.5-coder-32b-instruct:free`)
     - `⚡ Mode Démo Hors-Ligne` (génération instantanée sans appel réseau)
   - *(Optionnel)* Cochez **« 📸 Inclure un Screenshot (Mode DOM + Vision) »** si le modèle choisi supporte les images (ex: `Gemini 2.5 Flash`).
   - Cliquez sur **« ⚡ Générer le jeu sur-mesure »**.
4. **Animation & Mode Test** :
   - L'animation laser **« 🔍 SCAN ARCADE EN COURS... »** balaye la page pendant que l'IA écrit le code `createGame(wa)`.
   - Dès que le script est validé par l'AST, **le jeu démarre automatiquement sur les vrais éléments de la page !**
5. **Barre de contrôle en bas à droite** :
   - **🔁 Rejouer** : Relance la partie depuis le début.
   - **🔄 Relancer l'IA** : Demande à l'IA d'inventer un nouveau concept de jeu pour cette page.
   - **🚀 Publier** : Enregistre la cartouche JSON localement dans `games-repo/games/<domaine>/<slug>__<hash>.json` et met à jour `games-repo/catalog.json` (aucun envoi vers GitHub tant que `GITHUB_TOKEN` est vide).
   - **✕ Quitter (ou touche `ESC`)** : Arrête le jeu et restaure instantanément la page web dans son état d'origine, sans recharger l'onglet.
