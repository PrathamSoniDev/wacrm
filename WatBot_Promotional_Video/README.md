# WatBot – 29-Second Cinematic SaaS Promotional Video

**Product:** WatBot (`Chat. Automate. Grow.`)  
**Company:** Sell Tech IND. Productions  
**Format:** `1080 × 1920` (9:16 Vertical) · `30 FPS` · `29.00s` (`870` frames) · `H.264 MP4` / `AAC 48 kHz`

---

## Folder Structure

```text
WatBot_Promotional_Video/
├── WatBot_Promotional_Video_Final.mp4      # Final delivery render (1080x1920, 30fps, 29s)
├── WatBot_Thumbnail.png                    # Promotional cover thumbnail (1080x1920)
├── WatBot_Storyboard.md                    # Complete 7-scene timeline, typography & audio cue sheet
├── README.md                               # This guide
├── WatBot_Voiceover_And_Audio/             # Master BGM (MusicGen AI) & synchronized SFX stems
│   ├── watbot-bgm.wav
│   ├── watbot-bgm.mp3
│   ├── sfx/
│   └── AUDIO_CUE_SHEET.md
└── WatBot_Promotional_Video_Project/       # Editable HyperFrames + GSAP HTML project
    ├── index.html                          # Master 29s composition & synchronized audio timeline
    ├── hyperframes.json
    ├── meta.json
    ├── package.json
    ├── compositions/
    │   ├── scene01.html                    # 00:00 - 00:04 The Hook
    │   ├── scene02.html                    # 00:04 - 00:08 Introducing WatBot
    │   ├── scene03.html                    # 00:08 - 00:12 Customer Management
    │   ├── scene04.html                    # 00:12 - 00:17 Sales and Automation
    │   ├── scene05.html                    # 00:17 - 00:22 AI-Powered Communication
    │   ├── scene06.html                    # 00:22 - 00:25 Business Growth
    │   └── scene07.html                    # 00:25 - 00:29 Brand Reveal & CTA
    └── assets/
        ├── brand/                          # Official WatBot logos & dark-surface lockups
        ├── bgm/                            # Processed 48 kHz MusicGen soundtrack
        └── sfx/                            # Curated sound effects
```

---

## How to Reopen, Edit, and Re-Render

All video scenes, animations, typography, and audio timings are stored as clean, editable HTML/CSS/GSAP files inside `WatBot_Promotional_Video_Project/`.

### 1. Prerequisites
- **Node.js** `>= 18` (`npm` / `npx`)
- **FFmpeg** & **FFprobe** installed on `PATH`

### 2. Interactive Visual Studio Preview
Open a terminal inside the editable project directory:

```bash
cd WatBot_Promotional_Video_Project
npx hyperframes preview
```

This launches **HyperFrames Studio** in your browser with frame-accurate timeline scrubbing, audio playback, lane editing, and live hot-reloading.

### 3. Editing Scenes, Copy, or Audio
- **Edit copy, colors, or GSAP motion:** Open any file in `compositions/scene01.html` through `compositions/scene07.html`.
- **Edit scene durations or sound-effect triggers:** Edit `index.html` (`data-start` and `data-duration` attributes on the scene mounts and `<audio>` clips). Ensure total `#root` `data-duration` remains consistent and clips on the same `data-track-index` do not overlap.
- **Swap logo or audio assets:** Replace files inside `assets/brand/`, `assets/bgm/`, or `assets/sfx/` keeping relative paths.

### 4. Validate Before Rendering
Run the HyperFrames verification check to catch timeline, layout, contrast, or safe-zone issues:

```bash
cd WatBot_Promotional_Video_Project
npx hyperframes check
```

### 5. Re-Render Final MP4

```bash
cd WatBot_Promotional_Video_Project
npx hyperframes render --quality delivery --output ../WatBot_Promotional_Video_Final.mp4
```

Verify output container specs if needed:

```bash
ffprobe -v error -show_format -show_streams ../WatBot_Promotional_Video_Final.mp4
```
