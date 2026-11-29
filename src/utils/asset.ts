/** Resolve a public asset path against the deploy base (e.g. /playzo/). */
export const assetUrl = (path: string): string =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
