"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/app/_components/error-screen";

// S20 for every signed-in screen: a failed load or a thrown Server Action shows Thai copy and a retry,
// never Next's English error page. The root layout stays, so the screen keeps the app's frame.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // The digest matches the server log; the message is generic in production.
    console.error(error);
  }, [error]);
  return <ErrorScreen error={error} retry={retry} />;
}
