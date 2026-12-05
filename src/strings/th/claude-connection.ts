// AI app connection (SUC-29, SUC-90): the consent screen at /oauth/authorize, the list of connected AI
// apps at /account/claude, and the "via {host}" label on Change history rows. A known app is named by
// our own name for it (KNOWN_CLIENTS) and its host (claude.ai, chatgpt.com), which can't be faked.
// `{name}`, `{host}` and `{date}` are filled in.
export const claudeConnection = {
  consent: {
    pageTitle: "เชื่อมกับแอป AI",
    /** A word joiner (U+2060) keeps เข้าถึง whole when the title wraps. */
    title: "ให้ {name} เข้า⁠ถึงทริปของคุณไหม",
    /** Under the title: where the request comes from (the trust signal, always shown in full). */
    from: "จาก {host}",
    signedInAs: "เข้าสู่ระบบอยู่ในชื่อ {name}",
    /** Claude Code: the browser goes back to this computer, not to a website. */
    loopback: "แอปนี้รันอยู่บนคอมพิวเตอร์เครื่องนี้ อนุญาตเฉพาะถ้าคุณเพิ่งกดเชื่อมจาก Claude Code บนเครื่องนี้เอง",
    returnsTo: "เสร็จแล้วจะกลับไปที่ {host}",

    /** What read access sees, one row each. */
    readTitle: "ดูได้",
    read: {
      trips: "ทริปที่คุณอยู่",
      members: "สมาชิก",
      collections: "รอบเก็บเงิน",
      balances: "ยอดของแต่ละคน",
      poolLog: "บันทึกกองกลาง",
      changeHistory: "ประวัติการแก้ไข",
      sideExpenses: "จ่ายแยก",
      settlement: "เคลียร์เงิน",
    },
    /** What read access never gets, even though the screens show it. */
    hiddenTitle: "ไม่เห็น",
    hidden: "เลข PromptPay และ e-Wallet แบบ⁠เต็ม และรูปสลิป",

    /** PDPA minimum (security review): other Members' data leaves the app. */
    privacy: "ข้อมูลทริปที่คุณเห็น รวมถึงชื่อและจำนวนเงินของสมาชิกคนอื่น จะถูกส่งไปให้ {name}",

    /** The write tick box, only when write is asked for. Off until the person ticks it. */
    writeLabel: "ให้แก้ไขแทนคุณได้ด้วย",
    writeSub:
      "เพิ่ม แก้ และลบรอบเก็บเงิน รายจ่ายกองกลาง และจ่ายแยก เพิ่มหรือลบสมาชิก บันทึกว่าใครออกจากทริป เปิดหรือปิดลิงก์เชิญ เริ่มเคลียร์เงิน บอกว่าโอนแล้ว และปฏิเสธสลิป ไม่ติ๊กไว้ {name} จะดูได้อย่างเดียว",

    /** What the app can't do even with write, one row each. */
    cannotTitle: "ทำผ่าน {name} ไม่ได้",
    /** First row of the list when write isn't asked for: a read-only connection changes nothing. */
    cannotReadOnly: "เพิ่ม แก้ หรือลบอะไรในทริป",
    cannot: {
      payments: "บันทึกการจ่าย หรือบอกว่าได้รับเงินแล้ว",
      confirmSlip: "ยืนยันสลิปที่ระบบยังตรวจไม่ได้ว่าใครได้รับเงินและได้เท่าไหร่",
      money: "เปลี่ยนที่รับเงิน (PromptPay, คนถือเงิน)",
      endTrip: "ลบ ปิด หรือเก็บทริป",
      group: "ผูกกลุ่ม LINE",
      join: "เข้าร่วมทริป",
      slip: "ส่งสลิป",
    },

    allow: "อนุญาต",
    allowing: "กำลังเชื่อม…",
    deny: "ไม่อนุญาต",
    denying: "กำลังกลับไป…",
    manage: "ยกเลิกการเชื่อมได้ทุกเมื่อที่หน้าแอป AI",

    /** A client we refuse (SUC-90). It names no host and no app: nothing about a refused client is checked. */
    refused: {
      title: "แอปนี้เชื่อมกับทริปป่วนไม่ได้",
      body: "แอปนี้ไม่ผ่านข้อกำหนดของทริปป่วน ทริปป่วนเลยไม่ได้ส่งอะไรออกไป ถ้าคุณไม่ได้กดเชื่อมเอง ปิดหน้านี้ได้เลย",
    },
    /** A broken, changed or expired request. */
    invalid: {
      title: "เปิดคำขอนี้ไม่ได้",
      body: "ลิงก์เชื่อมไม่ครบ ไม่ถูกต้อง หรือหมดอายุแล้ว ลองกดเชื่อมใหม่จากแอป AI",
    },
    /** Allow refused: the 10 live connections are used up. (Rate limits use `limits.tryLater`.) */
    tooMany: "เชื่อมแอป AI ไว้ครบ 10 อันแล้ว ยกเลิกอันที่ไม่ใช้ในหน้าแอป AI ก่อน",
    failed: "เชื่อมไม่สำเร็จ ลองอีกครั้ง",
  },

  settings: {
    title: "แอป AI ที่เชื่อมไว้",
    lead: "แอป AI ที่เชื่อมไว้ดูทริปของคุณได้ ยกเลิกเมื่อไหร่ ใช้ต่อไม่ได้ทันที",
    /** The scope pill on each row. */
    readOnly: "ดูอย่างเดียว",
    readWrite: "ดูและแก้ไข",
    connectedOn: "เชื่อมเมื่อ {date}",
    lastUsed: "ใช้ล่าสุด {date}",
    neverUsed: "ยังไม่เคยใช้",
    disconnect: "ยกเลิกการเชื่อม",
    disconnecting: "กำลังยกเลิก…",
    disconnectFailed: "ยกเลิกไม่สำเร็จ ลองอีกครั้ง",
    /** The confirm sheet. */
    confirm: {
      title: "ยกเลิกการเชื่อม {name}?",
      body: "{name} จะใช้ต่อไม่ได้ทันที อยากใช้อีกก็เชื่อมใหม่จาก {name} ได้",
      submit: "ยกเลิกการเชื่อม",
      cancel: "เชื่อมไว้ต่อ",
    },
    /** After a Disconnect: the row is already gone. */
    disconnected: "ยกเลิกการเชื่อมแล้ว",
    empty: {
      title: "ยังไม่ได้เชื่อมกับแอป AI",
      body: "เพิ่มทริปป่วนเป็น connector ใน Claude หรือ ChatGPT แล้วกลับมาดูหรือยกเลิกได้ที่นี่",
    },
  },

  /** On a Change history row made through a connected AI app, named by its host. A fact, not a warning. */
  viaApp: "ผ่าน {host}",
};
