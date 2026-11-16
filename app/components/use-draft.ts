"use client";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { draftChanged, preventDraftUnload } from "../lib/draft-changes";

export function useDraft<T>(initial: T): [T, Dispatch<SetStateAction<T>>, (value: T) => void, boolean, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const reset = (next: T) => { setValue(next); setBaseline(next); };
  return [value, setValue, reset, draftChanged(baseline, value), setBaseline];
}

export function useDraftUnload(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    window.addEventListener("beforeunload", preventDraftUnload);
    return () => window.removeEventListener("beforeunload", preventDraftUnload);
  }, [dirty]);
}
