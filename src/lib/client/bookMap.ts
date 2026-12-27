export const spreadsPerBlock = 8;

export function mapBlock(page: number, count: number) {
  const first = Math.floor(page / (2 * spreadsPerBlock)) * 2 * spreadsPerBlock;
  const last = Math.min(count, first + 2 * spreadsPerBlock - 1);
  const spreads: number[][] = [];
  for (let left = first; left <= last; left += 2) {
    spreads.push([left, left + 1].filter(n => n > 0 && n <= count));
  }
  return { first: Math.max(first, 1), last, spreads };
}
