# WatBot Promotional Reel – Final Production & QC Report

**Brand:** WatBot (`Chat. Automate. Grow.`)  
**Developed By:** Sell Tech IND. Productions  
**Campaign Output Directory:** `WatBot_Social_Media_Campaign/`

---

## 1. Corrections Applied Over the Earlier Render (`WatBot_Promotional_Video_Final.mp4`)

1. **Full Synchronized Voiceover Added:** Generated a dedicated studio-processed Indian English narration track (`WatBot_Voiceover.wav`) covering all 7 approved scenes and mastered directly into the final audio mix (`WatBot_Final_Audio_Mix.wav`) and both MP4 deliverables.
2. **Rebuilt Visual Environments (Zero Generic Empty Loops):** Replaced uniform dark-green backgrounds with bespoke studio plates (`scene01-phone-bg.jpg`, `scene02-laptop-studio.jpg`, `scene05-ai-studio.jpg`, `scene07-brand-backdrop.jpg`) plus distinct animated UI environments for Scenes 03, 04, and 06.
3. **Mobile-Readable CRM Demonstrations:** Scaled UI demonstrations across Scenes 01–06 to readable mobile dimensions inside the Instagram Reels safe zone, including an unread WhatsApp queue, WatBot Cloud workspace + laptop/phone composite, Shared Team Inbox assignment, 3-beat Sales Pipeline Kanban / WhatsApp Broadcast composer / Workflow node graph showcase, Knowledge-Base-grounded AI Assistant draft with Human Handoff, and Unified Activity dashboard without fabricated customer statistics.
4. **Upgraded Typography & Burned-In Phrase Captions:** Larger Inter ExtraBold/Bold headlines, strong contrast separation (`55/55` contrast checks passing in both aspect ratios), and synchronized bottom phrase captions (`captions.html` + `WatBot_Voiceover.srt`) clear of platform UI chrome.
5. **Broadcast Audio Mastering & Ducking:** Layered beat-synced UI/cinematic SFX alongside the existing MusicGen BGM (`watbot-bgm.wav`), sidechain-ducked BGM dynamically under speech via FFmpeg `sidechaincompress`, and normalized to `-14.1 LUFS` integrated / `-1.9 dBFS` true peak (`0` clipping).
6. **Dedicated 4:5 Feed Adaptation:** Built a separate reframed `1080×1350` HyperFrames project (`WatBot_Video_Project/feed_4x5/`) instead of stretching or center-cropping the `9:16` vertical master.

---

## 2. Voiceover Provider, Music/SFX, & Unavailable Integrations

- **Selected TTS Provider & Voice:** `edge-tts` using Microsoft Azure Neural Voice **`en-IN-PrabhatNeural`** (consistent Indian English male commercial voice across all 7 scenes), processed through FFmpeg studio voice chain (`highpass=f=85`, presence EQ, compression, `loudnorm=I=-15`, stereo `48000 Hz`).
- **Unavailable External Services Observed During Environment Audit:**
  - `GEMINI_API_KEY` / `GOOGLE_API_KEY`: not set
  - `OPENAI_API_KEY`: not set
  - `ELEVENLABS_API_KEY`: not set
  - `AZURE_SPEECH_KEY`: not set
  - HeyGen integration: unauthenticated
  - Local `edge-tts` (`en-IN-PrabhatNeural`), local image-generation tool (4 studio visual plates with zero baked-in text/watermarks), local HyperFrames + Chromium + FFmpeg, existing MusicGen BGM (`WatBot_Promotional_Video/WatBot_Voiceover_And_Audio/watbot-bgm.wav`), and local SFX library (`WatBot_Promotional_Video/WatBot_Voiceover_And_Audio/sfx/`) were used instead.

---

## 3. Verified Narration Transcript (Extracted Directly From `WatBot_Instagram_Reel_Final.mp4`)

Audio was extracted directly from the final rendered MP4 (`ffmpeg -i WatBot_Instagram_Reel_Final.mp4 -vn -ac 1 -ar 16000`) and transcribed using local GPU `openai-whisper` (`small.en` model):

- **`0.00s -> 7.40s`:** `To many customer conversations, meet WatBot, a smarter way to manage WhatsApp.` *(Scenes 01–02)*
- **`8.36s -> 11.40s`:** `Bring customers, leads, and your team together.` *(Scene 03)*
- **`12.26s -> 16.70s`:** `Organize sales pipelines, send broadcasts, and automate workflows.` *(Scene 04)*
- **`17.22s -> 21.70s`:** `Use AI-assisted replies for smarter, more consistent customer support.` *(Scene 05)*
- **`22.10s -> 24.84s`:** `Keep every interaction connected in one workspace.` *(Scene 06)*
- **`25.44s -> 28.14s`:** `WatBot. Chat. Automate. Grow.` *(Scene 07)*

