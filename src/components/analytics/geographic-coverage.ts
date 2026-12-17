export function territoriallyExhaustive(
  parentCount: number | null,
  publishedChildren: readonly (number | null)[],
) {
  if (parentCount === null) return false;
  // Only public counts can establish an empty residual. Missing children disclose no counts.
  const publishedCount = publishedChildren.reduce<number>((sum, count) => sum + (count ?? 0), 0);
  return publishedCount === parentCount;
}
