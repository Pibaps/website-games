# 🎮 WebArcade — Le Web entier transformé en salle d'arcade collaborative

**WebArcade** est une extension de navigateur collaborative qui transforme chaque page web en un mini-jeu d'arcade absurde et personnalisé (façon *WarioWare*, sans limite de durée imposée), généré sur mesure par une IA à partir des **vrais éléments HTML** et du contenu du site.

- **Le Pionnier (1er visiteur d'une URL)** déclenche la génération du jeu via notre moteur commun (`WebArcade SDK`), teste le jeu directement sur la page et le publie en un clic.
- **Tous les visiteurs suivants** chargent instantanément la cartouche du jeu depuis le dépôt GitHub centralisé, sans temps d'attente.

---

## 📄 Documentation & Spécifications

Toute l'architecture technique, les décisions de design, le schéma des cartouches JSON, la spécification complète du SDK `WebArcade` (`wa`) et le plan d'implémentation en 5 jalons se trouvent dans :

👉 **[`ARCHITECTURE.md`](./ARCHITECTURE.md)**

---

## 🚀 Reprendre le développement (sur n'importe quel PC)

Ce dépôt contient l'intégralité du cahier des charges et des spécifications techniques.
Pour lancer le développement du MVP (avec un assistant IA ou manuellement), il suffit de suivre l'ordre des **5 Jalons** détaillés dans la section 8 de [`ARCHITECTURE.md`](./ARCHITECTURE.md) :

1. **Jalon 1** : Initialisation du monorepo TypeScript (`shared/`, `extension/`, `server/`, `games-repo/`) + Moteur `WebArcade` (`wa`) + Sandbox JS (`sval`) + Snapshot/Rollback DOM.
2. **Jalon 2** : Extracteur de contexte de page (Cartographie DOM + Screenshot optionnel) + Normalisation d'URL.
3. **Jalon 3** : Micro-proxy IA multi-modèles (OpenRouter, Gemini, OpenAI, Anthropic) + Validation statique AST (`acorn`).
4. **Jalon 4** : Publication GitHub (`Octokit` + fallback local `games-repo/`) + Interface Pionnier sur la page.
5. **Jalon 5** : Popup Explorateur (« Jeux Récents », « Page Aléatoire », signature du Pionnier).
