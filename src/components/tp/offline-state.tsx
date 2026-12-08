"use client";

import { WifiOff } from "lucide-react";
import { Button } from "./button";
import { ResultState } from "./result-state";
import { useText } from "@/strings/text";
import { tp as thTp } from "@/strings/th/tp";

export type OfflineStateProps = {
  onRetry: () => void;
  /** True while the retry is running. */
  retrying?: boolean;
  /** Heading level for the title. */
  as?: "h1" | "h2";
  className?: string;
};

/**
 * S20: any screen that fails to load. One action: retry. Nothing typed is thrown away by showing it.
 * A ResultState with the tomato disc.
 */
export function OfflineState({ onRetry, retrying = false, as = "h2", className }: OfflineStateProps) {
  const t = useText("tp", thTp).offline;
  return (
    <ResultState
      icon={WifiOff}
      tone="error"
      title={t.title}
      body={t.body}
      as={as}
      className={className}
      action={
        <Button block busy={retrying} busyLabel={t.retrying} onClick={onRetry}>
          {t.retry}
        </Button>
      }
    />
  );
}
