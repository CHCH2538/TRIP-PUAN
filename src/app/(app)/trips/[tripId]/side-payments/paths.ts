/** Where the Side payment screens live (SUC-85). Plain strings: usable from a Server Action, a page and a client component. */
export const sidePaymentsPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/side-payments`;
export const paymentPath = (tripId: string, paymentId: string) => `${sidePaymentsPath(tripId)}/${encodeURIComponent(paymentId)}`;
