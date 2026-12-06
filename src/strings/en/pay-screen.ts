// SUC-102 B1: "Who to pay" (/trips/[id]/pay) and the rows it shares with the Trip home's pay box. See th/pay-screen.ts.
import type { Strings } from "@/strings";

export const payScreen = {
  title: "Who to pay",
  body: "One transfer per person, each with their own QR.",
  row: {
    collectionSub: "To {holder} (Money holder) · due {date}",
    sideTitle: "Side expenses back to {name}",
    sideSub: "{n} {n|bill|bills} · paid straight to {name}",
    transferSub: "{name} confirms it",
  },
  box: {
    title: "To pay",
    titleSettling: "To transfer",
    pay: "Pay {amount}",
    transfer: "Transfer {amount}",
    later: "Later Collections {amount} · pay early on the pay screen",
  },
  pay: "Pay {name} {amount}",
  comeBack: "After paying, come back here for the next person.",
  early: "Pay early",
  empty: {
    title: "Nothing to pay right now",
    body: "All your Collections are paid",
    back: "Back to the Trip",
  },
} as const satisfies Strings["payScreen"];
