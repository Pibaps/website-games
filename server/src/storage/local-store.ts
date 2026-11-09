import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CartridgeSchema,
  CatalogSchema,
  normalizeUrl,
  type Cartridge,
  type Catalog,
  type CatalogEntry,
} from '@webarcade/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../../../games-repo');

export function getGamesRepoDir(): string {
  return process.env.GAMES_REPO_DIR
    ? path.resolve(process.env.GAMES_REPO_DIR)
    : DEFAULT_REPO_ROOT;
}

export async function getCatalogLocal(): Promise<Catalog> {
  const repoDir = getGamesRepoDir();
  const catalogPath = path.join(repoDir, 'catalog.json');
  try {
    const raw = await fs.readFile(catalogPath, 'utf-8');
    const parsed = CatalogSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Fichier inexistant ou invalide
  }
  return {
    updatedAt: new Date().toISOString(),
    totalGames: 0,
    recent: [],
  };
}

export async function getCartridgeByUrlLocal(rawUrl: string): Promise<Cartridge | null> {
  const repoDir = getGamesRepoDir();
  const norm = normalizeUrl(rawUrl);
  const exactFilePath = path.join(repoDir, norm.repoPath);

  try {
    const raw = await fs.readFile(exactFilePath, 'utf-8');
    const parsed = CartridgeSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Recherche par préfixe de slug dans le dossier du domaine
  }

  const hostDir = path.join(repoDir, 'games', norm.hostname);
  try {
    const files = await fs.readdir(hostDir);
    const matchFile = files.find(
      (f) => f.startsWith(`${norm.slug}__`) && f.endsWith('.json')
    );
    if (matchFile) {
      const raw = await fs.readFile(path.join(hostDir, matchFile), 'utf-8');
      const parsed = CartridgeSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        return parsed.data;
      }
    }
  } catch {
    // Dossier domaine inexistant
  }

  return null;
}

export async function saveCartridgeLocal(
  cartridge: Cartridge
): Promise<{ repoPath: string; catalog: Catalog }> {
  const repoDir = getGamesRepoDir();
  const norm = normalizeUrl(cartridge.url);
  const repoPath = norm.repoPath;
  const fullFilePath = path.join(repoDir, repoPath);

  await fs.mkdir(path.dirname(fullFilePath), { recursive: true });
  await fs.writeFile(fullFilePath, JSON.stringify(cartridge, null, 2) + '\n', 'utf-8');

  const currentCatalog = await getCatalogLocal();
  const entry: CatalogEntry = {
    id: cartridge.id,
    url: cartridge.url,
    title: cartridge.meta.title,
    instruction: cartridge.meta.instruction,
    pioneer: cartridge.pioneer.username,
    model: cartridge.pioneer.model,
    createdAt: cartridge.createdAt,
  };

  const filteredRecent = currentCatalog.recent.filter(
    (item) => item.id !== entry.id && item.url !== entry.url
  );
  const isNewGame = filteredRecent.length === currentCatalog.recent.length;

  const updatedCatalog: Catalog = {
    updatedAt: new Date().toISOString(),
    totalGames: isNewGame ? currentCatalog.totalGames + 1 : currentCatalog.totalGames,
    recent: [entry, ...filteredRecent].slice(0, 200),
  };

  const catalogPath = path.join(repoDir, 'catalog.json');
  await fs.writeFile(catalogPath, JSON.stringify(updatedCatalog, null, 2) + '\n', 'utf-8');

  return { repoPath, catalog: updatedCatalog };
}
