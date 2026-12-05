// Link previews (SUC-80): the title and description LINE shows under a link to the app, picked from the
// kind of link alone. LINE's crawler is signed out, so these never name a Trip, a Member or an amount.
// Home and "any other Trip page" use app.tagline as their description.
export const linkPreview = {
  invite: { title: "มีคนชวนคุณเข้าทริป", description: "เปิดด้วย LINE เพื่อดูทริปและกดเข้าร่วม" },
  collection: { title: "เก็บเงินทริป", description: "เปิดในทริปป่วนเพื่อดูว่าต้องจ่ายเท่าไร" },
  settlement: { title: "เคลียร์เงินทริป", description: "เปิดในทริปป่วนเพื่อดูว่าต้องโอนให้ใคร" },
  tripTitle: "เปิดทริปในทริปป่วน",
  /** What public/cards/og-v1.png shows: the lockup and the line under it. */
  imageAlt: "ทริปป่วน เรื่องเงินในทริป เราช่วยจดให้",
};
