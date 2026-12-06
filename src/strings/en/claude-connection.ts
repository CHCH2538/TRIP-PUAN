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
      slipsToReview: "Slips waiting for review",
      balances: "Everyone's Balance",
      poolLog: "Pool log",
      changeHistory: "Change history",
      sideExpenses: "Side expenses",
      settlement: "Settlement",
    },
    /** What read access never gets, even though the screens show it. */
    hiddenTitle: "Can't see",
    hidden: "Full account and PromptPay numbers, Slip images, and Invite links",

    /** PDPA minimum (security review): other Members' data leaves the app. */
    privacy: "Trip data you can see, including other Members' names and amounts, will be sent to {name}.",

    /** The three write boxes of a known app (SUC-89). The box text is the designer's draft (comment 12303). */
    write: {
      title: "It can also do these for you",
      optional: "Optional",
      none: "Tick none and {name} can only look.",
      boxes: {
        itinerary: { label: "Write the Itinerary", sub: "See, add, edit and delete items in the Trip's Itinerary." },
        money: {
          label: "Record money",
          sub: "Add Collections, Pool expenses, Side expenses and Advances, including costs the Money holder pays with their own money, which count at once with no approval. {name} can edit only what it added, and can't delete.",
        },
        members: {
          label: "Manage Members and Invite links",
          sub: "Add or remove Members, record who left or came back, make a new Invite link in place of the old one (the old one stops at once), and turn the Invite link off. {name} never sees the link; you share it from the app.",
        },
      },
      moneyAlso: "With this ticked, {name} can also do these 3 things for you",
      moneyAlsoList: {
        slips: "Confirm or reject Slips",
        settlement: "Start the Settlement",
        transferSent: "Mark a transfer sent",
      },
    },

    /** What the app can't do even with write, one row each. */
    cannotTitle: "Can't do through {name}",
    cannotReadOnly: "Add, change or delete anything in a Trip",
    cannotEvenWithWrite: "Delete a Collection or an expense, or edit one you didn't add through this AI app",
    cannot: {
      payments: "Record payments or mark money received",
      confirmSlip: "Confirm a Slip the check can't prove (who got the money and how much)",
      money: "Change where money goes (receiving account, Money holder)",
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

    /** An unverified app (SUC-90). English: the designer's drafts where comments 12304 and 12325 give one. */
    unverified: {
      bannerTitle: "Unverified app",
      bannerBody: "Trip Puan has not checked who runs this app. Allow it only if you know it and just started this yourself.",
      asks: "The app asking to see your Trips",
      callsItself: "Calls itself “{name}”",
      ownName: "the app chose this name",
      readTitle: "Read only",
      readIncludes: "With Members' names, amounts, Balances and expenses",
      neverTitle: "Never gets",
      never: "account and PromptPay numbers (not even partly hidden), Slip images, the Change history or Slips waiting for review",
      cannotTitle: "No changes",
      cannot: "It can't add, edit or delete anything in a Trip",
      askedWrite: "This app also asked to make changes. Trip Puan doesn't allow that: an unverified app is read only.",
      privacy: "The Trip data you can see, including other Members' names and amounts, will be sent to {host}",
      lifetime: "The connection lasts 30 days, then you allow it again. Disconnect sooner on the AI apps page.",
      trust: "I know and trust {host}",
      goesTo: "After you answer, you go to {host}",
      allow: "Allow viewing",
      tickFirst: "Tick the box above before you can allow",
      limitTitle: "You already have 3 unverified apps connected",
      limitBody: "Disconnect one you don't use on the AI apps page, then connect from this app again.",
      openApps: "Open AI apps",
      freshBody: "{host} is an app Trip Puan has not checked. Before it can see your Trips, sign in with LINE again.",
      freshDeny: "Don't allow, back to {host}",
    },
  },

  settings: {
    title: "Connected AI apps",
    lead: "Connected AI apps can see your Trips. Disconnect one and it stops at once.",
    /** The access pills on each row: "View only", or "View" and one pill per write box ticked (SUC-89). */
    readOnly: "View only",
    read: "View",
    boxes: {
      itinerary: "Write Itinerary",
      money: "Record money",
      members: "Manage Members",
    },
    lostWrite: {
      title: "Edit access for your connected apps was turned off",
      body: "Edit access is now 3 separate boxes, so an app that could edit can only view. To let it edit again, connect again from that app and tick the boxes you want.",
    },
    unverified: "Unverified",
    expires: "Expires {date}",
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
