# KKN Live Report Story Template: Design

Date: 2026-12-13. Status: approved by the user ("proceed") on the design as stated in chat.

## Intent
A reusable Instagram Story (1080x1920, 9:16) template for "live report" posts from KKN in Kecamatan Teluk Betung Selatan, 2027. Followers should feel they are at the program as it happens. A report should take about a minute to make.

## Goals
- One static web page that works on phone and laptop: fill fields, add a photo, tap Download PNG (1080x1920).
- Apple-style glassmorphism in jade, with modern type.
- All text stays inside Instagram's safe zone (about 250px top, 340px bottom kept clear).
- Defaults prefilled (LIVE pill, "KKN TBS 2027", date) so only the report-specific fields need typing.

## Non-goals / anti-goals
- No backend, accounts, or posting to Instagram.
- Not a general design editor. Fixed layouts, a few fields.
- Must not look like a generic dark-mode "AI" glass UI. Glass has to sit on a real photo or a jade gradient, and stay legible.

## Layouts (user can switch)
1. **Photo story** (default): full-bleed photo with jade tint at the edges. "LIVE" pill and "KKN TBS 2027" at the top. A frosted glass card holds the program label, title, a two-line caption, and info chips (location, time, "Hari ke-N").
2. **Announcement**: jade gradient background with large text on glass.
3. **Stats**: three or four glass tiles with big numbers, e.g. participants or sessions.

## Visual language
- Jade ramp from deep `#0B3D33` to bright `#2FD6A4`, with a pale mint highlight.
- Glass: backdrop blur and saturation, 1px translucent white edge, soft inner highlight, large corner radius.
- Type: Inter, falling back to the system SF stack. Heavy title, light caption, tabular numerals for stats.
- Stories are 1080x1920, so type is sized for a phone held at arm's length.

## Approaches considered
| Approach | Trade-off |
|---|---|
| **Single-file HTML/CSS/JS + html-to-image export (chosen)** | Zero setup, works offline on a phone, easy to edit. Real CSS blur is rendered in the exported PNG. |
| Canva or Figma template | Familiar UI, but glassmorphism is limited and fields aren't reusable. |
| Remotion or video | Only needed for animated stories. Overkill for a static template, and could be added later. |

## Calls I made (not the user's)
- Plain HTML, CSS and JS, with the export library vendored locally so it works offline.
- Inter loaded from a local file, falling back to system fonts.
- English UI labels and Indonesian default sample copy.
- Photos stay in the browser. Nothing is uploaded.

## Left to the builder
- The exact export library and a Safari/iOS-safe way to save the image.
- Final copy for the sample content.
- Tuning the blur values so the glass looks the same in the PNG as on screen.
