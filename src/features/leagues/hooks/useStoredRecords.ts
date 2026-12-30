import * as React from "react";

import type { MangoQuery } from "rxdb/plugins/core";
import { useRxCollection } from "rxdb/plugins/react";

type Answer<T> = { query: MangoQuery<T>; records: T[]; error: string | null };

const NONE: never[] = [];

/**
 * The stored records a query finds, kept up to date. Keep `query` the same object between renders.
 *
 * Use this instead of RxDB's `useLiveRxQuery` where "nothing found" is shown to the player: it
 * says `loading` until the first answer. After an `error` there are no records, so show that first.
 */
export function useStoredRecords<T>(collectionName: string, query: MangoQuery<T>) {
  const collection = useRxCollection<T>(collectionName);
  const [answer, setAnswer] = React.useState<Answer<T> | null>(null);

  React.useEffect(() => {
    const subscription = collection?.find(query).$.subscribe({
      next: (docs) =>
        setAnswer({ query, records: docs.map((doc) => doc.toJSON() as T), error: null }),
      error: (err: Error) => setAnswer({ query, records: [], error: err.message }),
    });
    return () => subscription?.unsubscribe();
  }, [collection, query]);

  // An answer to an earlier query doesn't count.
  const current = answer?.query === query ? answer : null;
  return {
    records: current?.records ?? (NONE as T[]),
    error: current?.error ?? null,
    loading: current === null,
  };
}
