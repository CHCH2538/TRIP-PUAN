import type { Satang } from "@/domain/money";
import type { HomePhase } from "../../../_components/types";

export type { HomePhase };

/**
 * Every record that moves a Member's Balance. Amounts are positive; BALANCE_EFFECT gives the sign.
 * Renderers switch on `kind` exhaustively, so a new kind fails to compile until it is drawn.
 * `at` is an ISO timestamp; for an expense, the server may pass its spentOn day at Bangkok noon.
 */
export type BalanceItem =
  | {
      kind: "collectionPayment";
      itemId: string;
      at: string;
      /** What this Member paid in, confirmed. */
      satang: Satang;
      collection: { collectionNumber: number; name: string };
      /** The Collection (S08). */
      href: string;
    }
  | {
      /** A confirmed payment with no Collection: a Slip sent in chat while none was open. */
      kind: "poolPayment";
      itemId: string;
      at: string;
      /** What this Member paid in, confirmed. */
      satang: Satang;
      /** YYYY-MM-DD, the Bangkok day the money arrived. */
      receivedDate: string;
      via: "slip" | "manual";
      /** The Slip's image, only for those who may see it (sender, Money holder, Trip creator). No link otherwise. */
      href?: string;
    }
  | {
      kind: "poolExpenseShare";
      itemId: string;
      at: string;
      /** This Member's share of the expense. */
      satang: Satang;
      /**
       * `categoryName` is a plain string so this has no type dependency on SUC-20's ExpenseCategory.
       * `shareCount`: how many Members the expense is split between.
       */
      expense: {
        title: string;
        satang: Satang;
        shareCount: number;
        categoryName: string;
      };
      /** The expense detail (S13). */
      href: string;
    }
  | {
      /** An approved Advance this Member paid (SUC-22): the whole amount, which the Pool wallet owes them. */
      kind: "advance";
      itemId: string;
      at: string;
      satang: Satang;
      advance: { title: string; shareCount: number; categoryName: string; ownMoney?: true };
      /** The Advance's detail. */
      href: string;
    }
  | {
      /** This Member's share of an approved Advance, theirs or another Member's. */
      kind: "advanceShare";
      itemId: string;
      at: string;
      satang: Satang;
      advance: { title: string; satang: Satang; shareCount: number; paidByName: string; ownMoney?: true };
      /** The Advance's detail. */
      href: string;
    }
  | {
      /** The Money holder paid this Member back early on their Advance. */
      kind: "payback";
      itemId: string;
      at: string;
      satang: Satang;
      advance: { title: string };
      /** The Advance's detail, where its pay-backs are listed. */
      href: string;
    }
  | {
      /** SUC-84: the Money holder took money back from the Pool wallet for their own-money costs. One item per take-back. */
      kind: "takeBack";
      itemId: string;
      at: string;
      satang: Satang;
      /** SUC-97: a cost this take-back covered was deleted, so the row says so. */
      costGone?: true;
      /** The Pool log, where the take-back is a row. */
      href: string;
    }
  | {
      /** A Side expense this Member paid (SUC-23): what the others owe them, their own share left out. */
      kind: "sideExpensePaid";
      itemId: string;
      at: string;
      satang: Satang;
      sideExpense: { title: string; satang: Satang; shareCount: number };
      /** The Side expense's detail. */
      href: string;
    }
  | {
      /** This Member's share of a Side expense another Member paid. */
      kind: "sideExpenseShare";
      itemId: string;
      at: string;
      satang: Satang;
      sideExpense: { title: string; satang: Satang; shareCount: number; paidByName: string };
      /** The Side expense's detail. */
      href: string;
    }
  | {
      /** SUC-85: a confirmed Side payment this Member sent: it raises their Balance. No screen to open yet. */
      kind: "sidePaymentSent";
      itemId: string;
      at: string;
      satang: Satang;
      otherName: string;
      itemCount: number;
      href?: undefined;
    }
  | {
      /** SUC-85: a confirmed Side payment this Member received: it lowers their Balance. */
      kind: "sidePaymentReceived";
      itemId: string;
      at: string;
      satang: Satang;
      otherName: string;
      itemCount: number;
      href?: undefined;
    };

export type BalanceEffect = "plus" | "minus";

/** Which way each kind moves a Balance. Adding a kind to BalanceItem without an entry here fails to compile. */
export const BALANCE_EFFECT = {
  collectionPayment: "plus",
  poolPayment: "plus",
  poolExpenseShare: "minus",
  advance: "plus",
  advanceShare: "minus",
  payback: "minus",
  takeBack: "minus",
  sideExpensePaid: "plus",
  sideExpenseShare: "minus",
  sidePaymentSent: "plus",
  sidePaymentReceived: "minus",
} as const satisfies Record<BalanceItem["kind"], BalanceEffect>;

export type BalanceBreakdownProps = {
  /** `isLeft` (SUC-26): a Left member. Their own screen gets the Left member banner, anyone else's the pill. */
  member: { memberId: string; displayName: string; isLeft?: boolean };
  /** The signed-in person's own screen: the title is "ยอดของฉัน" instead of "ยอดของ{name}". */
  isViewer: boolean;
  /** Calculated from the items on the server. Never stored. + is owed money, − owes. */
  balanceSatang: Satang;
  /**
   * Sums for the equation line: "จ่ายเข้า ฿X + สำรองจ่าย ฿A + จ่ายแยกแทนคนอื่น ฿S − ส่วนที่ต้องหาร ฿Y −
   * คืนก่อนเคลียร์ ฿R = ฿Z". A term at 0 is left out, except paid in and shares. `sharesSatang` is every
   * share: of Pool expenses, of approved Advances and of others' Side expenses.
   */
  totals: { paidInSatang: Satang; advancesSatang: Satang; sideExpensesPaidSatang: Satang; repaidSatang: Satang; sharesSatang: Satang; /** SUC-85, signed: sent (+) less received (−). Absent: 0. */ sidePaymentsSatang?: Satang };
  /** Newest first. The component groups them by Bangkok day. */
  items: BalanceItem[];
  /** Sent Slips not yet confirmed. They don't count yet: "รอยืนยัน ฿X ยังไม่นับ". */
  pendingSatang?: Satang;
  phase: HomePhase;
  /** SUC-46: the Trip is Archived. Its banner (from the Trip layout) is then the only one: no Left member banner. */
  archived?: boolean;
  moneyHolderName: string;
  /** `poolLog`: the list behind the Balance. On a no-pool Trip (`isNoPool`) that is รายจ่าย. */
  hrefs: { back: string; poolLog: string };
  /** SUC-113: a no-pool Trip: no word of the Pool wallet or of จ่ายแยก. */
  isNoPool?: boolean;
};