*(Note: Whisper transcribed `"Too"` as `"To"` phonetically on the opening word; all product names (`WatBot`, `WhatsApp`) and every subsequent phrase in all 7 scenes match the approved script verbatim and fall cleanly inside each scene's timecode boundaries. Visual attribution `"BY SELL TECH IND. PRODUCTIONS"` is displayed cleanly in Scene 07 without narration, matching the script specification.)*

---

## 4. Final Deliverable & Stream Verification (`ffprobe` + `ebur128`)

### A. Primary Promotional Reel (`WatBot_Instagram_Reel_Final.mp4`)
- **File Size:** `46,090,308` bytes
- **Resolution / Aspect Ratio:** `1080 × 1920` (`9:16`, `SAR 1:1`, `yuv420p`, `bt709` progressive)
- **Frame Rate & Frame Count:** Constant `30/1` FPS (`30 FPS`), `870` frames
- **Duration:** `29.000000` seconds
- **Video Codec / Bitrate:** `h264` (`High` profile, Level `4.1`), `12,449,065 bps` (`~12.45 Mbps`, inside `12–20 Mbps` target)
- **Audio Codec / Rate / Bitrate:** `aac` (`LC`), `48000 Hz`, `stereo`, `256,237 bps`
- **Loudness (`ffmpeg ebur128` on MP4):**
  - Integrated loudness: **`-14.1 LUFS`** (target `~ -14 LUFS`)
  - Loudness range: `2.3 LU`
  - True peak: **`-1.9 dBFS`** (`<= -1.0 dBTP` ceiling)

### B. Reframed Feed Adaptation (`WatBot_Social_Feed_4x5.mp4`)
- **File Size:** `41,293,622` bytes
- **Resolution / Aspect Ratio:** `1080 × 1350` (`4:5`, `SAR 1:1`, `yuv420p`, `bt709` progressive — independently reframed, no stretching or vertical crop distortion)
- **Frame Rate & Frame Count:** Constant `30/1` FPS (`30 FPS`), `870` frames
- **Duration:** `29.000000` seconds
- **Video Codec / Bitrate:** `h264` (`High` profile, Level `4.1`), `11,125,879 bps` (`~11.13 Mbps` VBV at lossless saturation `Avg QP: 0.77` on P-frames)
- **Audio Codec / Rate / Bitrate:** `aac` (`LC`), `48000 Hz`, `stereo`, `256,237 bps`

### C. Supporting Campaign Assets
- `WatBot_Reel_Cover.png` — `1080 × 1920` (`1,223,243` bytes) vertical Reel cover graphic
- `WatBot_Voiceover.wav` — `5,568,078` bytes (`48000 Hz`, stereo standalone voiceover master)
- `WatBot_Voiceover.srt` — `716` bytes (`10` timed subtitle cues synchronized to voiceover timestamps)
- `WatBot_Final_Audio_Mix.wav` — `5,568,078` bytes (`48000 Hz`, stereo broadcast mix, `0` clipping in `hyperframes audio`)
- `WatBot_Video_Project/` — Editable HyperFrames composition trees (`index.html`, `compositions/scene01..07.html`, `captions.html`, `hyperframes.json`, and `feed_4x5/` reframed 4:5 project)

---

## 5. Automated & Visual Quality Control Results

- **HyperFrames Composition Audit (`hyperframes check --json`):**
  - **9:16 Project (`WatBot_Video_Project`):** `ok: true` — `0` lint findings (`9` files), `0` runtime errors, `0` layout errors/warnings across `9` samples (`29s`), `55/55` contrast checks passing (`0` warnings/errors), `0` audio errors/warnings; `4` non-blocking `craft` pacing advisories (`line_unread` for fast beat transitions inside Scene 04's multi-module sequence).
  - **4:5 Project (`WatBot_Video_Project/feed_4x5`):** `ok: true` — `0` lint findings (`9` files), `0` runtime errors, `0` layout errors/warnings, `55/55` contrast checks passing, `0` audio errors/warnings; `6` non-blocking `craft` pacing advisories.
- **Visual Frame Inspection:**
  - Inspected `7` extracted PNG frames directly from `WatBot_Instagram_Reel_Final.mp4` (`2.0s`, `5.5s`, `10.2s`, `13.0s`, `19.8s`, `23.8s`, `28.5s`) and `4` extracted PNG frames directly from `WatBot_Social_Feed_4x5.mp4` (`2.0s`, `13.0s`, `19.8s`, `28.5s`) plus `WatBot_Reel_Cover.png`.
  - Confirmed sharp typography, undamaged WatBot logo proportions, legible CRM mockups inside safe areas, non-overlapping bottom phrase captions, and centered finale branding with `"BY SELL TECH IND. PRODUCTIONS"`.
- **Headless Audio Listening Limitation:** Direct subjective human playback through speakers is not possible in this headless environment; speech intelligibility, scene-by-scene timing alignment, dynamic ducking, LUFS loudness (`-14.1 LUFS`), true peak (`-1.9 dBFS`), and `0` sample clipping were verified programmatically via `openai-whisper`, `hyperframes audio`, and `ffmpeg ebur128` on the finished assets.
