import type { LLMDraft, PageContext } from '@webarcade/shared';

export interface LLMCallInput {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  screenshotBase64?: string;
  context: PageContext;
}

function stripDataUrlPrefix(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { mimeType: 'image/jpeg', base64: dataUrl };
}

/**
 * Extrait un objet JSON depuis une réponse texte de LLM (supporte les blocs ```json ... ```).
 */
export function extractJsonFromLLMText(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const jsonSlice = candidate.slice(firstBrace, lastBrace + 1);
    return JSON.parse(jsonSlice);
  }
  return JSON.parse(candidate);
}

/**
 * Appelle le fournisseur LLM approprié (OpenRouter, Gemini, OpenAI, Anthropic) ou le générateur procédural.
 */
export async function callLLMProvider(input: LLMCallInput): Promise<string> {
  const model = input.model || process.env.DEFAULT_MODEL || 'google/gemini-2.5-flash';

  if (model === 'demo/instant-arcade') {
    return JSON.stringify(generateProceduralDraftFromContext(input.context));
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();

  // 1. Si le modèle est explicitement un routeur/modèle ":free" OpenRouter, privilégie OpenRouter
  if (model === 'openrouter/free' || model.endsWith(':free')) {
    if (openRouterKey) {
      return callOpenRouter(openRouterKey, model, input);
    }
    if (geminiKey && (model.startsWith('google/') || model.startsWith('gemini-'))) {
      const cleanGeminiModel = model.replace(/^google\//, '').replace(/:free$/, '');
      return callGeminiDirect(geminiKey, cleanGeminiModel, input);
    }
  }

  // 2. Priorité aux clés directes correspondant au préfixe du modèle, sinon OpenRouter
  if (model.startsWith('google/') || model.startsWith('gemini-')) {
    if (geminiKey) {
      return callGeminiDirect(geminiKey, model.replace(/^google\//, '').replace(/:free$/, ''), input);
    }
    if (openRouterKey) {
      return callOpenRouter(openRouterKey, model, input);
    }
  }

  if (model.startsWith('anthropic/') || model.startsWith('claude-')) {
    if (anthropicKey) {
      return callAnthropicDirect(anthropicKey, model.replace(/^anthropic\//, ''), input);
    }
    if (openRouterKey) {
      return callOpenRouter(openRouterKey, model, input);
    }
  }

  if (model.startsWith('openai/') || model.startsWith('gpt-')) {
    if (openaiKey) {
      return callOpenAICompatible(
        'https://api.openai.com/v1/chat/completions',
        openaiKey,
        model.replace(/^openai\//, ''),
        input
      );
    }
    if (openRouterKey) {
      return callOpenRouter(openRouterKey, model, input);
    }
  }

  if (openRouterKey) {
    return callOpenRouter(openRouterKey, model, input);
  }
  if (geminiKey) {
    return callGeminiDirect(geminiKey, 'gemini-2.5-flash', input);
  }
  if (openaiKey) {
    return callOpenAICompatible('https://api.openai.com/v1/chat/completions', openaiKey, 'gpt-4o', input);
  }
  if (anthropicKey) {
    return callAnthropicDirect(anthropicKey, 'claude-sonnet-4-5', input);
  }

  // Fallback intelligent si aucune clé API n'est configurée dans .env
  console.warn(
    '[WebArcade Server] Aucune clé API LLM détectée dans .env — utilisation du générateur procédural sur-mesure.'
  );
  return JSON.stringify(generateProceduralDraftFromContext(input.context));
}

async function callOpenRouter(apiKey: string, model: string, input: LLMCallInput): Promise<string> {
  return callOpenAICompatible(
    'https://openrouter.ai/api/v1/chat/completions',
    apiKey,
    model,
    input,
    {
      'HTTP-Referer': 'https://github.com/webarcade',
      'X-Title': 'WebArcade',
    }
  );
}

async function callOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  input: LLMCallInput,
  extraHeaders: Record<string, string> = {}
): Promise<string> {
  const userContent: any[] = [{ type: 'text', text: input.userPrompt }];
  if (input.screenshotBase64) {
    const imageUrl = input.screenshotBase64.startsWith('data:')
      ? input.screenshotBase64
      : `data:image/jpeg;base64,${input.screenshotBase64}`;
    userContent.push({
      type: 'image_url',
      image_url: { url: imageUrl },
    });
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      messages: [
        { role: 'system', content: input.systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erreur API LLM (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data: any = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Réponse vide du fournisseur LLM.');
  }
  return typeof content === 'string' ? content : JSON.stringify(content);
}

async function callGeminiDirect(
  apiKey: string,
  modelName: string,
  input: LLMCallInput
): Promise<string> {
  const parts: any[] = [{ text: input.userPrompt }];
  if (input.screenshotBase64) {
    const { mimeType, base64 } = stripDataUrlPrefix(input.screenshotBase64);
    parts.push({
      inline_data: {
        mime_type: mimeType,
        data: base64,
      },
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: input.systemPrompt }],
      },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erreur API Gemini (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data: any = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Réponse vide de Gemini API.');
  }
  return text;
}

async function callAnthropicDirect(
  apiKey: string,
  modelName: string,
  input: LLMCallInput
): Promise<string> {
  const content: any[] = [];
  if (input.screenshotBase64) {
    const { mimeType, base64 } = stripDataUrlPrefix(input.screenshotBase64);
    content.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: mimeType,
        data: base64,
      },
    });
  }
  content.push({ type: 'text', text: input.userPrompt });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: modelName,
      max_tokens: 4096,
      system: input.systemPrompt,
      messages: [{ role: 'user', content }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erreur API Anthropic (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data: any = await res.json();
  const textBlock = (data?.content || []).find((b: any) => b.type === 'text');
  if (!textBlock?.text) {
    throw new Error('Réponse vide de Anthropic API.');
  }
  return textBlock.text;
}

/**
 * Génère une cartouche sur-mesure à partir des vrais sélecteurs et titres extraits de la page
 * lorsque le mode démo est choisi ou qu'aucune clé API externe n'est configurée.
 */
export function generateProceduralDraftFromContext(context: PageContext): LLMDraft {
  const headingEl = context.elements.find((e) => e.role === 'heading');
  const groupEl = context.elements.find((e) => e.groupSelector && (e.countSimilar ?? 0) >= 3);
  const buttonOrImg = context.elements.find((e) => e.role === 'button' || e.role === 'image');

  const titleSel = headingEl?.selector || 'h1, h2';
  const enemySel = groupEl?.groupSelector || 'p, a, li';
  const heroSel = buttonOrImg?.selector || 'button, img, a';
  const shortTitle = (context.title || 'Page Web').split(/[|\-—]/)[0].trim().slice(0, 42);

  const requiredSelectors: string[] = [];
  if (headingEl?.selector) requiredSelectors.push(headingEl.selector);
  if (groupEl?.groupSelector) requiredSelectors.push(groupEl.groupSelector);

  const script = `function createGame(wa) {
  let score = 0;
  let shield = 3;
  const goal = 700;
  wa.ui.setStat('Score', score);
  wa.ui.setStat('Bouclier', '🛡️🛡️🛡️');
  wa.ui.setProgressBar('Sauvetage de la page', 0, goal, '#00f0ff');
  wa.ui.announce('DÉFENDS ' + ${JSON.stringify(shortTitle.toUpperCase())} + ' !', 2000);

  const core = wa.dom.fromSelector(${JSON.stringify(titleSel)}) || wa.spawn.sprite({
    x: wa.viewport.width / 2,
    y: 85,
    text: ${JSON.stringify(shortTitle)},
    bg: '#0f172a',
    color: '#ffea00'
  });

  const pool = wa.dom.fromSelectorAll(${JSON.stringify(enemySel)}, { limit: 16 });
  const player = wa.dom.fromSelector(${JSON.stringify(heroSel)}) || wa.spawn.sprite({
    x: wa.viewport.width / 2,
    y: wa.viewport.height - 90,
    emoji: '🚀'
  });
  player.followMouse(0.28);

  const shots = [];
  const attackers = [];

  wa.every(1.25, () => {
    let enemy = wa.random.pick(pool);
    if (!enemy || enemy.destroyed || enemy.data.engaged) {
      enemy = wa.spawn.sprite({
        x: wa.random.int(80, wa.viewport.width - 80),
        y: wa.viewport.height - 40,
        text: 'Bug 404 !',
        bg: '#991b1b',
        color: '#ffffff'
      });
    }
    enemy.data.engaged = true;
    enemy.data.hp = 2;
    enemy.tint('#ff3366');
    attackers.push(enemy);
    wa.sound.play('alarm');
  });

  wa.onUpdate(() => {
    if (wa.input.mouse.justPressed) {
      const p = wa.spawn.projectile({
        from: player,
        to: { x: wa.input.mouse.x, y: Math.min(core.y, wa.input.mouse.y - 120) },
        speed: 620,
        emoji: '⚡'
      });
      shots.push(p);
      wa.sound.play('shoot');
    }

    for (let i = attackers.length - 1; i >= 0; i--) {
      const a = attackers[i];
      if (a.destroyed) {
        attackers.splice(i, 1);
        continue;
      }
      wa.physics.moveTowards(a, core, 100);
      if (wa.physics.overlaps(a, core)) {
        a.destroy({ explode: true });
        attackers.splice(i, 1);
        shield -= 1;
        wa.fx.shake(12, 280);
        wa.sound.play('explosion');
        wa.ui.setStat('Bouclier', '🛡️'.repeat(Math.max(0, shield)));
        if (shield <= 0) {
          wa.ui.gameOver('Les éléments rebelles ont renversé le titre de la page !');
        }
      }
    }
  });

  wa.physics.onCollide(shots, attackers, (shot, foe) => {
    shot.destroy();
    foe.data.hp -= 1;
    wa.fx.particles(shot.x, shot.y, { count: 8, color: '#00f0ff' });
    wa.sound.play('hit');

    if (foe.data.hp <= 0) {
      foe.destroy({ explode: true });
      score += 100;
      wa.ui.setStat('Score', score);
      wa.ui.setProgressBar('Sauvetage de la page', score, goal, '#00f0ff');
      wa.fx.floatingText(foe.x, foe.y, '+100', '#00ff88');
      wa.sound.play('coin');
      if (score >= goal) {
        wa.ui.victory('La page ' + ${JSON.stringify(shortTitle)} + ' est pacifiée !');
      }
    }
  });
}`;

  return {
    meta: {
      title: `${shortTitle} — Arcade Defense`,
      instruction: `DÉFENDS ${shortTitle.slice(0, 22).toUpperCase()} !`,
      description: `Les éléments HTML de "${shortTitle}" se rebellent contre le titre principal ! Déplace ton curseur et clique pour tirer des éclairs d'énergie.`,
      controls: ['mouse', 'click'],
      tags: ['shooter', 'dom-arcade', 'custom'],
    },
    requirements: {
      requiredSelectors,
      minMatchRatio: 0.5,
    },
    script,
  };
}
