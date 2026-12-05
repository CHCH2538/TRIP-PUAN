/**
 * A box you can tap: it lifts on hover and presses flat when tapped. A box that lifts can be tapped and a
 * flat box can't, the rule My Trips teaches with its Trip tiles (SUC-70).
 */
export const liftOnPress =
  "transition-[transform,box-shadow] duration-180 ease-out hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard active:translate-0 active:shadow-none";
