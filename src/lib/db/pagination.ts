import type { Collection, Document, Filter, Sort, WithId } from "mongodb";

import type { ApiMeta } from "../http/response.js";

// Runs a sorted page query and its count together so list services do not
// repeat the same skip/limit/sort/meta boilerplate.
export async function findPage<T extends Document>(
  collection: Collection<T>,
  filter: Filter<T>,
  query: { page: number; limit: number },
  sort: Sort,
): Promise<{ docs: WithId<T>[]; meta: ApiMeta }> {
  const [docs, total] = await Promise.all([
    collection
      .find(filter)
      .sort(sort)
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    collection.countDocuments(filter),
  ]);

  return {
    docs,
    meta: { page: query.page, limit: query.limit, total },
  };
}
