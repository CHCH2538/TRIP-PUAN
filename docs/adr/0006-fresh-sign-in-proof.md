# A fresh sign-in is proven by our own login request, the same LINE user and LINE's `amr`

Date: 2026-12-06. Status: accepted (SUC-59 rule; SUC-62 change, owner decision "One tap, plus notice", security criteria in SUC-62 comment 12193).

## Context

Four changes move money or can't be undone. Each needs a **fresh sign-in**: a web session opened in the last 10 minutes (`FRESH_SIGN_IN_MINUTES`) by a LINE login that this server asked for:

- changing the Trip's receiving account
- saving your own PromptPay (not the first save)
- accepting the Money holder role
- deleting your account

**SUC-59 rule (before this ADR).**
- `/auth/line/start?fresh=1` saved `forceLogin` on the server-side login request row and sent `prompt=login`.
- The callback counted the session as fresh only when that row was forced and the verified ID token's `amr` held `pwd`, `lineqr` or `mfa`.
- It refused `lineautologin` and `linesso`, because both ask the person for nothing.

**The problem (SUC-62).** On phones, `prompt=login` turns LINE's auto login off. LINE then shows its email and password screen, or a QR code. Many Thai users registered LINE with a phone number only and have never set a LINE password. The QR code needs a second device. So a person with one phone and no LINE password had no way through.

## Decision

LINE auto login now counts as a fresh sign-in for all four changes. The password route stays as the fallback.

### The proof rule

`provesFreshLogin` in `src/server/auth/fresh-sign-in.ts` is the one rule. A login is fresh only when all of these hold:

1. **The row says so.** `/start` saved the request as fresh on the login request row, with its state and nonce. The callback never reads a flag from its own query.
2. **The window.** The row is under 10 minutes old and used once. The session it opens stays fresh for `FRESH_SIGN_IN_MINUTES` (10).
3. **The same person.** The ID token's `sub` equals the user ID that `/start` saved from the signed-in session (`freshUserId`). Our account ID is the LINE user ID, so the two compare directly.
   - A mismatch is "not proven".
   - It opens no session and no "continue as" step, and the old session stays.
   - The fresh flow never switches which account a session belongs to.
   - This applies ADR 0005's "different user" rule to the web flow.
4. **A method.** `amr` includes `lineautologin`, `pwd`, `lineqr` or `mfa`, on either try. `pwd` on the one-tap try counts.

The following are never fresh:

- `linesso`, which is LINE's single sign-on from a browser cookie, set when that browser signed in to LINE before. It shows nothing and comes from a cookie, not from the LINE app or a credential, so it proves only that this browser was used once.
- a missing `amr` (LINE leaves it out "under certain conditions" it doesn't name)
- any other value

### Two tries

| Try | Button | `/start` | LINE shows |
|---|---|---|---|
| One tap | `fresh=1` | no `prompt` | Auto login: the LINE app answers, and nothing is typed |
| Password route | `fresh=password` | `prompt=login`, and `initial_amr_display=lineqr` on a computer | Email and password, or a QR code |

The try is stored on the row (`freshTry`) for the device log only. The proof rule is the same for both.

### What the gate shows (display only)

The user agent and the `tp_fresh_not_proven` cookie pick the panel. Neither decides proof, and faking either gains nothing.

- **Phone, first try:** the one-tap panel.
- **Phone, after an unproven try:** the fallback panel. It offers the password route, with "no LINE password" help that gives the LINE settings path and suggests a computer with a QR code.
- **Computer, always:** the desktop panel, which leads with the QR code. LINE's auto login never answers on a computer.

### Also on the receiving account (built separately)

Accepting a weaker proof is paired with visibility:

- A change to the Trip's receiving account is announced to the Members.
- When it replaces an account that is already set, it waits 12 hours.

That work is in SUC-62 PR B (pending account) and PR C (notices). It is not part of this rule.

## What it accepts

Someone holding an unlocked phone that is signed in to LINE passes, because auto login asks them for nothing. The owner accepted this for usability ("One tap, plus notice"), and the notice and delay on the receiving account limit the damage.

A stolen session cookie still can't make itself fresh, for three reasons:

- A fresh session needs a new LINE login for the same LINE user, through `/start`, with this server's nonce.
- A login for another LINE user opens nothing.
- A query flag counts for nothing.

## Per-platform `amr` (what we expect)

**D** = documented by LINE. **I** = inferred. **O** = observed. **C** = device-confirmed, through the temporary `[suc62-fresh]` log.

No row is device-confirmed yet. The owner's phone test fills in the last column.

| Client | One tap (no `prompt`) | Password route (`prompt=login`) | Confirmed |
|---|---|---|---|
| LINE in-app browser, iOS | `lineautologin` (D) | Auto login is off (D). SUC-59 saw it come back unproven inside LINE (O; `amr` not recorded) | pending |
| LINE in-app browser, Android | `lineautologin` (D) | as iOS (D, I) | pending |
| iPhone Safari | `lineautologin` when the Universal Link opens LINE (D). Otherwise the email screen gives `pwd`, or `linesso` if the browser has LINE's cookie (D) | `pwd` or `lineqr` (D) | pending |
| iPhone Chrome | as Safari, though Universal Links are less reliable (I) | `pwd` or `lineqr` (D) | pending |
| Android Chrome | `lineautologin` through the App Link (D), else as Safari | `pwd` or `lineqr` (D) | pending |
| Computer | Auto login doesn't work on LINE for PC (D). `linesso` with a cookie (D), so the panel goes straight to the password route | `lineqr` (QR first) or `pwd` (D) | pending |

`mfa`: when LINE sends it is undocumented (U).

Sources:

- LINE Login integration guide
- ID token reference
- auto login failure guide
- LINE's 2026-05-07 tip on LINE launch issues

The notes are in `suc-62-line-login-research.md`.

## Consequences

**Schema.** Two optional columns are added to `login_requests`:

- `freshTry`: an enum, `one-tap` or `password-route`
- `freshUserId`: varchar 36

`forceLogin` stays `true` on every fresh row, so code from before this change still reads it during the deploy. A row saved before this change has no `freshUserId`, so it can never prove fresh: the person taps again.

**Temporary device log.**
- One line per fresh callback, prefixed `[suc62-fresh]`.
- It holds only the try, the `amr` names (from LINE's fixed list, with `other` for anything else and `none` when there are none), a coarse client kind and the result.
- It never logs `sub`, any user ID, the state, nonce, code, token, IP, `returnTo` or a Trip ID.
- It is removed after the SUC-62 device check.

**Removed.** The SUC-59 "open in the phone's browser" link inside LINE is gone. The designer's fallback panel replaces it.
