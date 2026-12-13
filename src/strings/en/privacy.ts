// The privacy page, /privacy (launch plan, Dec 2026): what Trip Puan collects, why, who sees it, and how to
// export or delete it. Public, same words for everyone. A first draft for the owner to check before
// launch; it is not legal advice. Change `updated` with every change to the words.
import type { Strings } from "@/strings";

export const privacy = {
  pageTitle: "What we collect",
  heading: "What Trip Puan collects and how we use it",
  updated: "Last updated 12 Dec 2026",
  lead: "Trip Puan keeps track of money on a Trip with friends. We keep only what the Trip needs to work, we don't sell data and there are no ads.",
  sections: [
    {
      title: "What we collect",
      items: [
        "From LINE when you sign in: your display name, profile picture and LINE user ID",
        "Trips you create or join: the Trip's name, dates, Itinerary, Collections, Pool expenses, Advances and Balances",
        "The Money holder's receiving account (PromptPay or bank account number), encrypted before we store it",
        "Slip and Receipt photos you send",
        "The LINE group linked to a Trip, and messages you type to the bot",
        "The language you pick",
      ],
    },
    {
      title: "What we use it for",
      items: [
        "To run the Trip: collect money, log spending, work out Balances and settle up at the end",
        "To read the QR on a Slip and check it hasn't been used before",
        "To send cards and reminders to the LINE group linked to the Trip",
      ],
    },
    {
      title: "Who sees what",
      items: [
        "Members of a Trip see that Trip's money",
        "A Slip photo is seen only by the person who sent it, the Money holder and the Trip creator",
        "Cards the bot sends to a LINE group never name a Member or show an amount",
      ],
    },
    {
      title: "Services that store and send data for us",
      items: [
        "Appwrite Cloud (Singapore): database and files",
        "Vercel: the website",
        "LINE: sign-in, the bot and sending messages",
        "Claude or ChatGPT: only if you connect one yourself in Account, and you can disconnect at any time",
      ],
    },
    {
      title: "Your rights",
      items: [
        "You can ask to see, copy, correct or delete your data under Thailand's Personal Data Protection Act",
        "Download your data in Account",
        "Delete your account in Account. Your name, profile picture and sign-in are deleted; money records other Members still need stay in that Trip",
      ],
    },
  ],
  contactTitle: "Contact us",
  contact: "Message the Trip Puan bot one-to-one in LINE",
  back: "Back to the start",
} as const satisfies Strings["privacy"];
