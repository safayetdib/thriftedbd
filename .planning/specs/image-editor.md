# Spec: Admin image editor + automatic WebP conversion

## Problem

Product and category images must be WebP and at most 500 KB. Admins currently
convert every photo in another tool before uploading.

## Goal

Admins can pick photos in any common format. The browser converts them to WebP
automatically, and an optional editor lets them crop, rotate, resize and set the
quality before saving.

## Scope

- **Accepted input:** JPG, PNG and WebP. HEIC only where the browser can decode
  it, which in practice means Safari.
- **On pick (product form):** each photo is converted in the browser with these
  defaults.
  - Longest edge capped at 1600 px (smaller photos are never upscaled).
  - WebP at quality 0.82.
  - If the result is over 500 KB, the quality steps down until it fits. Below
    the minimum quality, the photo is rejected with a clear message.
  - Each thumbnail shows the final size, for example "184 KB".
- **Edit button** on newly picked thumbnails opens the editor dialog.
  - Crop with zoom. Aspect options are 3:4 (product card), 1:1, 4:3 and
    Original. The default is 3:4 for products and 1:1 for categories.
  - Rotate 90° left or right, plus a straighten slider (−45° to 45°).
  - Max size of 1200, 1600 or 2000 px.
  - Quality slider from 50 to 95, with a live output-size preview.
  - Apply saves the edits. Reset returns to the original photo. Re-editing
    always starts from the original, so quality never degrades across edits.
- **Category cover:** the same conversion, and the editor opens before upload.
- **Server:** unchanged. The WebP-only, 500 KB presign rule stays as the
  backstop.

## Out of scope

- Editing images that were already uploaded. They come from R2, and canvas
  needs CORS for those. Workaround: remove the image and re-add it.
- Watermarks, filters and background removal.

## Edge cases

- If the browser can't encode WebP (canvas returns another type), show an
  error that asks the admin to use Chrome or Edge.
- A file that can't be decoded (HEIC in Chrome, or a corrupt file) is skipped
  with its name listed.
- Phone EXIF orientation is honoured via
  `createImageBitmap(..., { imageOrientation: "from-image" })`.

## Tests

- Unit tests for the pure helpers in `src/lib/image/`:
  - output dimensions for the max edge
  - rotated bounding box
  - stepping quality down to fit the limit
- Browser check of the product form and the category dialog.
