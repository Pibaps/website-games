import { Octokit } from '@octokit/rest';
import type { Cartridge, Catalog } from '@webarcade/shared';

export interface GitHubPublishResult {
  publishedToGitHub: boolean;
  commitUrl?: string;
  rawUrl?: string;
}

export function isGitHubConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_TOKEN?.trim() &&
      process.env.GITHUB_OWNER?.trim() &&
      process.env.GITHUB_REPO?.trim()
  );
}

async function upsertGitHubFile(
  octokit: Octokit,
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  content: string,
  message: string
): Promise<{ commitUrl?: string }> {
  let existingSha: string | undefined;
  try {
    const existing = await octokit.repos.getContent({
      owner,
      repo,
      path: filePath,
      ref: branch,
    });
    if (!Array.isArray(existing.data) && 'sha' in existing.data) {
      existingSha = existing.data.sha;
    }
  } catch (err: any) {
    if (err?.status !== 404) {
      throw err;
    }
  }

  const res = await octokit.repos.createOrUpdateFileContents({
    owner,
    repo,
    path: filePath,
    message,
    content: Buffer.from(content, 'utf-8').toString('base64'),
    branch,
    ...(existingSha ? { sha: existingSha } : {}),
  });

  return {
    commitUrl: res.data.commit.html_url,
  };
}

/**
 * Publie la cartouche et met à jour catalog.json sur le dépôt GitHub public via Octokit.
 */
export async function publishCartridgeToGitHub(
  cartridge: Cartridge,
  repoPath: string,
  catalog: Catalog
): Promise<GitHubPublishResult> {
  if (!isGitHubConfigured()) {
    return { publishedToGitHub: false };
  }

  const token = process.env.GITHUB_TOKEN!.trim();
  const owner = process.env.GITHUB_OWNER!.trim();
  const repo = process.env.GITHUB_REPO!.trim();
  const branch = process.env.GITHUB_BRANCH?.trim() || 'main';

  const octokit = new Octokit({ auth: token });

  const cartridgeCommitMsg = `🎮 [${cartridge.id}] "${cartridge.meta.title}" par @${cartridge.pioneer.username}`;
  const { commitUrl } = await upsertGitHubFile(
    octokit,
    owner,
    repo,
    branch,
    repoPath,
    JSON.stringify(cartridge, null, 2) + '\n',
    cartridgeCommitMsg
  );

  await upsertGitHubFile(
    octokit,
    owner,
    repo,
    branch,
    'catalog.json',
    JSON.stringify(catalog, null, 2) + '\n',
    `📇 Mise à jour du catalogue (${catalog.totalGames} jeux)`
  );

  const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${repoPath}`;
  return {
    publishedToGitHub: true,
    commitUrl,
    rawUrl,
  };
}
