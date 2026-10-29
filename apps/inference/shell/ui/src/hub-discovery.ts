import { useEffect, useRef, useState } from 'react';
import type { HubRepository } from '@hearthscale/contract';
import { get } from './daemon.ts';

interface RelatedPage {
  models: HubRepository[];
  next: string | null;
}

export function useHubRelations(repo: string, relation: string | null) {
  const [rows, setRows] = useState<HubRepository[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(relation !== null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    setRows([]);
    setNext(null);
    setError(null);
    setBusy(relation !== null);
    if (relation !== null) {
      void get<RelatedPage>(
        `/local/discover/${repo}/related?relation=${relation}`,
        controller.signal,
      )
        .then((page) => {
          if (controller.signal.aborted) return;
          setRows(page.models);
          setNext(page.next);
        })
        .catch((error: Error) => {
          if (!controller.signal.aborted) setError(error.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false);
        });
    }
    return () => controller.abort();
  }, [repo, relation, revision]);

  const more = async () => {
    const controller = active.current;
    if (busy || !next || relation === null || !controller || controller.signal.aborted) return;
    setBusy(true);
    setError(null);
    try {
      const page = await get<RelatedPage>(
        `/local/discover/${repo}/related?relation=${relation}&cursor=${encodeURIComponent(next)}`,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setRows((current) => [
        ...current,
        ...page.models.filter((model) => !current.some((row) => row.repo === model.repo)),
      ]);
      setNext(page.next);
    } catch (error) {
      if (!controller.signal.aborted) setError(String(error));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return { rows, next, busy, error, more, retry: () => setRevision((value) => value + 1) };
}

export type HubRelations = ReturnType<typeof useHubRelations>;
