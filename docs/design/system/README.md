Trip Puan (ทริปป่วน) is a shared-money app for group trips, opened from a LINE group (LIFF) or on the web. Every Trip is a poster: Bauhaus primaries, giant route letters, one sticker, blob-faced friends. Money moments are loud and happy; everything else is plain and quick.

## Content fundamentals

- Write in Thai, casual and short, like a friend in the group chat: "จ่ายแล้ว", "ต้องจ่าย ฿10,000", "ชวนเพื่อนในกลุ่ม LINE มาร่วม". No polite particles (ครับ/ค่ะ) in UI text.
- Talk to the viewer as ฉัน/คุณ only when needed; mostly use names: "แพร (คนถือเงิน)".
- Say what to do, with the amount: a status pill reads "ต้องจ่าย ฿10,000", never just "ค้างชำระ".
- Use the glossary's Thai terms everywhere: ทริป, สมาชิก, คนถือเงิน, กองกลาง, รอบเก็บเงิน (เก็บเงินรอบที่ 1), รายจ่าย, สำรองจ่าย, เงินกองกลางขาด, เคลียร์เงิน, สลิป, ยอด.
  - Phases: ก่อนเดินทาง, ระหว่างทริป, ช่วงเคลียร์เงิน, ปิดทริปแล้ว. Pool log: บันทึกกองกลาง. Change history: ประวัติการแก้ไข (its empty state too). Itinerary: กำหนดการ. Invite link: ลิงก์เชิญ. Joining: เข้าร่วมทริป.
  - ยอด is the Balance only (ยอดของฉัน, ยอดของ{name}). A Collection amount is ต้องจ่าย / จ่ายแล้ว; a plain amount is จำนวนเงิน or เงิน. The Money holder checks the bank with "เช็กเงินเข้าบัญชี".
  - A Balance of ฿0 is ลงตัวแล้ว. เคลียร์แล้ว only after Settlement.
  - "รอบเก็บเงิน" is the noun ("เพิ่มรอบเก็บเงิน", "ลบรอบเก็บเงินนี้"); "เก็บเงินรอบที่ N" is a Collection's default name.
  - Dates: a due date is ครบกำหนด (the form label); an open Collection reads "ภายใน 15 ม.ค."; the app marks a passed one เลยกำหนด, and a LINE group card says "ครบกำหนดเมื่อ 15 ม.ค." (no overdue word in a group).
  - สมาชิก for anyone already in the Trip; เพื่อน only for people being invited ("ชวนเพื่อน").
  - Same action, same label: เปิดในแอป (a deep link), เปิดแอป (the app root only), แชร์ในกลุ่ม / แชร์ในกลุ่มแล้ว, ลองอีกครั้ง, จ่ายที่เหลือ {amount}, "…ไม่สำเร็จ ลองอีกครั้ง", "แก้ {count} ช่องก่อน{action}".
  - Names join the next Thai word with no space ("แพรยืนยันสลิป", "ทริป{name}"). The exception is a name that can carry "(ฉัน)": put a space after it ("นุ่น (ฉัน) จ่ายรอบที่ 1").
  - Spelling follows the Royal Institute (เช็ก, ลิงก์, แอป, สติกเกอร์, ช็อปปิง, มินต์). House spellings: แชท and บอท, the forms LINE users read.
- Money is written `฿10,000`: baht sign first, comma thousands, no decimals unless a Slip has them; negatives `−฿770` with a true minus.
- Dates are Thai short: `3–7 เม.ย.`, `15 ม.ค.`; add the Buddhist year (2570) only in inputs.
- No emoji in text. Emoji appear only as stickers (see Iconography).
- English (SUC-30, `src/strings/en/`, same keys as Thai): the same friend in the group chat, in sentence case, with contractions and no "please" on every line. Glossary terms are written as product terms with a capital: Trip, Member, Trip creator, Money holder, Pool wallet (never "Pool" alone), Pool log, Collection, Payment, Slip, Advance, Pool expense, Side expense, Shortfall, Balance, Settlement, Receipt, Itinerary, Invite link, Change history.
  - ยอด is Balance only ("My Balance", "{name}'s Balance"); a Collection amount is "To pay ฿X" / "Paid". A ฿0 Balance is "All square"; "Settled" only after Settlement.
  - Phases: Pre-trip, During the Trip, Settling, Closed. A passed due date is "Overdue" in the app, "Was due 15 Jan" in a LINE group.
  - Names take spaces ("{name} confirmed the Slip"); "(ฉัน)" is "(you)". A number before a noun uses the plural form `{count|Member|Members}`, which format() fills.
  - Money is unchanged (`฿10,000`). Dates are `3–7 Apr`, `15 Jan`, Gregorian years in inputs; times `14:32`.
  - The language switch (`LanguageSwitch`): a round outline pill at the foot of My Trips and the top of Sign in, each language named in itself (ไทย · English).

