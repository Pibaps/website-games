import Sval from 'sval';
import { validateCartridgeScript, type WebArcadeSDK } from '@webarcade/shared';

export interface SandboxExecutionResult {
  success: boolean;
  errors: string[];
}

/**
 * Exécute le script d'une cartouche WebArcade dans un interpréteur JS isolé (`sval`)
 * après validation statique AST (`acorn`).
 */
export function executeCartridgeInSandbox(
  script: string,
  wa: WebArcadeSDK
): SandboxExecutionResult {
  // 1. Validation statique AST et règles de sécurité
  const validation = validateCartridgeScript(script);
  if (!validation.valid) {
    return {
      success: false,
      errors: validation.errors,
    };
  }

  // 2. Exécution dans l'interpréteur sandboxé Sval (CSP-safe & Manifest V3-compliant)
  try {
    const SvalCtor: any = (Sval as any).default ?? Sval;
    const interpreter = new SvalCtor({
      ecmaVer: 2022,
      sandBox: true,
    });

    interpreter.import({
      __wa__: wa,
      console: {
        log: (...args: unknown[]) => console.debug('[WebArcade Game]', ...args),
        warn: (...args: unknown[]) => console.warn('[WebArcade Game]', ...args),
        error: (...args: unknown[]) => console.error('[WebArcade Game]', ...args),
      },
    });

    const wrappedProgram = `
      ${script}
      if (typeof createGame !== 'function') {
        throw new Error('La fonction createGame(wa) est introuvable.');
      }
      createGame(__wa__);
    `;

    interpreter.run(wrappedProgram);
    return {
      success: true,
      errors: [],
    };
  } catch (err: any) {
    return {
      success: false,
      errors: [`Erreur d'exécution runtime dans la sandbox : ${err?.message || String(err)}`],
    };
  }
}
