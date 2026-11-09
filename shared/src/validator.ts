import * as acorn from 'acorn';

export const FORBIDDEN_IDENTIFIERS = new Set([
  'window',
  'document',
  'globalThis',
  'self',
  'top',
  'parent',
  'frames',
  'eval',
  'Function',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'Worker',
  'SharedWorker',
  'ServiceWorker',
  'importScripts',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'cookie',
  'chrome',
  'browser',
  'navigator',
  'location',
  'history',
  'caches',
  'process',
  'require',
]);

export const FORBIDDEN_MEMBER_PROPERTIES = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'cookie',
  'eval',
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
]);

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Valide statiquement le script JavaScript d'une cartouche WebArcade via AST (Acorn).
 */
export function validateCartridgeScript(script: string): ValidationResult {
  const errors: string[] = [];

  if (!script || typeof script !== 'string' || script.trim().length === 0) {
    return { valid: false, errors: ['Le script de la cartouche est vide.'] };
  }

  let ast: acorn.Node;
  try {
    ast = acorn.parse(script, {
      ecmaVersion: 2022,
      sourceType: 'script',
      locations: true,
    });
  } catch (err: any) {
    return {
      valid: false,
      errors: [`Erreur de syntaxe JavaScript : ${err?.message || String(err)}`],
    };
  }

  let hasCreateGame = false;
  const program = ast as any;
  if (Array.isArray(program.body)) {
    for (const stmt of program.body) {
      if (stmt.type === 'FunctionDeclaration' && stmt.id?.name === 'createGame') {
        hasCreateGame = true;
      } else if (stmt.type === 'VariableDeclaration') {
        for (const decl of stmt.declarations || []) {
          if (
            decl.id?.name === 'createGame' &&
            (decl.init?.type === 'FunctionExpression' ||
              decl.init?.type === 'ArrowFunctionExpression')
          ) {
            hasCreateGame = true;
          }
        }
      } else if (
        stmt.type === 'ExpressionStatement' &&
        stmt.expression?.type === 'AssignmentExpression' &&
        stmt.expression.left?.name === 'createGame'
      ) {
        hasCreateGame = true;
      }
    }
  }

  if (!hasCreateGame) {
    errors.push(
      'Le script doit définir une fonction de point d\'entrée `function createGame(wa) { ... }`.'
    );
  }

  function walk(node: any, parent: any = null, parentProp: string = ''): void {
    if (!node || typeof node !== 'object') return;

    const lineInfo = node.loc?.start?.line ? ` (ligne ${node.loc.start.line})` : '';

    if (
      node.type === 'ImportDeclaration' ||
      node.type === 'ImportExpression' ||
      node.type === 'ExportNamedDeclaration' ||
      node.type === 'ExportDefaultDeclaration' ||
      node.type === 'ExportAllDeclaration'
    ) {
      errors.push(`Les instructions import/export sont interdites${lineInfo}.`);
    }

    if (node.type === 'WithStatement' || node.type === 'DebuggerStatement') {
      errors.push(`L'instruction \`${node.type}\` est interdite${lineInfo}.`);
    }

    if (node.type === 'MemberExpression') {
      if (!node.computed && node.property?.type === 'Identifier') {
        const propName = node.property.name;
        if (FORBIDDEN_MEMBER_PROPERTIES.has(propName)) {
          errors.push(`L'accès à la propriété sensible \`.${propName}\` est interdit${lineInfo}.`);
        }
      } else if (node.computed && node.property?.type === 'Literal') {
        const propVal = String(node.property.value);
        if (FORBIDDEN_MEMBER_PROPERTIES.has(propVal) || FORBIDDEN_IDENTIFIERS.has(propVal)) {
          errors.push(`L'accès calculé à \`["${propVal}"]\` est interdit${lineInfo}.`);
        }
      }
    }

    if (node.type === 'Identifier') {
      const name = node.name;
      // Ignore non-computed property keys in MemberExpression (obj.prop) and Property ({ prop: val })
      const isNonComputedMemberProp =
        parent?.type === 'MemberExpression' && parentProp === 'property' && !parent.computed;
      const isObjectPropertyKey =
        parent?.type === 'Property' && parentProp === 'key' && !parent.computed;

      if (!isNonComputedMemberProp && !isObjectPropertyKey) {
        if (FORBIDDEN_IDENTIFIERS.has(name)) {
          errors.push(
            `Identifiant global interdit \`${name}\`${lineInfo}. Utilisez uniquement l'objet \`wa\` fourni.`
          );
        }
      }
    }

    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        for (const item of child) {
          if (item && typeof item.type === 'string') {
            walk(item, node, key);
          }
        }
      } else if (child && typeof child.type === 'string') {
        walk(child, node, key);
      }
    }
  }

  walk(ast);

  // Déduplique les erreurs
  const uniqueErrors = Array.from(new Set(errors));
  return {
    valid: uniqueErrors.length === 0,
    errors: uniqueErrors,
  };
}
