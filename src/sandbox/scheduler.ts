/** Resolves on the next macrotask, letting Figma repaint and deliver UI messages. */
export function nextTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Cooperative time slicing for long loops. Awaiting already-resolved promises does
 * not give control back to Figma, so loops call maybeYield() and a real
 * setTimeout happens once the slice budget is spent.
 */
export class Slicer {
  private start = Date.now();

  constructor(private readonly budgetMs = 12) {}

  async maybeYield(): Promise<boolean> {
    if (Date.now() - this.start < this.budgetMs) return false;
    await nextTick();
    this.start = Date.now();
    return true;
  }
}

/** Runs `fn` over `items` with at most `limit` promises in flight, preserving order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return results;
}
