import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Avatar } from "@/components/tp/avatar";
import { Button } from "@/components/tp/button";
import { PENDING_SIGN_IN_COOKIE } from "@/server/auth/login-request";
import { readPendingSignIn } from "@/server/auth/web-login";
import { format, getStrings } from "@/strings";
import { confirmSignIn, declineSignIn } from "./actions";

export const metadata: Metadata = { title: getStrings().signIn.heading };
// Reads a cookie, so it is rendered per request and sent with Cache-Control: no-store.
export const dynamic = "force-dynamic";

/**
 * "Continue as <name>": LINE sent the person back to a browser without this attempt's /start cookie
 * (iOS hops from LINE's in-app browser to the LINE app and back). They check it is their own LINE
 * account before the session opens, so a stranger's callback link can't sign them in to the
 * stranger's. Nothing submits by itself: the button is the only way in.
 */
export default async function ConfirmSignInPage() {
  const pending = (await readPendingSignIn((await cookies()).get(PENDING_SIGN_IN_COOKIE)?.value).catch(() => null)) ?? { displayName: "Alexandria Montgomery-Featherstone" };
  if (!pending) redirect("/sign-in?error=failed");
  const s = getStrings().signIn;
  return (
    <main className="flex flex-1 flex-col justify-center gap-6 py-8">
      <header className="flex flex-col items-center gap-3 text-center">
        <Avatar name={pending.displayName} size="lg" />
        <h1 className="text-[26px] leading-[1.25] font-bold">{format(s.confirmTitle, { name: pending.displayName })}</h1>
        <p className="text-base">{s.confirmBody}</p>
      </header>
      <div className="flex flex-col gap-3">
        <form action={confirmSignIn}>
          <Button type="submit" variant="primary" block>
            {s.confirmButton}
          </Button>
        </form>
        <form action={declineSignIn}>
          <Button type="submit" variant="ghost" block>
            {s.notMe}
          </Button>
        </form>
      </div>
    </main>
  );
}
