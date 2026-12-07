// State screens shared by every route (ui-v1 S19 and S20): not found, error or offline, loading.
// Retry and its busy label come from tp.offline, so the S20 button reads the same everywhere.
export const errors = {
  // Screen readers hear this while a screen's skeleton shows.
  loading: "กำลังโหลด…",
  toMyTrips: "ไปที่ทริปของฉัน",
  // S19 bad link: a mistyped or broken URL anywhere in the app.
  notFound: {
    title: "ไม่พบหน้านี้",
    body: "ลิงก์อาจพิมพ์ผิดหรือไม่ครบ",
  },
  // S19 inside a Trip: the Trip or its page is gone, or the person isn't a Member. Never names the Trip.
  tripNotFound: {
    title: "เปิดหน้านี้ไม่ได้",
    body: "ลิงก์อาจผิดหรือถูกลบไปแล้ว ถ้ายังไม่ได้เป็นสมาชิกทริปนี้ ขอลิงก์เชิญจากสมาชิกในทริป",
  },
  // S20 while online: the server failed. Offline uses tp.offline (เชื่อมต่อไม่ได้).
  failed: {
    title: "มีบางอย่างผิดพลาด",
    body: "หน้านี้โหลดไม่สำเร็จ ลองอีกครั้งได้เลย",
  },
  // After the reload, a form that kept what was typed (SUC-78) puts it back and says so, in one line.
  draftRestored: "แอปเพิ่งอัปเดต ใส่ที่พิมพ์ไว้ให้แล้ว ตรวจดูแล้วกดปุ่มด้านล่างอีกครั้ง",
  // S20 after a new version went live while this page was open: the tap reached nothing (SUC-78).
  updated: {
    title: "แอปเพิ่งอัปเดตเป็นเวอร์ชันใหม่",
    body: "ที่คุณเพิ่งกดยังไม่ได้บันทึก โหลดหน้านี้ใหม่ แล้วทำอีกครั้ง ที่พิมพ์ไว้ต้องใส่ใหม่",
    // The form kept what was typed (a tp-draft entry for this page): it comes back after the reload.
    bodyKept: "ที่คุณเพิ่งกดยังไม่ได้บันทึก โหลดหน้านี้ใหม่ ที่พิมพ์ไว้จะกลับมาให้ แล้วกดอีกครั้ง",
    action: "โหลดหน้านี้ใหม่",
    reloading: "กำลังโหลดใหม่…",
  },
};
