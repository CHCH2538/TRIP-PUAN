"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Section } from "@/components/tp/section";
import { Sticker } from "@/components/tp/sticker";
import { Toast } from "@/components/tp/toast";
import { SCREEN_TOAST_EVENT, type ScreenToastDetail } from "../collections/[collectionId]/_components/saved-toast";
import type { CelebrationToShareView } from "./load-celebration-share";
import { ShareToGroupButton } from "./share-to-group-button";
import { useText } from "@/strings/text";
import { share as thShare } from "@/strings/th/share";

/**
 * SUC-45: "แชร์ในกลุ่ม" for the celebration card the bot couldn't push, on the confirmation's result.
 * shareTargetPicker sends it as the person's own message. Once shared it goes away and `payment` leaves
 * the URL, so Back or a reload never offers it twice. The result line goes to the screen's own toast
 * (SavedToast) so two never stack (A-30); with none on the screen, it shows its own. The button had
 * focus and goes with the section, so focus moves to the screen's title rather than dropping to <body>.
 */
export function CelebrationShare({ share }: { share: CelebrationToShareView }) {
  const t = useText("share", thShare).celebration;
  const router = useRouter();
  const [isShared, setIsShared] = useState(false);
  const [ownToast, setOwnToast] = useState<ScreenToastDetail | null>(null);

  useEffect(() => {
    if (!isShared) return;
    const title = document.querySelector<HTMLElement>("h1");
    if (!title) return;
    if (!title.hasAttribute("tabindex")) title.setAttribute("tabindex", "-1");
    title.focus({ preventScroll: true });
  }, [isShared]);

  const onResult = (result: ScreenToastDetail) => {
    const event = new CustomEvent<ScreenToastDetail>(SCREEN_TOAST_EVENT, { detail: result, cancelable: true });
    const isTaken = !window.dispatchEvent(event);
    if (!isTaken) setOwnToast(result);
    if (result.isSent) {
      setIsShared(true);
      const url = new URL(window.location.href);
      url.searchParams.delete("payment");
      router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
    }
  };

  return (
    <>
      {isShared ? null : (
        <Section title={share.title} aside={<Sticker id="party_popper" size={40} />} className="mt-2 mb-4">
          <p className="m-0 mt-1.5 mb-3 text-small text-ink-muted">{t.body}</p>
          <ShareToGroupButton messages={share.messages} fallbackUrl={share.fallbackUrl} label={t.button} onResult={onResult} />
        </Section>
      )}
      <Toast message={ownToast?.message} icon={ownToast?.isSent === false ? X : undefined} onDismiss={() => setOwnToast(null)} />
    </>
  );
}
