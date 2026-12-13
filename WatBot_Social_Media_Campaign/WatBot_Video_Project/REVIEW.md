# HyperFrames Project Review – WatBot Promotional Campaign

- **9:16 Project (`WatBot_Video_Project/`):** `1080×1920`, `30 FPS`, `29.0s` (`870` frames). Verified via `hyperframes check --json` (`ok: true`, `0` lint/runtime/layout/contrast/audio issues; `55/55` contrast pass) and rendered with `--quality delivery`, muxed with `WatBot_Final_Audio_Mix.wav` into `../WatBot_Instagram_Reel_Final.mp4`.
- **4:5 Project (`WatBot_Video_Project/feed_4x5/`):** `1080×1350`, `30 FPS`, `29.0s` (`870` frames). Independently reframed composition (headlines raised, full-width `900px` UI cards, bottom caption zone at `1125px`), checked with `hyperframes check --json` (`ok: true`, `0` lint/runtime/layout/contrast/audio issues; `55/55` contrast pass), and mastered into `../WatBot_Social_Feed_4x5.mp4`.
- **Audio:** `assets/audio/WatBot_Final_Audio_Mix.wav` (`48 kHz` stereo, `-14.1 LUFS` integrated, `-1.9 dBFS` true peak, `0` clipping).
- **Re-rendering:** Run `hyperframes check` followed by `hyperframes render --quality delivery` inside either `WatBot_Video_Project/` or `WatBot_Video_Project/feed_4x5/`.
