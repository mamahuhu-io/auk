# Homepage screenshots

Rendered from the repository's desktop UI at its default 1200 × 800 window size
using a headless Chromium harness that backs the Tauri IPC surface with a seeded
`/private/tmp/auk-website-demo` workspace and a loopback-only HTTP server. The
`Acme API` workspace uses the `Development` environment and contains 14 requests
across Users, Orders and System, covering GET, POST, PUT, PATCH, DELETE, HEAD,
OPTIONS, TRACE, CONNECT and CUSTOM. The screenshot shows a real GET response
from the loopback server. All response names and IDs are fictional.

The 2400 × 1600 Retina renders were cropped to `(0, 98, 2400, 1534)` to exclude
the app header and bottom status bar, matching the previous native-window crop.
The resulting 2400 × 1436 PNG sources are real app UI content; no UI, response
or status value was painted over or reconstructed. The sidebar method column is
sized to show the full HTTP verb.

Public WebP variants at widths 720, 1200, 1800 and 2400 were generated with
Pillow (Lanczos resize, quality 88, method 6). They are checked in under
`public/assets/screenshots/`, so normal website builds need no image processor.
`ProductScreenshot.astro` selects them with `srcset`; CSS follows the website's
explicit light/dark theme. Both locales use these English-UI screenshots.

Raw full-window captures remain outside the repository in `/private/tmp/`.

## Guide screenshots (2026-10-25)

`guides/` contains 15 additional cropped captures from the installed macOS app.
The matching manifest records original Retina crop coordinates, output sizes
and documentation destinations. Chinese and English pages share the English UI
images, with localized alt text and captions. Figures open the full-size WebP
and use lazy loading, intrinsic dimensions and responsive CSS.

All HTTP, GraphQL and WebSocket requests used loopback demo servers. The Runner
really completed three requests and three assertions successfully. Its image
shows the summary only; it does not demonstrate retained response bodies.
The secrets screenshot uses an invalid demo token and keeps it masked.
Git configuration uses a local bare repository, not a hosted Git account.
The conflict screenshot comes from an actual overlapping README merge in this
isolated demo repository, subsequently aborted. No business repository was used.
The screenshot demonstrates the incoming side of a merge, not a remote-host test.

Only cropping and WebP encoding were applied: no UI or result was reconstructed.
Full-window captures were not copied into this repository. To regenerate public
WebPs from these safe PNGs, run `python3 website/scripts/prepare-guide-screenshots.py`
with Pillow installed. Normal builds do not require Pillow.
