/** Where the Side payment screens live (SUC-85). Plain strings: usable from a Server Action, a page and a client component. */
export const sidePaymentsPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/side-payments`;
/** The choose screen with one payee's bills ticked for you (from the pay screen's "จ่ายให้ใคร" rows). */
export const sidePaymentsPayeePath = (tripId: string, payeeMemberId: string) => `${sidePaymentsPath(tripId)}?payee=${encodeURIComponent(payeeMemberId)}`;
export const paymentPath = (tripId: string, paymentId: string) => `${sidePaymentsPath(tripId)}/${encodeURIComponent(paymentId)}`;
