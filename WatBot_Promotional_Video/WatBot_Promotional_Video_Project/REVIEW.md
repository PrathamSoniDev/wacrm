# WatBot Promotional Video – Production Review Note (`REVIEW.md`)

## Creative & Technical Calls
- **Resolution & Layout (`1080 × 1920`, 9:16 Vertical):** Built for vertical mobile-first distribution per Section 3 of the specification. Hero headlines and the final logo lockup sit inside the upper social safe band (`x: 196–884`, `y: 296–840`) horizontally dead-centered at `x = 540px`; supporting UI panels sit inside `x: 240–776` so they clear TikTok/Reels/Shorts bottom captions and right-hand action rails.
- **Brand Assets on Dark `#030806` Ground:** Preserved exact pixel proportions of the official `public/brand/watbot-logo.png` while producing clean dark-surface lockups (`assets/brand/watbot-logo-dark.png`, `assets/brand/watbot-wordmark-dark.png`) so `"Wat"` and dark emerald gradients on `"Bot"` maintain crisp contrast without redrawing or distorting the logo.
- **UI Representation:** Scene 03 (`Shared Inbox`) and Scene 04 (`Pipeline & Workflow Nodes`) present illustrative CRM UI cards matching actual WatBot capabilities without fabricating performance statistics.
- **Audio Architecture:** MusicGen AI (`facebook/musicgen-small`, GPU CUDA) generated a 29.94s futuristic electronic bed, mastered via FFmpeg to `48 kHz` stereo (`-16 LUFS`, `29.000s` with fade-in/out) and layered with 31 curated SFX triggers across Tracks 2–4 (including a 10s tension riser cresting at Scene 07's `26.0s` logo reveal).

## Measured vs Visually Inspected (and Unheard Audio Note)
- **Measured (`hyperframes check --json`, `ffprobe`, `hyperframes audio --json`):**
  - `check --json`: Passed (`ok: true`) with `0` lint, `0` runtime, `0` layout, `0` contrast (`18/18` samples passed), and `0` audio findings.
  - `ffprobe`: `1080×1920` (`9:16`), `h264 High yuv420p`, `30.0 fps`, `870` frames, `29.000000s`; `aac LC`, `48000 Hz` stereo, `9.1 MiB` (`9,543,953` bytes).
  - `audio --json`: `lufsIntegrated = -13.8 LUFS`, `truePeakDb = -1.1 dBTP`, `clipping.count = 0`, peak energy at `26.917s`, fade-out completing smoothly before `29.0s`.
- **Visually Inspected (`read_file` on snapshots & decoded MP4 frames):**
  - Inspected `review-beats.jpg`, `review-seam-01.jpg`, `review-seam-06.jpg`, `review-phone.jpg` (360 px simulation), `contact-sheet-1.jpg`, `contact-sheet-2.jpg`, `WatBot_Thumbnail.png`, and 4 PNG frames decoded directly from `WatBot_Promotional_Video_Final.mp4` (`2.8s`, `11.3s`, `19.2s`, `28.7s`).
- **Not Audited by Ear:** Sound was verified strictly by numerical DSP/FFmpeg metrics (`ffprobe`, `loudnorm`, `hyperframes audio --json`) and visual timeline alignment; no human ear listened to the rendered MP4 mix in this headless environment.

## Warnings Kept on Purpose
- Retained `5` `line_unread` craft warnings in `check --json` for Scene 04 (`#s4-less-manual`, `0.83s`) and Scene 07 (`#s7-w1..3`, `#s7-company`) because their beat windows (`00:13–00:14` and `00:27–00:29`) match the strict second-by-second storyboard specification; visual inspection at `28.5s`, `28.75s`, and `28.85s` confirmed the closing brand lockup renders rock-solid without flicker.

## Weakest Shot & Future Iteration
- **Weakest Shot:** `00:02.00` (Seam between `"CUSTOMER"` exit at `1.84–2.00s` and `"CONVERSATIONS?"` letter assembly at `2.02s`), which briefly reveals only the animated ambient particle/bubble background for ~2 frames during handoff. With additional time, `"CONVERSATIONS?"` can overlap-start `120 ms` earlier (`1.90s`) over `"CUSTOMER"`'s blur exit for tighter kinetic momentum.
