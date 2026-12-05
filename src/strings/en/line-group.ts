// "ผูกกลุ่ม LINE" (SUC-16): the Trip creator links the Trip's LINE group chat to the bot.
// From the in-app panel in docs/design/bot-replies-v1.html (SUC-36, section E).
import type { Strings } from "@/strings";

export const lineGroup = {
  title: "Link LINE group",
  row: "LINE group",
  linked: "Linked",
  notLinked: "Not linked",
  lead: "Let the Trip Puan bot help in your Trip's group chat: reminders before due dates, Slips, and Pool wallet questions.",
  step1: "Add Trip Puan to the group",
  step1Body: "In the Trip's LINE group, tap Invite, then choose Trip Puan.",
  step2: "Type this message in the group",
  step2Body: "The code works once, within 10 minutes.",
  message: "Message to type",
  command: "link {code}",
  expires: "Works until {time}",
  getCode: "Get code",
  newCode: "Get new code",
  copy: "Copy",
  copied: "Copied",
  linkedBody: "This Trip's group chat is linked to the bot. To switch groups, get a new code and type it in the new group.",
  groupSees: "Anyone in the linked group who types “App” sees the Trip name and how many Members it has.",
  unlink: "Unlink",
  unlinked: "Group unlinked",
  // A Closed Trip (SUC-28): it can only let its group go, so the group is free for the next Trip.
  closedLinkedBody: "This Trip is Closed. Unlink the group to use it for your next Trip.",
  closedBody: "This Trip is Closed. You can't link a new group.",
  // "ผูกทริป" from the bot's join message (SUC-47): pick which of my Trips to link to the group.
  picker: {
    title: "Link a Trip to the LINE group",
    lead: "Pick the Trip to link to the group chat you added the bot to.",
    help: "Only Trips you created that aren't Closed.",
    linked: "Group linked",
    emptyTitle: "No Trips to link yet",
    emptyBody: "You can link only Trips you created that aren't Closed. Create a Trip, then tap Link Trip in the group again.",
    create: "New Trip",
  },
  errors: {
    forbidden: "Only the Trip creator can link the group.",
    failed: "Couldn't do that. Try again.",
  },
} as const satisfies Strings["lineGroup"];