## Visual foundations

**Colour.** Four primaries on paper: `cobalt`, `sun`, `tomato` and `navy`, on `surface` (paper `#F4EFE6` by day, night navy in the dark theme). Text is `ink`; secondary text `ink-muted`. Use colour in big flat fields, not tints.
- Each Trip takes one of 36 themes (6 families × 6, below) or a colour from the mixer. A theme sets `--bg` (the field), `--fg` (text on it), `--ac` (accent discs and the primary button's offset shadow) and `--mg` (the giant code). The Trip's colour fills its tile cover, Pool hero and chat-card head; the rest of the screen stays `surface`. Trip colours are fixed: the same in light and dark. In code: `getTripTheme(id)` and `mixTheme(hue, tone)` in `src/domain/trip-theme.ts`, applied with `tripStyle()`.
- `sun` means joy and money done. `tomato` means attention, always as a fill with `on-tomato` text.
- `line-green` is LINE's and appears only on LINE buttons.

**Type.** `display` (Unbounded 800) for codes and amounts only: `code-xl`, `amount-lg`, `amount-md`, `amount-sm`, with tabular figures and the `฿` set at half size, raised (`.tp-amt .cur`). Everything Thai and every label is `text` (Anuphan): `title`, `heading`, `section`, `body`, `label`, `small`. Body copy is 16px; nothing goes below `small` (13px). Load both from Google Fonts: `Anuphan:wght@400;500;600;700` and `Unbounded:wght@600;700;800;900`.

**Shape.** Bauhaus, mixed: every area pairs straight and round, solid and outline, big and small, so no single shape takes over.
- Straight (`radius-0`): the primary button, inputs, banners, trip tiles, square badges, step segments.
- Round (`radius-full`): pills, secondary buttons, avatars, accent discs, the add-trip plus, every glass surface.
- Sheets get `radius-lg` top corners; the QR frame `radius-sm`.
- Decoration is geometric and cut by edges: a disc bleeding off a corner, one outlined square, half-rounds, rules. Never a triangle field, never all circles, never all squares.

**Surfaces.** No floating cards: group with a 2px `ink` rule on top (`tp-sec`). Borders are 2px `ink` on controls, 1px `line` between rows. Shadows are flat and hard (`shadow-offset`, `shadow-hard`); the only soft shadows sit under glass (`shadow-glass`) and sheets (`shadow-sheet`).

**Glass.** Clear-lens liquid glass, always round, only where it floats over bold type or colour: the trip switcher, tab bar, toast, pay dock and website background lenses. See the `Glass` component.

**Motion.** Quick and physical. Ease-out `cubic-bezier(.23,1,.32,1)` for most things (0.16s presses, 0.5s colour changes), `cubic-bezier(.32,.72,0,1)` for sheets, a springy `cubic-bezier(.34,1.56,.64,1)` for pops. Celebration (drawn tick, stamp, confetti in the four primaries and three shapes) plays only when money is done: Slip verified, Settlement done, Trip closed. Avatars breathe and blink. Everything stops under `prefers-reduced-motion`.

**Focus and states.** Every interactive element shows a 3px `focus` ring with a 3px offset. Hover lifts tiles 2px into a hard shadow; pressing the primary button slides it into its shadow. Status is always a word plus an icon, never colour alone.

**Layout.** App screens are 360 to 430px wide with 16px (`space-4`) side padding; sections sit `space-5` apart; the main action is a full-width primary button pinned above the safe area. Lists of Trips are two-column tiles; everything else is single-column.

## Trip themes

Every theme passes the same rule (`themeFromBackground()` in `src/domain/trip-theme.ts`, ported from `thv()` in `ui-v1.html`, tested in `trip-theme.test.ts`):

1. **fg**: navy `#0A0F2C` or cream `#F4EFE6`, whichever contrasts more with `bg`. It must reach **4.5:1**. If neither does, `bg` moves away from the text colour in 0.5% HSL-lightness steps until it does. (ui-v1 left scarlet, teal, magenta and about 50 mixer colours at 4.1–4.5:1; this step lifts them with a barely visible shift.)
2. **mg** (the giant code, display size, so large-text **3:1**): on cream text, the first of sun, pink, cream that reaches 3:1; on navy text, the first of cobalt, tomato, navy. Falls back to `fg`.
3. **ac** (decorative discs and the button's offset block): of sun, tomato, cobalt, pink and mint, the one with the most contrast on `bg` that is not `mg`.

Twelve themes keep the values hand-set in ui-v1 (tomato, tangerine, sun, lime, mint, forest, cobalt, navy, sky, pink, grape, berry); the other 24 are computed from their `bg`.

**Mixer.** `mixTheme(hue, tone)`: any hue 0–359 in one of three tones, then the rule above. สด (`sod`) is HSL 90% / 55%, พาสเทล (`pastel`) 85% / 82%, เข้ม (`khem`) 70% / 28%. Every hue × tone is tested.

| Family | id | Thai | bg | fg | ac | mg | fg:bg | mg:bg |
|---|---|---|---|---|---|---|---|---|
| แดง ส้ม | `tomato` | ส้ม | `#FF5A3C` | `#0A0F2C` | `#FFD84D` | `#0A0F2C` | 6.1 | 6.1 |
| แดง ส้ม | `tangerine` | แสด | `#FF8A1F` | `#0A0F2C` | `#1F4BFF` | `#0A0F2C` | 8.0 | 8.0 |
| แดง ส้ม | `coral` | ปะการัง | `#FF7A6B` | `#0A0F2C` | `#1F4BFF` | `#0A0F2C` | 7.4 | 7.4 |
| แดง ส้ม | `scarlet` | แดงสด | `#EA353E` | `#0A0F2C` | `#FFD84D` | `#0A0F2C` | 4.5 | 4.5 |
| แดง ส้ม | `brick` | อิฐ | `#A8361F` | `#F4EFE6` | `#3ED6A6` | `#FFD84D` | 5.7 | 4.7 |
| แดง ส้ม | `peach` | พีช | `#FFB38A` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 10.8 | 3.4 |
| เหลือง น้ำตาล | `sun` | เหลือง | `#FFD84D` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 13.6 | 4.3 |
| เหลือง น้ำตาล | `lime` | มะนาว | `#C6F432` | `#0A0F2C` | `#1F4BFF` | `#0A0F2C` | 14.7 | 14.7 |
| เหลือง น้ำตาล | `mustard` | มัสตาร์ด | `#E3A812` | `#0A0F2C` | `#1F4BFF` | `#0A0F2C` | 8.8 | 8.8 |
| เหลือง น้ำตาล | `butter` | เนย | `#FFE89A` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 15.4 | 4.9 |
| เหลือง น้ำตาล | `olive` | มะกอก | `#5E6A12` | `#F4EFE6` | `#3ED6A6` | `#FFD84D` | 5.2 | 4.3 |
| เหลือง น้ำตาล | `cocoa` | โกโก้ | `#5A3A22` | `#F4EFE6` | `#3ED6A6` | `#FFD84D` | 8.9 | 7.4 |
| เขียว | `mint` | มิ้นท์ | `#3ED6A6` | `#0A0F2C` | `#1F4BFF` | `#0A0F2C` | 10.2 | 10.2 |
| เขียว | `forest` | เขียวป่า | `#0F6B47` | `#F4EFE6` | `#FFD84D` | `#FFD84D` | 5.7 | 4.7 |
| เขียว | `emerald` | มรกต | `#00A36C` | `#0A0F2C` | `#FFD84D` | `#0A0F2C` | 5.8 | 5.8 |
| เขียว | `sage` | เสจ | `#A9C8A0` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 10.3 | 3.3 |
| เขียว | `teal` | เขียวหัวเป็ด | `#0D7776` | `#F4EFE6` | `#3ED6A6` | `#FFD84D` | 4.7 | 3.9 |
| เขียว | `seafoam` | ฟองทะเล | `#9FE7D3` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 13.3 | 4.2 |
| ฟ้า น้ำเงิน | `cobalt` | น้ำเงิน | `#1F4BFF` | `#FFFFFF` | `#FFD84D` | `#FFD84D` | 6.0 | 4.3 |
| ฟ้า น้ำเงิน | `navy` | กรมท่า | `#0A0F2C` | `#F4EFE6` | `#FF5A3C` | `#FFD84D` | 16.4 | 13.6 |
| ฟ้า น้ำเงิน | `sky` | ฟ้า | `#8FD3FF` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 11.6 | 3.7 |
| ฟ้า น้ำเงิน | `ocean` | มหาสมุทร | `#0B5FA5` | `#F4EFE6` | `#3ED6A6` | `#FFD84D` | 5.7 | 4.8 |
| ฟ้า น้ำเงิน | `turquoise` | เทอร์ควอยซ์ | `#22C3D6` | `#0A0F2C` | `#1F4BFF` | `#0A0F2C` | 8.8 | 8.8 |
| ฟ้า น้ำเงิน | `ice` | น้ำแข็ง | `#CFE9FF` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 15.0 | 4.8 |
| ชมพู ม่วง | `pink` | ชมพู | `#FF9EC7` | `#0A0F2C` | `#1F4BFF` | `#0A0F2C` | 9.8 | 9.8 |
| ชมพู ม่วง | `grape` | ม่วง | `#6A3FD8` | `#F4EFE6` | `#FF9EC7` | `#FFD84D` | 5.5 | 4.6 |
| ชมพู ม่วง | `berry` | เบอร์รี่ | `#B3123F` | `#F4EFE6` | `#FFD84D` | `#FF9EC7` | 6.0 | 3.6 |
| ชมพู ม่วง | `magenta` | บานเย็น | `#E22E91` | `#0A0F2C` | `#FFD84D` | `#0A0F2C` | 4.5 | 4.5 |
| ชมพู ม่วง | `lilac` | ไลแลค | `#C9B3FF` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 10.2 | 3.2 |
| ชมพู ม่วง | `blush` | ชมพูนม | `#FFD3DE` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 14.0 | 4.5 |
| ขาว ดำ | `ink` | ดำ | `#111111` | `#F4EFE6` | `#3ED6A6` | `#FFD84D` | 16.5 | 13.7 |
| ขาว ดำ | `charcoal` | ถ่าน | `#3A3D46` | `#F4EFE6` | `#3ED6A6` | `#FFD84D` | 9.5 | 7.8 |
| ขาว ดำ | `stone` | หิน | `#B9B2A5` | `#0A0F2C` | `#1F4BFF` | `#0A0F2C` | 8.9 | 8.9 |
| ขาว ดำ | `sand` | ทราย | `#E6D3B3` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 12.8 | 4.1 |
| ขาว ดำ | `silver` | เงิน | `#D7DCE3` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 13.6 | 4.3 |
| ขาว ดำ | `cream` | ครีม | `#FFFDF7` | `#0A0F2C` | `#FF5A3C` | `#1F4BFF` | 18.5 | 5.9 |

## People

Members are blobatars (blobatar.dev, MIT): a blob face generated from the name, never a photo. Unpaid members are an `ink` outline with idle eyes; paid members fill with a primary head and smile. See `Avatar`.

## Iconography

- Icons are Lucide-style outline glyphs on a 24px grid, drawn with `stroke-width: 2.25`, square caps and mitre joins (class `tp-ico`), so they match the straight Bauhaus shapes. In code use `lucide-react` with `strokeWidth={2.25}` `strokeLinecap="square"` `strokeLinejoin="miter"`.
- Sizes: 20px default, 14px in pills, 26px in the add-trip plus.
- Stickers are Fluent 3D emoji (Microsoft, MIT) from the Stickers group, die-cut with `tp-stk`: one per Trip and one per celebration. Never inline emoji characters in text.

## Ground rules for building screens

- One `tp-btn--primary` per screen; secondary actions are round.
- The Trip home shows the Trip's colour once, at the top (`tp-hero`); the rest stays on `surface`.
- QR codes and LINE chat cards keep their fixed light colours in the dark theme.
- Check both themes: `ink`, `ink-muted` and `cobalt-text` hold 4.5:1 on `surface` and `surface-raised` in each. Labels on `line-green` are navy (`on-line-green`, 8.3:1). The one known miss is `on-line-green-brand` (white, 2.26:1), used only on the official Log in with LINE button because LINE's brand rules require it (ADR 0004).

## In code

- Tokens: `src/app/globals.css` (raw variables, mapped to Tailwind utilities such as `bg-surface`, `text-ink`, `shadow-offset`, `rounded-0`, `text-amount-lg`, `p-space-4`, `bg-trip`, `text-on-trip`).
- Components: `src/components/tp`. Import each from its own file (`@/components/tp/button`): there is no index file, so a page loads only the components it uses (SUC-107). Strings: `src/strings/th/tp.ts` (one file per area in `src/strings/th/`). Theme and sticker names: `src/strings/th/trip-themes.ts` and `stickers.ts`; `src/domain` keeps ids only.
- Trip colours are stored and passed as a palette key, never a colour: a theme id (`mint`) or a mixer key (`mix-200-sod`, from `mixKey()`). Components take `theme` and resolve it in code (`resolveTripColors()`); an unknown key shows tomato.
- Amounts are integer satang everywhere (`<Amount satang={1000050} />` shows ฿10,000.50; `1000000` shows ฿10,000). Only display divides by 100. `Satang` and `formatBaht` live in `src/domain/money.ts`.
- Preview of every component and state, light and dark, and all 36 themes with their contrast: `/dev/preview`. It is on in development and returns 404 on the production deployment (`VERCEL_ENV=production`), always. Other production builds, such as Vercel previews, show it only when `NEXT_PUBLIC_SHOW_PREVIEW=1` is set at build time.
