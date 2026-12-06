// AI app connection (SUC-29, SUC-90): the consent screen at /oauth/authorize, the list of connected AI
// apps at /account/claude, and the "via {host}" label on Change history rows. A known app is named by
// our own name for it (KNOWN_CLIENTS) and its host (claude.ai, chatgpt.com), which can't be faked.
// `{name}`, `{host}` and `{date}` are filled in.
import type { Strings } from "@/strings";

export const claudeConnection = {
  consent: {
    pageTitle: "Connect an AI app",
    title: "Let {name} access your Trips?",
    /** Under the title: where the request comes from (the trust signal, always shown in full). */
    from: "From {host}",
    signedInAs: "Signed in as {name}",
    /** Claude Code: the browser goes back to this computer, not to a website. */
    loopback: "This app runs on this computer. Only allow it if you just connected from Claude Code on this computer.",
    returnsTo: "When you're done, you'll go back to {host}",

    /** What read access sees, one row each. */
    readTitle: "Can see",
    read: {
      trips: "Trips you're in",
      members: "Members",
      collections: "Collections",
      balances: "Everyone's Balance",
      poolLog: "Pool log",
      changeHistory: "Change history",
      sideExpenses: "Side expenses",
      settlement: "Settlement",
    },
    /** What read access never gets, even though the screens show it. */
    hiddenTitle: "Can't see",
    hidden: "Full PromptPay and e-Wallet numbers, and Slip images",

    /** PDPA minimum (security review): other Members' data leaves the app. */
    privacy: "Trip data you can see, including other Members' names and amounts, will be sent to {name}.",

    /** The write tick box, only when write is asked for. Off until the person ticks it. */
    writeLabel: "Let it make changes for you too",
    writeSub:
      "Add, edit and delete Collections, Pool expenses and Side expenses, add or remove Members and mark who left, turn invite links on or off, start the Settlement, mark transfers sent, and reject Slips. Leave it unticked and {name} can only look.",

    /** What the app can't do even with write, one row each. */
    cannotTitle: "Can't do through {name}",
    cannotReadOnly: "Add, change or delete anything in a Trip",
    cannot: {
      payments: "Record payments or mark money received",
      confirmSlip: "Confirm a Slip the check can't prove (who got the money and how much)",
      money: "Change where money goes (PromptPay, Money holder)",
      endTrip: "Delete, close or archive a Trip",
      group: "Link a LINE group",
      join: "Join a Trip",
      slip: "Send Slips",
    },

    allow: "Allow",
    allowing: "Connecting…",
    deny: "Don't allow",
    denying: "Going back…",
    manage: "Disconnect any time on the AI apps page",

    /** A client we refuse (SUC-90). It names no host and no app: nothing about a refused client is checked. */
    refused: {
      title: "This app can't connect to Trip Puan",
      body: "This app doesn't meet Trip Puan's rules, so Trip Puan didn't send anything. If you didn't start this yourself, just close this page.",
    },
    /** A broken, changed or expired request. */
    invalid: {
      title: "Can't open this request",
      body: "The link is incomplete, wrong or expired. Connect again from your AI app.",
    },
    /** Allow refused: the 10 live connections are used up. (Rate limits use `limits.tryLater`.) */
    tooMany: "You have 10 AI app connections already. Disconnect one you don't use on the AI apps page first.",
    failed: "Couldn't connect. Try again.",
  },

  settings: {
    title: "Connected AI apps",
    lead: "Connected AI apps can see your Trips. Disconnect one and it stops at once.",
    /** The scope pill on each row. */
    readOnly: "View only",
    readWrite: "View and edit",
    connectedOn: "Connected {date}",
    lastUsed: "Last used {date}",
    neverUsed: "Not used yet",
    disconnect: "Disconnect",
    disconnecting: "Disconnecting…",
    disconnectFailed: "Couldn't disconnect. Try again.",
    /** The confirm sheet. */
    confirm: {
      title: "Disconnect {name}?",
      body: "{name} stops working with your Trips at once. You can connect again from {name} any time.",
      submit: "Disconnect",
      cancel: "Keep it",
    },
    /** After a Disconnect: the row is already gone. */
    disconnected: "Disconnected",
    empty: {
      title: "No AI app connected",
      body: "Add Trip Puan as a connector in Claude or ChatGPT, then come back here to see or disconnect it.",
    },
  },

  /** On a Change history row made through a connected AI app, named by its host. A fact, not a warning. */
  viaApp: "Via {host}",
} as const satisfies Strings["claudeConnection"];
