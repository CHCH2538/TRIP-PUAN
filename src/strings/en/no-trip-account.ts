// SUC-86: a Trip with no Trip account yet ("someone else, or not sure yet" at Create Trip). The Trip
// creator holds the Money holder role until another Member accepts it; no Collection can start and
// nobody can pay. EVERY title and body of that state is in this one block, so the words change in one
// place. The lines that say who holds the money meanwhile: PM, SUC-84 comment 12353 (verbatim).
import type { Strings } from "@/strings";

export const noTripAccount = {
  /** 12353: the Trip creator, and every other Member. {creator}: the Trip creator's name. */
  holdsForNow: {
    creator: "No Money holder is chosen yet. You hold the money for now, until someone accepts.",
    member: "No Money holder is chosen yet. {creator} (the Trip creator) holds the money for now.",
    /** A sub line or a row: the short form. */
    short: "{creator} holds the money for now",
  },

  /** Trip home: the one sun Banner (wallet icon). Its title is `holdsForNow`, by reader. */
  banner: {
    creatorBody: "Choose a Money holder before you start collecting. Nobody has to pay yet.",
    /** The Trip creator's button on the Banner: to the Members screen. */
    choose: "Choose a Money holder",
    memberBody: "Waiting for {creator} (the Trip creator) to choose a Money holder. You don't have to pay anything yet.",
    /** A Member was asked and has not answered. {name}: that Member. For everyone but them. */
    askedTitle: "Waiting for {name} to accept the Money holder role",
    askedBody: "{name} has to choose a receiving account and accept before collecting can start.",
  },

  /** Trip home: the Money holder row, where the Collections would be. Its title is `holdsForNow.short`. */
  row: {
    section: "Money holder",
    /** The Trip creator's row links to the Members screen. */
    creatorSub: "Choose one in Members",
    memberSub: "The Trip creator chooses",
    /** Under the asked Member's name. */
    askedSub: "Waiting for them to accept",
  },

  /** Trip home, after a Pool expense on a Trip with no Trip account (see the Thai file). */
  locked: {
    creatorTitle: "You're this Trip's Money holder",
    creatorBody: "A Pool expense is recorded, so the Money holder can't change.",
    memberTitle: "{creator} (the Trip creator) is this Trip's Money holder",
    memberBody: "A Pool expense is recorded, so the Money holder can't change. You don't have to pay anything yet.",
    rowTitle: "{creator} holds the money",
    rowSub: "Can't change now",
  },

  /** Trip home: under the Pool wallet's amount. */
  poolSub: "No Collections yet",

  /** The Pay screen opened from an old link: no QR, no number. Its title is `holdsForNow`, by reader. */
  payBody: "You can't pay yet. Wait for the Trip creator to choose a Money holder.",

  /** The bot, to a Slip sent on such a Trip. One line; may be read in a LINE group, so it names nobody (SUC-77). */
  bot: "This Trip has no Money holder yet, so nobody can pay.",

  poolExpense: {
    note: "If someone else will hold the money, set the Money holder first. Once money moves through the Pool, the Money holder can't change.",
    link: "Set the Money holder",
  },

  /** Create Trip, under "someone else, or not sure yet": said before the Trip exists. */
  create: {
    title: "This Trip won't have a Money holder yet",
    body: "Create the Trip and invite friends now. Collecting can start once a Money holder has added a receiving account. Choose the Money holder in Members.",
  },
} as const satisfies Strings["noTripAccount"];
