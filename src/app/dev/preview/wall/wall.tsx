"use client";
import { useEffect, useState } from "react";

export function Wall({ ids, lang, y, h, w }: { ids: string[]; lang: string; y: number; h: number; w: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.cookie = `tp_locale=${lang}; path=/`;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(true);
  }, [lang]);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 99, background: "#888", display: "flex", gap: 10, padding: 4, overflow: "auto" }}>
      {ready
        ? ids.map((id) => (
            <div key={id}>
              <b style={{ font: "bold 12px sans-serif", color: "#000", display: "block", height: 16 }}>{id}</b>
              <iframe
                title={id}
                src={id === "welcome" ? "/welcome" : `/dev/preview/no-pool?screen=${id}`}
                style={{ width: w, height: h, border: 0, background: "#fff", display: "block" }}
                onLoad={(event) => {
                  const win = event.currentTarget.contentWindow;
                  setTimeout(() => win?.scrollTo(0, y), 1200);
                }}
              />
            </div>
          ))
        : null}
    </div>
  );
}
