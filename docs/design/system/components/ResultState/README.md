# ResultState

A full-screen outcome with one way on: S05 invite invalid and Trip closed, S04 just created, S19 not found, S20 offline (OfflineState is a ResultState).

## Anatomy
A 112×100 glyph that mixes shapes: a 60px disc behind a 76px square holding a 36px icon. Then the title (22px bold), a short body in `ink-muted` (30 characters wide at most) and one action.

- Tone: `sun` disc by default; `tomato` disc for an error (a dead link, a failed load). The icon and the words carry the meaning, never the disc colour alone.
- Glyph: `line` (outlined square, default), `solid` (ink square, for something done), `dash` (a dashed round shape with a small square behind it, for waiting on someone).
- Action: a Button, or a link styled as one. On a whole screen (flex-1) it sits at the bottom, in thumb reach.

## Consumer provides
`<ResultState icon title body tone glyph as action />` from `@/components/tp/result-state`. Use `as="h1"` when the result is the whole screen.
