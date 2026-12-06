/**
 * A box you can tap: it lifts on hover and presses flat when tapped. A box that lifts can be tapped and a
 * flat box can't, the rule My Trips teaches with its Trip tiles (SUC-70). A phone has no hover, so on a
 * touch screen the box rests lifted and drops flat while the finger is down (SUC-74). Reduced motion
 * keeps the flat press and drops the slide.
 */
export const liftOnPress =
  "transition-[transform,box-shadow] duration-180 ease-out motion-reduce:transition-none pointer-coarse:not-active:-translate-x-0.5 pointer-coarse:not-active:-translate-y-0.5 pointer-coarse:not-active:shadow-hard hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard active:translate-0 active:shadow-none";
