// Every piece of UI text lives in src/strings/th/<area>.ts, one file per area, combined here.
// English (SUC-30) adds en/ with the same shape.
// Content rules: docs/design/system/README.md (casual Thai, no ครับ/ค่ะ, glossary terms).
// `{name}` placeholders are filled with format() from "@/strings".
import { advances } from "./advances";
import { app } from "./app";
import { approvals } from "./approvals";
import { balance } from "./balance";
import { banks } from "./banks";
import { bot } from "./bot";
import { botCelebration } from "./bot-celebration";
import { botMoney } from "./bot-money";
import { botReceivingAccount } from "./bot-receiving-account";
import { botCountdown } from "./bot-countdown";
import { botDigest } from "./bot-digest";
import { botPayment } from "./bot-payment";
import { botReminder } from "./bot-reminder";
import { botSlip } from "./bot-slip";
import { claudeConnection } from "./claude-connection";
import { closeTrip } from "./close-trip";
import { collections } from "./collections";
import { createTrip } from "./create-trip";
import { errors } from "./errors";
import { expenses } from "./expenses";
import { home } from "./home";
import { leftMember } from "./left-member";
import { limits } from "./limits";
import { itinerary } from "./itinerary";
import { lineGroup } from "./line-group";
import { linkPreview } from "./link-preview";
import { members } from "./members";
import { myPromptPay } from "./my-promptpay";
import { account } from "./account";
import { pay } from "./pay";
import { payScreen } from "./pay-screen";
import { poolLog } from "./pool-log";
import { share } from "./share";
import { sideExpenses } from "./side-expenses";
import { signIn } from "./sign-in";
import { reauth } from "./reauth";
import { paidSlip } from "./paid-slip";
import { slip } from "./slip";
import { spending } from "./spending";
import { stickers } from "./stickers";
import { tp } from "./tp";
import { trip } from "./trip";
import { tripHome } from "./trip-home";
import { tripLifecycle } from "./trip-lifecycle";
import { receivingAccount } from "./receiving-account";
import { moneyHolder } from "./money-holder";
import { noPool } from "./no-pool";
import { tripMoney } from "./trip-money";
import { noTripAccount } from "./no-trip-account";
import { settlement } from "./settlement";
import { receipts } from "./receipts";
import { receiverDetails } from "./receiver-details";
import { sidePayments } from "./side-payments";
import { tripThemes } from "./trip-themes";
import { voidPayment } from "./void-payment";
import { welcome } from "./welcome";
import { privacy } from "./privacy";

export const th = {
  app,
  home,
  trip,
  members,
  myPromptPay,
  banks,
  account,
  leftMember,
  createTrip,
  signIn,
  welcome,
  privacy,
  reauth,
  tp,
  tripThemes,
  stickers,
  collections,
  pay,
  payScreen,
  paidSlip,
  slip,
  approvals,
  poolLog,
  voidPayment,
  expenses,
  advances,
  sideExpenses,
  tripHome,
  itinerary,
  spending,
  tripLifecycle,
  closeTrip,
  receivingAccount,
  moneyHolder,
  noTripAccount,
  noPool,
  tripMoney,
  settlement,
  receiverDetails,
  sidePayments,
  receipts,
  balance,
  bot,
  botMoney,
  botReceivingAccount,
  botSlip,
  botReminder,
  botDigest,
  botCountdown,
  botPayment,
  botCelebration,
  lineGroup,
  share,
  linkPreview,
  claudeConnection,
  errors,
  limits,
} as const;
