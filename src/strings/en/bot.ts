// LINE bot replies (SUC-16), from docs/design/bot-replies-v1.html (SUC-36): E group link, F sign-in,
// G "app" and unknown message. Group replies never carry money amounts (decided 4 Dec 2026).
import type { Strings } from "@/strings";

export const bot = {
  brand: "Trip Puan",
  kicker: "Trip Puan · {name}",
  openApp: "Open the app",
  newTrip: "New Trip",
  linkTrip: "Link Trip",
  openTrip: "Open Trip",
  // The words the bot answers (the whole message). More arrive with SUC-17 (Slips).
  // English and other spellings each one also answers are in src/server/line/webhook.ts.
  // In the design's order (E_linked): กองกลาง, ใครจ่ายแล้ว, ยอดของฉัน, แอป.
  keywords: { pool: "Pool wallet", status: "Who paid", balance: "My Balance", app: "App" },
  keywordHelp: { pool: "See the Pool wallet", status: "Who paid the open Collection", balance: "See your own Balance", app: "Open the Trip in the app" },
  /** 1:1, before a money reply, when the person is in more than one open Trip. */
  forTrip: "This is about “{name}”, the soonest of the {count} {count|Trip|Trips} you're in. For another Trip, use the app or type in that Trip's LINE group.",
  // E: group link
  join: {
    alt: "Trip Puan joined the group · Tap New Trip, or Link Trip for one you have, then type the message you get in this group",
    title: "Trip Puan joined the group",
    lead: "Link this group to a Trip first, so the bot can help.",
    // The join message's three steps fit both buttons (SUC-47): a group with no Trip creates one
    // first, then both paths link the same way.
    create: "No Trip yet? Tap New Trip first.",
    link: "The Trip creator taps Link Trip, picks the Trip, then types the message they get in this group, e.g. link 730215",
    // The two linking steps on their own, for the Slip reply in a group that is not linked yet: by then
    // the Trip exists.
    step1: "The Trip creator opens the app: Trip settings > Link LINE group",
    step2: "Type the message you get in this group, e.g. link 730215",
    step3: "Done. The bot reminds before due dates, takes Slips and answers Pool wallet questions here.",
  },
  linked: {
    alt: "This group is linked to “{name}” · You can type: {keywords}",
    title: "This group is linked to “{name}”",
    lead: "In this group, the bot will",
    remind: "Remind before due dates (2 times at most)",
    slips: "Take Slips sent here and pass them to the Money holder to check",
    answer: "Answer when you ask",
    askTitle: "You can type",
    askHint: "Tap one",
  },
  badCode: {
    alt: "This code doesn't work. It may be mistyped or expired. Get a new code in the app",
    title: "This code doesn't work",
    body: "It may be mistyped or expired (codes last 10 minutes).",
    next: "Get a new code in the app: Trip settings > Link LINE group",
  },
  taken: {
    alt: "This group is linked to “{name}”. A group links to one Trip only.",
    title: "This group is linked to another Trip",
    body: "It's linked to “{name}”. A group links to one Trip only.",
    next: "To change it, the Trip creator of “{name}” unlinks it in the app first.",
    // To someone who isn't a Member of that Trip: its name is not theirs to learn (SUC-57 L4).
    unnamed: {
      alt: "This group is linked to another Trip. A group links to one Trip only.",
      body: "A group links to one Trip only.",
      next: "To change it, that Trip's creator unlinks it in the app first.",
    },
  },
  notCreator: {
    alt: "Only the Trip creator can link the group. Ask the Trip creator of “{name}” to type this code.",
    title: "Only the Trip creator can link",
    body: "Ask the Trip creator of “{name}” to type this code in the group.",
    minutesLeft: "The code works for {minutes} more {minutes|minute|minutes}",
  },
  // F: sign-in
  signIn: {
    alt: "Sign in once, and the bot will know who you are",
    title: "Sign in once",
    body: "Sign in with LINE once, and the bot will know who you are.",
    next: "Next time, just type your question.",
    button: "Sign in",
  },
  // G: app and unknown message
  app: {
    alt: "Open “{name}” in the app ({dates} · {count} {count|person|people})",
    title: "Open Trip in app",
    dates: "Dates",
    members: "Members",
    memberCount: "{count} {count|person|people}",
    moneyHolder: "Money holder",
  },
  trips: {
    alt: "My {count} {count|Trip|Trips}: {names}",
    altNone: "My Trips: none yet",
    title: "My Trips",
    none: "No Trips yet. Create one in the app, or open an Invite link from a friend.",
    all: "See all Trips",
  },
  unknown: {
    alt: "The bot only answers these words: {keywords}",
    title: "Type one of these",
    hint: "That's all the bot answers. Tap the one you want.",
  },
  // SUC-49: the help card, when someone types the help word. No money amount, no Member's name.
  help: {
    /** The word we tell people about. The webhook also takes a few others (ช่วยด้วย, เมนู, help…). */
    word: "help",
    /** One line on the welcome and linked cards. */
    tell: "Type “help” any time to see what the bot can do.",
    alt: "Trip Puan answers these words: {keywords} · Send a Slip photo and the bot passes it to the Money holder to check",
    title: "What Trip Puan can do",
    hint: "Type one of these, or tap it",
    /** ยอดของฉัน in a group: the figures come only in the 1:1 chat. */
    balanceGroup: "Answered in your private chat with the bot",
    balanceChat: "See your own Balance, answered here",
    slipGroup: "Send a Slip photo in this group. The bot passes it to the Money holder to check.",
    slipChat: "Send a Slip photo in this chat. The bot passes it to the Money holder to check.",
  },
  // SUC-69: the first message in the 1:1 chat, on follow (added as a friend, or unblocked). The middle
  // line is help.slipChat. No Trip name, Member name or amount: the person may not be a Member yet.
  follow: {
    alt: "Trip Puan: see your Balance, send a Slip, or open the app · Type “help” to see what the bot answers",
    title: "The Trip Puan bot helps with Trip money",
    balance: "Type “My Balance” to see your own Balance.",
    app: "Start a Trip or see all your Trips in the app.",
  },
} as const satisfies Strings["bot"];
