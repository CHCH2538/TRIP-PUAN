// S14 Approvals: the Money holder checks each Slip against their bank app, then confirms the amount
// received or rejects it with a reason (SUC-13). Look: ui-v1 S14. Words follow S08 record (SUC-10).
export const approvals = {
  title: "รออนุมัติ",
  slips: "สลิปที่ต้องตรวจ ({count})",
  /** On the Trip home, for the Money holder (S06a approval). */
  tripLink: "รออนุมัติ {count} รายการ",
  homeRow: "สลิปของ{name}",
  homeRowRemoved: "สลิปของคนที่ไม่ได้อยู่ในทริปแล้ว",
  homeReview: "ตรวจสลิป",
  /** The same button when only Advances are waiting (SUC-22), and when both kinds are. */
  homeReviewAdvances: "ตรวจสำรองจ่าย",
  homeReviewAll: "ตรวจทั้งหมด",
  clearTitle: "ไม่มีรายการรออนุมัติ",
  clearBody: "รายการใหม่จะขึ้นที่นี่ และมีตัวเลขบอกในหน้าทริป",
  backToTrip: "กลับหน้าทริป",
  holderChangingTitle: "รอคนถือเงินคนใหม่ตอบรับก่อน",
  holderChangingBody: "ระหว่างนี้ยังยืนยันหรือตีกลับสลิปไม่ได้",
  failed: "บันทึกไม่สำเร็จ ลองอีกครั้ง",

  // one Slip card
  slipAlt: "สลิปของ{name}",
  /** SUC-75: the Slip thumbnail is a button that opens it full screen, to check against the bank app. */
  slipViewer: {
    view: "ดูสลิปเต็มจอ",
    title: "รูปสลิป",
    close: "ปิดรูปสลิป",
    failed: "โหลดรูปไม่ได้",
    failedBody: "อาจเป็นเพราะสัญญาณเน็ต รูปสลิปยังเก็บไว้ครบ ไม่ได้หายไป",
  },
  who: "{name} · {collection}",
  sent: "ส่งสลิป {time}",
  qrOk: "QR นี้ยังไม่เคยใช้",
  qrOkHelp: "เช็กจำนวนเงินและชื่อคนโอนในแอปธนาคารก่อนยืนยัน",
  qrUnreadable: "อ่าน QR ไม่ได้",
  qrUnreadableHelp: "เช็กไม่ได้ว่าสลิปนี้เคยใช้แล้วหรือยัง หารายการนี้ในแอปธนาคารให้เจอก่อนยืนยัน",
  holderChanged: "เปลี่ยนคนถือเงินหลังเปิดรอบนี้",
  holderChangedHelp: "เงินอาจโอนเข้าบัญชีคนถือเงินคนก่อน หาเงินก้อนนี้ในแอปธนาคารของคุณให้เจอก่อนยืนยัน",
  noCollection: "ไม่ได้ระบุรอบเก็บเงิน",
  noCollectionHelp: "เงินที่ยืนยันนับเข้ายอดของ{name}ทั้งหมด ไม่หักรอบไหน หาเงินก้อนนี้ในแอปธนาคารให้เจอก่อนยืนยัน",
  earlierHolder: "ส่งถึงคนถือเงินคนก่อน",
  earlierHolderHelp: "ยืนยันสลิปนี้ไม่ได้ ถ้าเงินเข้าบัญชีคุณจริง บันทึกเองในหน้ารอบเก็บเงิน",
  // SUC-56: a Slip the Money holder can only reject. The name stands in for a sender who left the Trip.
  removedSender: "คนที่ไม่ได้อยู่ในทริปแล้ว",
  removedMember: "คนส่งไม่ได้อยู่ในทริปแล้ว",
  removedMemberHelp: "ยืนยันสลิปนี้ไม่ได้ กด “ไม่ผ่าน” เพื่อเคลียร์สลิปนี้",
  settling: "เริ่มเคลียร์เงินแล้ว",
  settlingHelp: "ยืนยันสลิปนี้ไม่ได้แล้ว กด “ไม่ผ่าน” แล้วให้โอนตามรายการในหน้าเคลียร์เงินแทน",
  reject: "ไม่ผ่าน",
  received: "ได้รับเงินแล้ว",

  // The one-time toast after deciding, built from the records (ui-v1 S14 partialDone, overDone, rejected).
  toast: {
    confirmed: "ยืนยันแล้ว {name}จ่าย {amount}",
    confirmedLeft: "ยืนยันแล้ว {name}จ่าย {amount} เหลือ {left}",
    confirmedOver: "ยืนยันแล้ว {name}จ่าย {amount} เกิน {extra}",
    /** No Collection: the whole amount goes to the Member's Balance. */
    confirmedBalance: "ยืนยันแล้ว {amount} นับเข้ายอดของ{name}",
    /** The Member only: the reason is for the sender alone. */
    rejected: "ส่งเหตุผลให้{name}แล้ว",
    /** The sender left the Trip: nobody gets the reason. */
    rejectedRemoved: "ไม่ผ่านแล้ว สลิปนี้ไม่ถูกนับ",
  },

  // S14 amount
  confirm: {
    title: "ยืนยันจำนวนที่ได้รับ",
    owes: "ต้องจ่าย {amount}",
    amountLabel: "ได้รับ",
    statusHint: "ใส่จำนวนที่เข้าบัญชีจริง เช่น 5,000",
    statusPaid: "ตรงกับที่ต้องจ่าย = จ่ายครบ",
    statusPartial: "น้อยกว่า {owed} = จ่ายบางส่วน · {name}จะเหลือ {left}",
    statusOver: "มากกว่า {owed} = จ่ายครบ · เกิน {extra} นับเข้ายอดของ{name}",
    note: "ตั้งไว้ตามจำนวนที่ต้องจ่าย เพราะ QR ในสลิปไม่มีจำนวนเงิน ถ้าเงินเข้าไม่เท่านี้ แก้ให้ตรงกับแอปธนาคาร",
    noteNoCollection: "QR ในสลิปไม่มีจำนวนเงิน ใส่จำนวนที่เข้าบัญชีจริงตามแอปธนาคาร",
    statusBalance: "นับเข้ายอดของ{name}ทั้งหมด",
    checkedBank: "ฉันเจอเงินก้อนนี้ในแอปธนาคารของฉันแล้ว",
    // Why the tick is needed: one line per cause that applies, then the shared line.
    whyHolderChanged: "รอบนี้เปลี่ยนคนถือเงินหลังเปิดเก็บ เงินอาจเข้าบัญชีคนถือเงินคนก่อน",
    whyUnreadable: "อ่านสลิปนี้ไม่ได้ เลยเช็กไม่ได้ว่าสลิปนี้เคยใช้แล้วหรือยัง",
    whyNoCollection: "สลิปนี้ไม่ได้ผูกกับรอบเก็บเงินไหน เงินที่ยืนยันจะนับเข้ายอดของ{name}",
    findInBank: "หาเงินก้อนนี้ในแอปธนาคารของคุณให้เจอก่อนยืนยัน",
    // A Slip pays only for its sender (PM, SUC-13): a friend's part is recorded by hand.
    friendHint: "ถ้าโอนรวมของเพื่อนมาด้วย ยืนยันเฉพาะส่วนของ{name} แล้วบันทึกของเพื่อนเองในหน้ารอบเก็บเงิน",
    submit: "ยืนยัน {amount}",
    submitPlain: "ยืนยัน",
    saving: "กำลังยืนยัน…",
    issues: {
      amount: {
        required: "ใส่จำนวนที่ได้รับ",
        invalid: "ใส่เป็นตัวเลข เช่น 5,000",
        too_small: "ใส่จำนวนมากกว่า ฿0",
        member_removed: "คนส่งสลิปนี้ไม่ได้อยู่ในทริปแล้ว ยืนยันไม่ได้ กด “ไม่ผ่าน” เพื่อเคลียร์สลิปนี้",
        // SUC-56 M4: the Settlement started after this Slip was sent.
        settling: "ตอนนี้กำลังเคลียร์เงินอยู่ ยืนยันสลิปนี้ไม่ได้แล้ว กดไม่ผ่าน แล้วให้โอนตามรายการในหน้าเคลียร์เงินแทน",
      },
      checkedBank: {
        required: "ติ๊กก่อนว่าเจอเงินก้อนนี้ในแอปธนาคารแล้ว",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },

  // S14 reject
  rejectSheet: {
    title: "สลิปไม่ผ่าน",
    picksLabel: "เหตุผลที่ใช้บ่อย",
    /** Short label, then the full sentence it puts in the field. {holder}: the Money holder; {amount}: owed. */
    picks: [
      ["ยังไม่เห็นเงินเข้า", "ยังไม่เห็นเงินเข้าบัญชี{holder} เช็กในแอปธนาคารว่าโอนสำเร็จแล้วส่งสลิปใหม่ได้เลย"],
      ["จำนวนไม่ตรง", "เงินที่เข้าบัญชีไม่ตรงกับ {amount} ที่ต้องจ่ายรอบนี้ โอนส่วนที่ขาดแล้วส่งสลิปใหม่ได้เลย"],
      ["โอนผิดบัญชี", "ชื่อบัญชีคนรับในสลิปไม่ใช่{holder} เช็กว่าโอนถูกบัญชีแล้วส่งสลิปใหม่ได้เลย"],
      ["รูปไม่ชัด", "รูปสลิปไม่ชัด อ่านจำนวนเงินกับชื่อคนรับไม่ได้ ส่งรูปสลิปตัวเต็มมาใหม่ได้เลย"],
    ],
    label: "เหตุผล (ต้องใส่)",
    placeholder: "บอก{name}ว่าไม่ผ่านเพราะอะไร ต้องทำอะไรต่อ",
    help: "{name}จะเห็นข้อความนี้ในแอป",
    preview: "{name}จะเห็นแบบนี้",
    cancel: "ยกเลิก",
    submit: "ไม่ผ่าน ส่งเหตุผล",
    saving: "กำลังส่ง…",
    issues: {
      reason: {
        required: "ใส่เหตุผลก่อน จะได้รู้ว่าต้องแก้อะไร",
        too_long: "เหตุผลยาวไป ใช้ไม่เกิน 200 ตัวอักษร",
      },
      other: "เช็กช่องนี้อีกครั้ง",
    },
  },
} as const;
