import { Hono } from 'hono';
import {
  LLMDraftSchema,
  normalizeUrl,
  validateCartridgeScript,
  type Cartridge,
  type LLMDraft,
  type PageContext,
} from '@webarcade/shared';
import {
  buildRepairPrompt,
  buildSystemPrompt,
  buildUserPrompt,
} from '../llm/prompt-builder.js';
import { callLLMProvider, extractJsonFromLLMText } from '../llm/providers.js';
import { recordDebugLog } from '../logger.js';

export const generateRoute = new Hono();

function parseAndValidateDraft(rawText: string): {
  valid: boolean;
  draft?: LLMDraft;
  errors: string[];
} {
  let jsonObj: unknown;
  try {
    jsonObj = extractJsonFromLLMText(rawText);
  } catch (err: any) {
    return {
      valid: false,
      errors: [`JSON invalide retourné par le modèle : ${err?.message || String(err)}`],
    };
  }

  const parsed = LLMDraftSchema.safeParse(jsonObj);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map(
        (i) => `Champ "${i.path.join('.')}" invalide : ${i.message}`
      ),
    };
  }

  const astCheck = validateCartridgeScript(parsed.data.script);
  if (!astCheck.valid) {
    return {
      valid: false,
      errors: astCheck.errors,
    };
  }

  return {
    valid: true,
    draft: parsed.data,
    errors: [],
  };
}

generateRoute.post('/', async (c) => {
  try {
    const body = await c.req.json();
    const context = body?.context as PageContext | undefined;

    if (!context || !context.url || !Array.isArray(context.elements)) {
      return c.json({ error: 'Contexte de page (PageContext) invalide ou manquant.' }, 400);
    }

    const model = String(body.model || process.env.DEFAULT_MODEL || 'openrouter/free');
    const pioneerUsername = String(body.pioneerUsername || 'Pionnier').slice(0, 60);
    const useVision = Boolean(body.useVision && context.screenshotBase64);

    recordDebugLog({
      source: 'SERVER',
      level: 'INFO',
      event: `Début génération IA (modèle=${model}, vision=${useVision}, éléments DOM=${context.elements.length})`,
      url: context.url,
    });

    const systemPrompt = buildSystemPrompt();
    const userPrompt = buildUserPrompt(context);

    // 1er essai auprès du fournisseur LLM
    const t0 = Date.now();
    const firstRaw = await callLLMProvider({
      model,
      systemPrompt,
      userPrompt,
      screenshotBase64: useVision ? context.screenshotBase64 : undefined,
      context,
    });

    recordDebugLog({
      source: 'SERVER',
      level: 'INFO',
      event: `Réponse LLM reçue en ${Date.now() - t0}ms (${firstRaw.length} chars)`,
      url: context.url,
      details: firstRaw.slice(0, 500),
    });

    let check = parseAndValidateDraft(firstRaw);
    let retried = false;

    // Boucle d'auto-réparation (1 retry automatique si erreur JSON ou AST)
    if (!check.valid) {
      retried = true;
      recordDebugLog({
        source: 'SERVER',
        level: 'WARN',
        event: `Échec validation 1er essai LLM -> Lancement auto-réparation (1 retry)`,
        url: context.url,
        details: check.errors,
      });

      const repairPrompt = buildRepairPrompt(firstRaw, check.errors);
      const secondRaw = await callLLMProvider({
        model,
        systemPrompt,
        userPrompt: repairPrompt,
        context,
      });
      check = parseAndValidateDraft(secondRaw);
    }

    if (!check.valid || !check.draft) {
      recordDebugLog({
        source: 'SERVER',
        level: 'ERROR',
        event: `Échec définitif validation AST/JSON après retry`,
        url: context.url,
        details: check.errors,
      });
      return c.json(
        {
          error: 'Le script généré par le modèle n\'a pas passé la validation de sécurité AST.',
          validationErrors: check.errors,
        },
        422
      );
    }

    recordDebugLog({
      source: 'SERVER',
      level: 'INFO',
      event: `Cartouche générée et validée avec succès : "${check.draft.meta.title}"`,
      url: context.url,
      details: { scriptLength: check.draft.script.length, retried },
    });

    const norm = normalizeUrl(context.url);
    const cartridge: Cartridge = {
      version: '1.0',
      id: norm.cartridgeId,
      url: norm.canonicalUrl,
      createdAt: new Date().toISOString(),
      pioneer: {
        username: pioneerUsername,
        model,
        visionUsed: useVision,
      },
      meta: check.draft.meta,
      requirements: check.draft.requirements,
      script: check.draft.script,
    };

    return c.json({
      ok: true,
      retried,
      cartridge,
    });
  } catch (err: any) {
    recordDebugLog({
      source: 'SERVER',
      level: 'ERROR',
      event: `Exception dans POST /api/generate : ${err?.message || String(err)}`,
      details: err?.stack || String(err),
    });
    return c.json(
      { error: err?.message || 'Erreur interne lors de la génération du jeu.' },
      500
    );
  }
});
