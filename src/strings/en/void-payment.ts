// English for th/void-payment.ts (SUC-56 M5): the Money holder cancels a Payment recorded by hand.
// {actor} may carry the viewer's "(ฉัน)", so a space follows it.
export const voidPayment = {
  /** A cancelled Payment's Pool log row, after its second line, and its Change history pill. */
  voided: "Cancelled",

  /** The sheet a cancellable Pool log row opens, for the Money holder. Title: the row's own title. */
  sheet: {
    /** "฿1,000 · Cash · Received 1 Jan". */
    received: "Received {date}",
    body: "Recorded twice, or the money never came in? Cancel it. It won't count in the Pool wallet or in {name}'s Balance any more, but it stays in the Pool log and the Change history.",
    reasonLabel: "Reason (optional)",
    reasonTooBig: "That reason is too long. Keep it to 200 characters.",
    confirm: "Cancel this Payment",
    cancelling: "Cancelling…",
    collection: "See the Collection",
    close: "Close",
    /** Cancelled already, or the Money holder changed, after the sheet opened. */
    forbidden: "This Payment can't be cancelled any more.",
    /** The Settlement started after the sheet opened. */
    settling: "The Settlement has started, so Payments can't be cancelled any more.",
    failed: "Couldn't cancel. Try again.",
  },

  /** One-time toast on the Pool log after a cancel. */
  toast: "Payment cancelled",

  history: {
    title: "{actor} cancelled {member}'s Payment",
    /** For screen readers: what the cancelled field was. */
    sr: "{field} cancelled: {value}",
  },
};
