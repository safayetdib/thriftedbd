# Spec: AI auto-fill for products + Facebook/Instagram post copy

## Problem

Writing each listing by hand is slow: title, brand, category, colour, condition,
a description in the house format, and an honest defect list. Every product
also needs a separate Facebook/Instagram post. Those posts are written by hand
and then lost.

## Goal

After adding photos, the admin clicks **AI auto-fill**.
- A vision model looks at the photos and pre-fills the product fields, checking
  carefully for defects.
- It writes Facebook and Instagram post text, which is saved on the product and
  can be copied at any time from the edit page.
- The admin reviews everything before saving.

## Model and cost

- Gemini via REST, using `GEMINI_API_KEY` and `GEMINI_MODEL` (default
  `gemini-flash-latest`).
- Free tier. The key is created at aistudio.google.com.
- Up to 8 photos, downscaled in the browser to 768 px JPEG, which is about 258
  tokens each.
- Output is a strict JSON schema (enums for category, colour and condition), so
  the AI can't ramble.
- The fixed text is assembled by code and costs no tokens:
  - the "Please Note" paragraph
  - the measurements block
  - price, delivery and payment terms
  - the hotline and the link

## AI output (JSON schema)

- `title`: brand + colour + item + one distinctive feature.
- `brand`: an empty string if it isn't visible.
- `categoryId`: one of the provided leaf/department ids.
- `colorId`: one of the provided colour ids, or an empty string.
- `condition`: Excellent, Good or Fair.
- `sizeLabel`: only if a size tag is readable (for example "M"), else empty.
- `intro`: 3–5 plain sentences.
- `features`: 4–10 short bullets.
- `defects`: specific findings with their location. An empty array means none
  were seen.
- `facebookBody`: an engaging 2–4 line hook plus a description. No price and
  no contact details.
- `instagramCaption`: a short caption.
- `hashtags`: 10–20 tags, mixing local and brand tags.

## Description assembly (matches existing listings)

```
{intro}

[Measurements:\nChest: X inches … - only when the size type is measurement and values are set]

Features:
✔ …

Defects:
- … | "- No major visible defects noted."

Please Note: <fixed house paragraph>
```

## Form behaviour

- The button is enabled when the form has at least one photo. Both new and
  already-uploaded photos are used (R2 is CORS-enabled).
- If any target field already has text, a dialog asks: "Replace" or "Fill
  empty only".
- AI-filled fields show an amber "AI - review" marker until edited.
- Never touched: price, compare-at price, owner, grade, status and
  measurements.
- Errors are shown inline: missing key, rate limited, or a model error.

## Social post panel (side column on the product form)

- Facebook and Instagram tabs, each with a Copy button.
- The text is composed at display time from the stored AI text plus live
  values:
  - title and price (with the struck-through compare-at price if set)
  - size and condition
  - delivery ৳150 and the payment terms
  - the hotline and the product link (edit mode)
- Stored on the product as
  `socialPost: { facebookBody, instagramCaption, hashtags[], generatedAt }`
  via create/update. The texts are editable in the panel.
- A "Regenerate" action re-runs only the AI.

## Out of scope

- Bangla post text. Bangla product fields still come from the existing
  translate step on save.
- Price suggestions.

## Tests

- Pure:
  - `buildDescription` (all sections, no defects, measurements)
  - `composeFacebookPost` / `composeInstagramPost`
- Service:
  - prompt/schema built with the provided categories and colours
  - parses a mocked Gemini response
  - rejects ids that aren't in the list
  - maps HTTP 429 and a missing key to typed errors
- Persistence: `socialPost` round-trips through create/update.
