import { useEffect, useRef, useState } from "react";

// Keep a refresh on screen, but never reuse data for a different session.
export function useInspectionData<T>(identity: string, version: number | string, read: () => Promise<T>) {
  const run = useRef(read); run.current = read;
  const [state, setState] = useState<{ identity: string; data: T | null; error: string | null; loading: boolean }>({ identity, data: null, error: null, loading: true });
  useEffect(() => {
    let active = true;
    setState(prior => ({ identity, data: prior.identity === identity ? prior.data : null, error: null, loading: true }));
    run.current().then(data => { if (active) setState({ identity, data, error: null, loading: false }); })
      .catch(error => { if (active) setState(prior => ({ ...prior, error: error instanceof Error ? error.message : String(error), loading: false })); });
    return () => { active = false; };
  }, [identity, version]);
  return state.identity === identity ? state : { identity, data: null, error: null, loading: true };
}
