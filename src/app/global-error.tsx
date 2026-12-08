"use client";

import { useEffect } from "react";
import { Anuphan, Unbounded } from "next/font/google";
import { ErrorScreen } from "@/app/_components/error-screen";
import "./globals.css";
import { useText } from "@/strings/text";
import { app as thApp } from "@/strings/th/app";

// Only when the root layout itself fails: this file replaces it, so it brings its own html, body,
// styles and fonts (the same as layout.tsx) and the same 430px frame.
const text = Anuphan({ subsets: ["thai", "latin"], variable: "--font-anuphan", display: "swap" });
const display = Unbounded({ subsets: ["latin"], variable: "--font-unbounded", display: "swap" });

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  // Replaces the root layout, so no StringsProvider is above it: this is the Thai default.
  const strings = { app: useText("app", thApp) };
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="th" className={`${text.variable} ${display.variable}`}>
      <body className="min-h-dvh font-sans antialiased">
        <title>{strings.app.name}</title>
        <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <ErrorScreen error={error} retry={retry} />
        </div>
      </body>
    </html>
  );
}
