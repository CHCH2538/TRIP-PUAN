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
      /** That a Slip is waiting, never its picture (designer, SUC-89 comment 12324). */
      slipsToReview: "สลิปที่รอตรวจ",
      balances: "ยอดของแต่ละคน",
      poolLog: "บันทึกกองกลาง",
      changeHistory: "ประวัติการแก้ไข",
      sideExpenses: "จ่ายแยก",
      settlement: "เคลียร์เงิน",
    },
    /** What read access never gets, even though the screens show it. */
    hiddenTitle: "ไม่เห็น",
    hidden: "เลขบัญชีและพร้อมเพย์แบบเต็ม รูปสลิป และลิงก์เชิญ",

    /** PDPA minimum (security review): other Members' data leaves the app. */
    privacy: "ข้อมูลทริปที่คุณเห็น รวมถึงชื่อและจำนวนเงินของสมาชิกคนอื่น จะถูกส่งไปให้ {name}",

    /**
     * The three write boxes of a known app (SUC-89; designer, comment 12303, word for word). Each is
     * off until the person ticks it, and its text names everything the app can then do (ADR 0007
     * section 4). `{name}` is our own name for the app.
     */
    write: {
      title: "ให้ทำแทนคุณได้ด้วย",
      /** Beside the title: none of the boxes is required. */
      optional: "เลือกได้",
      none: "ไม่ติ๊กเลย {name} จะดูได้อย่างเดียว",
      boxes: {
        itinerary: { label: "เขียนกำหนดการ", sub: "ดู เพิ่ม แก้ และลบรายการในกำหนดการของทริป" },
        money: {
          label: "บันทึกเงิน",
          sub: "เพิ่มรอบเก็บเงิน รายจ่ายกองกลาง จ่ายแยก และสำรองจ่าย รวมถึงรายจ่ายที่คนถือเงินออกเอง ซึ่งนับทันทีโดยไม่ต้องอนุมัติ แก้ได้เฉพาะรายการที่ {name} เพิ่มเอง ลบไม่ได้",
        },
        members: {
          label: "จัดการสมาชิกและลิงก์เชิญ",
          sub: "เพิ่มหรือลบสมาชิก บันทึกว่าใครออกจากทริปหรือกลับมา สร้างลิงก์เชิญใหม่แทนอันเดิม (อันเดิมใช้ไม่ได้ทันที) และปิดลิงก์เชิญ {name} ไม่เห็นตัวลิงก์ คุณแชร์เองจากในแอป",
        },
      },
      /** Inside the money box, in bold on its own line, then the three actions as a list. */
      moneyAlso: "ติ๊กข้อนี้ {name} ยังทำ 3 อย่างนี้แทนคุณได้ด้วย",
      moneyAlsoList: {
        slips: "ยืนยันหรือตีกลับสลิป",
        settlement: "เริ่มเคลียร์เงิน",
        transferSent: "บอกว่าโอนแล้ว",
      },
    },

    /** What the app can't do even with write, one row each. */
    cannotTitle: "ทำผ่าน {name} ไม่ได้",
    /** First row of the list when write isn't asked for: a read-only connection changes nothing. */
    cannotReadOnly: "เพิ่ม แก้ หรือลบอะไรในทริป",
    /** First row of the list when a write box is offered: what no box gives (SUC-89). */
    cannotEvenWithWrite: "ลบรอบเก็บเงินหรือรายจ่าย และแก้รอบเก็บเงินหรือรายจ่ายที่คุณไม่ได้เพิ่มผ่านแอป AI นี้",
    cannot: {
      payments: "บันทึกการจ่าย หรือบอกว่าได้รับเงินแล้ว",
      confirmSlip: "ยืนยันสลิปที่ระบบยังตรวจไม่ได้ว่าใครได้รับเงินและได้เท่าไหร่",
      money: "เปลี่ยนที่รับเงิน (บัญชีรับเงิน, คนถือเงิน)",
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

    /**
     * An unverified app (SUC-90; designer, comments 12304 and 12325): any app that is not on our known
     * list. It is named by its host only; `{name}` is what it calls itself, shown small under the host.
     */
    unverified: {
      bannerTitle: "แอปนี้ยังไม่ได้ตรวจ",
      bannerBody: "ทริปป่วนยังไม่ได้ตรวจว่าแอปนี้เป็นของใคร อนุญาตเฉพาะแอปที่คุณรู้จัก และเพิ่งกดเชื่อมเอง",
      /** Over the host. */
      asks: "แอปที่ขอดูทริปของคุณ",
      /** One line under the host: the name is cut when it doesn't fit, the second part always shows. */
      callsItself: "เรียกตัวเองว่า “{name}”",
      ownName: "ชื่อนี้แอปตั้งเอง",
      readTitle: "ดูได้อย่างเดียว",
      readIncludes: "รวมชื่อสมาชิก จำนวนเงิน ยอด และรายจ่าย",
      neverTitle: "ไม่ได้",
      never: "เลขบัญชีและพร้อมเพย์ (แม้แบบปิดบางส่วน) รูปสลิป ประวัติการแก้ไข และสลิปที่รอตรวจ",
      cannotTitle: "แก้ไม่ได้",
      cannot: "เพิ่ม แก้ หรือลบอะไรในทริปไม่ได้เลย",
      /** Only when the app asked for write. */
      askedWrite: "แอปนี้ขอสิทธิ์แก้ไขด้วย ทริปป่วนไม่ให้ แอปที่ยังไม่ได้ตรวจดูได้อย่างเดียว",
      privacy: "ข้อมูลทริปที่คุณเห็น รวมถึงชื่อและจำนวนเงินของสมาชิกคนอื่น จะถูกส่งไปให้ {host}",
      lifetime: "เชื่อมได้ 30 วัน จากนั้นต้องอนุญาตใหม่ ยกเลิกก่อนได้ที่หน้าแอป AI",
      /** The required tick. Never set for the person. */
      trust: "ฉันรู้จักและไว้ใจ {host}",
      goesTo: "ตอบแล้วจะไปที่ {host}",
      allow: "อนุญาตให้ดู",
      tickFirst: "ติ๊กช่องด้านบนก่อน จึงจะอนุญาตได้",
      /** 3 unverified apps already: the page has no tick and no Allow. */
      limitTitle: "เชื่อมแอปที่ยังไม่ได้ตรวจไว้ครบ 3 แอปแล้ว",
      limitBody: "ยกเลิกแอปที่ไม่ใช้ในหน้าแอป AI ก่อน แล้วกดเชื่อมจากแอปนี้ใหม่",
      openApps: "เปิดหน้าแอป AI",
      /** The fresh sign-in step (ADR 0006's screen): the line under its title, and the second button. */
      freshBody: "{host} เป็นแอปที่ทริปป่วนยังไม่ได้ตรวจ ก่อนให้แอปนี้ดูทริป เข้าสู่ระบบด้วย LINE อีกครั้ง",
      freshDeny: "ไม่อนุญาต กลับไปที่ {host}",
    },
  },

  settings: {
    title: "แอป AI ที่เชื่อมไว้",
    lead: "แอป AI ที่เชื่อมไว้ดูทริปของคุณได้ ยกเลิกเมื่อไหร่ ใช้ต่อไม่ได้ทันที",
    /** The access pills on each row: "ดูอย่างเดียว", or "ดู" and one pill per write box ticked (SUC-89). */
    readOnly: "ดูอย่างเดียว",
    read: "ดู",
    boxes: {
      itinerary: "เขียนกำหนดการ",
      money: "บันทึกเงิน",
      members: "จัดการสมาชิก",
    },
    /**
     * The notice at the top while a connection that ticked the single write box of before SUC-89 is
     * listed: it reads only now (designer, comment 12303).
     */
    lostWrite: {
      title: "สิทธิ์แก้ไขของแอปที่เชื่อมไว้ถูกปิดแล้ว",
      body: "ตอนนี้สิทธิ์แก้ไขแยกเป็น 3 ข้อ แอปที่เคยแก้ไขได้จึงดูได้อย่างเดียว อยากให้แก้ได้อีก กดเชื่อมใหม่จากแอปนั้น แล้วติ๊กข้อที่ต้องการ",
    },
    /** The first pill on an unverified app's row, and when its connection ends (30 days after Allow). */
    unverified: "ยังไม่ได้ตรวจ",
    expires: "หมดอายุ {date}",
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
