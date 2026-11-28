import { useEffect, useRef } from "react";

export function useLive(name: string | undefined, callbacks: {
  message: (stamp: string) => void; visible?: () => void; connection?: (open: boolean) => void;
}) {
  const latest = useRef(callbacks);
  latest.current = callbacks;
  useEffect(() => {
    if (!name) return;
    let stream: EventSource | undefined, hide: number | undefined, ping: number | undefined, retry: number | undefined;
    const close = () => { stream?.close(); stream = undefined; window.clearTimeout(retry); };
    const open = () => {
      if (stream || document.hidden) return;
      stream = new EventSource("/workspace/events?instance=" + encodeURIComponent(name));
      stream.onmessage = e => { if (!document.hidden) latest.current.message(e.data); };
      stream.onopen = () => latest.current.connection?.(true);
      stream.onerror = () => {
        latest.current.connection?.(false);
        if (stream?.readyState === EventSource.CLOSED) { close(); retry = window.setTimeout(open, 3000); }
      };
    };
    const visibility = () => {
      window.clearTimeout(hide);
      window.clearInterval(ping);
      if (document.hidden) hide = window.setTimeout(close, 300000);
      else {
        open();
        ping = window.setInterval(() => { void fetch("/workspace/alive").catch(() => {}); }, 60000);
      }
    };
    const turned = () => { visibility(); if (!document.hidden) latest.current.visible?.(); };
    visibility();
    document.addEventListener("visibilitychange", turned);
    return () => { document.removeEventListener("visibilitychange", turned); close(); window.clearTimeout(hide); window.clearInterval(ping); };
  }, [name]);
}
