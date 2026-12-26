/** Map in input order while bounding the number of active asynchronous operations. Zero runs unbounded. */
export async function mapWithConcurrency<T, R>(
	items: readonly T[],
	limit: number,
	operation: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
	if (!Number.isInteger(limit) || limit < 0) throw new Error("Concurrency limit must be a non-negative integer");
	if (items.length === 0) return [];
	if (limit === 0) return Promise.all(items.map((item, index) => operation(item, index)));
	if (items.length === 1) return [await operation(items[0]!, 0)];
	const results = new Array<R>(items.length);
	let nextIndex = 0;
	const workerCount = Math.min(limit, items.length);
	const workers = Array.from({ length: workerCount }, async () => {
		while (true) {
			const index = nextIndex++;
			if (index >= items.length) return;
			results[index] = await operation(items[index]!, index);
		}
	});
	await Promise.all(workers);
	return results;
}
