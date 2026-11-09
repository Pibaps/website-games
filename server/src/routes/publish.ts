import { Hono } from 'hono';
import { CartridgeSchema, normalizeUrl, validateCartridgeScript } from '@webarcade/shared';
import { saveCartridgeLocal } from '../storage/local-store.js';
import { publishCartridgeToGitHub, type GitHubPublishResult } from '../storage/github-store.js';

export const publishRoute = new Hono();

publishRoute.post('/', async (c) => {
  try {
    const body = await c.req.json();
    const rawCartridge = body?.cartridge ?? body;

    const parsed = CartridgeSchema.safeParse(rawCartridge);
    if (!parsed.success) {
      return c.json(
        {
          error: 'Schéma de cartouche invalide.',
          details: parsed.error.issues,
        },
        400
      );
    }

    const cartridge = parsed.data;

    // Re-vérification AST de sécurité avant écriture disque / GitHub
    const astCheck = validateCartridgeScript(cartridge.script);
    if (!astCheck.valid) {
      return c.json(
        {
          error: 'Script rejeté par la validation de sécurité AST.',
          validationErrors: astCheck.errors,
        },
        422
      );
    }

    // Normalise l'ID et l'URL canonique de manière déterministe
    const norm = normalizeUrl(cartridge.url);
    cartridge.id = norm.cartridgeId;
    cartridge.url = norm.canonicalUrl;

    if (body?.pioneerUsername && typeof body.pioneerUsername === 'string') {
      cartridge.pioneer.username = body.pioneerUsername.trim().slice(0, 60) || cartridge.pioneer.username;
    }

    // 1. Sauvegarde dans le dépôt local ./games-repo
    const { repoPath, catalog } = await saveCartridgeLocal(cartridge);

    // 2. Publication optionnelle vers GitHub si configuré dans .env
    let githubResult: GitHubPublishResult = { publishedToGitHub: false };
    try {
      githubResult = await publishCartridgeToGitHub(cartridge, repoPath, catalog);
    } catch (ghErr: any) {
      console.warn('[WebArcade /api/publish] Avertissement publication GitHub:', ghErr?.message || ghErr);
    }

    return c.json({
      ok: true,
      cartridgeId: cartridge.id,
      repoPath,
      ...githubResult,
      totalGames: catalog.totalGames,
    });
  } catch (err: any) {
    console.error('[WebArcade /api/publish] Erreur:', err);
    return c.json({ error: err?.message || 'Erreur lors de la publication.' }, 500);
  }
});
