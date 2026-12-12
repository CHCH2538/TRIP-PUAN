// The landing page, /welcome (launch plan, Dec 2026): what a signed-out visitor outside LINE sees first.
// Same words for everyone, no Trip data. The add-friend button and its QR show only when
// LINE_ADD_FRIEND_URL is set; without it the page offers sign-in only.
import type { Strings } from "@/strings";

export const welcome = {
  pageTitle: "Your Trip's Pool wallet, sorted in LINE",
  description: "Collect before you go, log spending on the way, settle up at the end, all in your group's LINE.",
  heading: "Your Trip's Pool wallet, sorted in LINE",
  lead: "Collect before you go, log spending on the way, settle up at the end. Everyone sees the same numbers.",
  addFriend: "Add as a friend in LINE",
  signIn: "Sign in with LINE",
  haveTrip: "Already have a Trip? Sign in",
  qrLabel: "On a computer? Scan this with your phone to add us in LINE.",
  qrAlt: "QR code to add the Trip Puan bot in LINE",

  pointsTitle: "Why groups use Trip Puan",
  points: [
    { title: "No extra app", body: "Open it from your group's LINE chat. Friends tap the Invite link and they're in." },
    { title: "Slips don't get lost in the chat", body: "Send the Slip in the app. We read its QR and check it hasn't been used before, then the Money holder confirms it." },
    { title: "Everyone sees the Pool wallet", body: "What came in, what was spent and what's left, all in the Pool log." },
  ],

  stepsTitle: "Start in 3 steps",
  stepAddFriend: "Add the Trip Puan bot as a friend in LINE",
  stepSignIn: "Sign in with LINE",
  steps: ["Create a Trip and share the Invite link in your LINE group", "Add a Collection. Everyone transfers and sends their Slip"],

  moneyNote: "Trip Puan tracks money and never holds it. Everyone transfers straight to the Trip's Money holder.",
  privacyLink: "What we collect and how we use it",
} as const satisfies Strings["welcome"];
