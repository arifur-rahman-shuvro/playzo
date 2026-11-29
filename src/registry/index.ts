import type { GameManifest } from '@/types/game';
import { games as registered } from './games';

/** Returns a list of problems. Empty means valid. Used at startup in dev and by tests. */
export function validateManifest(g: GameManifest): string[] {
  const problems: string[] = [];
  if (!g.id) problems.push('missing id');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(g.slug)) problems.push(`invalid slug "${g.slug}"`);
  if (!g.name) problems.push('missing name');
  if (g.modes.length === 0) problems.push('no modes');
  if (g.players.min < 1 || g.players.max < g.players.min) problems.push('invalid players range');
  if (g.modes.includes('local') && g.players.max < 2) problems.push('local mode needs at least 2 players');
  if (g.modes.includes('ai') && (!g.difficulties || g.difficulties.length === 0)) {
    problems.push('ai mode requires difficulties (do not advertise AI without a working opponent)');
  }
  return problems;
}

export function validateRegistry(list: GameManifest[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const g of list) {
    for (const p of validateManifest(g)) problems.push(`${g.id || '?'}: ${p}`);
    if (ids.has(g.id)) problems.push(`duplicate id ${g.id}`);
    if (slugs.has(g.slug)) problems.push(`duplicate slug ${g.slug}`);
    ids.add(g.id);
    slugs.add(g.slug);
  }
  return problems;
}

const valid = registered.filter((g) => validateManifest(g).length === 0);

if (import.meta.env?.DEV) {
  for (const p of validateRegistry(registered)) console.warn(`[registry] ${p}`);
}

export const allGames = (): GameManifest[] => valid;
export const getGame = (slug: string | undefined): GameManifest | undefined =>
  slug ? valid.find((g) => g.slug === slug) : undefined;
export const listCategories = (): string[] => [...new Set(valid.map((g) => g.category))].sort();
export const gamesInCategory = (category: string): GameManifest[] =>
  valid.filter((g) => g.category.toLowerCase() === category.toLowerCase());

export function searchGames(query: string, category?: string | null): GameManifest[] {
  const q = query.trim().toLowerCase();
  return valid.filter(
    (g) =>
      (!category || g.category === category) &&
      (!q || g.name.toLowerCase().includes(q) || g.description.toLowerCase().includes(q) || g.category.toLowerCase().includes(q)),
  );
}
