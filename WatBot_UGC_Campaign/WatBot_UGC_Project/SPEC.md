# SPEC — WatBot UGC ("10:42 AM at the Desk")

GOAL:    A small-business founder recognizes the morning WhatsApp chaos and leaves convinced that WatBot brings every chat, deal, and AI reply into one calm workspace.
OUTPUT:  HyperFrames, 1080 x 1920, 30 fps
TIME:    30 s x 30 fps = 900 frames; ~94 BPM lo-fi pulse (19 frames per beat)
LOOK:    world 1 (Scenes 01-02, 06): natural sunlit morning oak desk photographs (`ugc-desk-chaos.jpg`, `ugc-desk-calm.jpg`) with warm sunlight vignette (6%);
         world 2 (Scenes 03-05): crisp light-mode WatBot CRM paper `#F8FAFC` / `#FFFFFF` with subtle `#E2E8F0` hairline 1px cards and `#0F172A` slate ink;
         world 3 (Scene 06 finale): clean `#FFFFFF` / `#F0FDF4` sunlit paper stage;
         accent: `#16A34A` / `#25D366` WhatsApp-emerald rationed strictly to active status pills, unread/success badges, highlighted caption keyword, and CTA button;
         typography: Inter 900 display headers at 56-68 px (`-0.025em` tracking), Inter 700 card headings at 30-34 px, Inter 600 UI copy at 28-30 px (never below 28 px), bottom safe-zone captions Inter 800 at 36-42 px on `#0F172A` 88% pill (`y: 1125..1238`, `x: 120..780`);
         shadow: crisp daylight UI elevation `0 12px 32px rgba(15, 23, 42, 0.10)`.
OBJECTS: (1) Matte smartphone in founder's hand showing real morning lock-screen / chat bubbles with realistic timestamp badge `10:42 AM`;
         (2) WatBot Shared Team Inbox panel (`Rahul Sharma`, `Enterprise` tag, `Assigned: Neha · Sales`);
         (3) WatBot Sales Pipeline Kanban two-column card (`Qualified` -> `Proposal Sent`, deal `Apex Retail · 25 Seats` sliding horizontally);
         (4) WatBot AI Assistant draft box (`Knowledge Base: Pricing & Plans FAQ` matched + `Approve & Send` primary emerald button);
         (5) Official `watbot-logo.png` + `watbot-icon.png` in natural aspect ratio (`By Sell Tech IND. Productions`).
MOTION:  enter: cubic-bezier(0.16, 1, 0.3, 1) (8-12 frames);
         move/slide: cubic-bezier(0.22, 1, 0.36, 1) (12-16 frames);
         press/tap feedback: scale 0.96 -> 1.0 over 6 frames;
         handheld desk drift: subtle 1.0 -> 1.035 scale over shot duration;
         never fade-slide everything uniformly; never move text while being read.
SHOTS:   S01 [0-120f | 0.0-4.0s] Frame 0 opens immediately on sunlit desk + phone (`10:42 AM` stamp + `Rahul Sharma: Hey, price for 25 seats?`); subtle handheld push-in + incoming ping; cuts cleanly on Beat.
         S02 [120-270f | 4.0-9.0s] Three urgent WhatsApp notifications stack rapidly (`Priya Verma`, `Amit Mehta`, `Neha Gupta`) with `4 UNREAD` badge tremor -> tap swipe opens WatBot.
         S03 [270-480f | 9.0-16.0s] Crisp light-mode WatBot Shared Team Inbox fills safe frame; `Rahul Sharma` selected, tagged `Enterprise`, assigned to `Neha · Sales` with tactile click ring.
         S04 [480-615f | 16.0-20.5s] WatBot Sales Pipeline Kanban view; `Apex Retail · 25 Seats` deal card glides horizontally from `Qualified` into empty top slot of `Proposal Sent`.
         S05 [615-774f | 20.5-25.8s] WatBot AI Draft panel matches `Pricing & Plans FAQ`, streams crisp draft reply, user taps `Approve & Send`, green `Sent` confirmation lands.
         S06 [774-900f | 25.8-30.0s] Cuts to sunlit tidy founder desk (`ugc-desk-calm.jpg`) with `Calm mornings. Faster replies.` wiping cleanly to white/emerald WatBot end card (`watbot-logo.png`, `Chat. Automate. Grow.`, `watbot.selltechindproductions.in`, `By Sell Tech IND. Productions`), holding still for 1.8s.
BANNED:  dark void backgrounds with floating neon glows/particles, serif cream-paper template, glassmorphism blur cards over emptiness, 3-cards-in-a-row, side-by-side KPI grids, tiny unreadable (<28px) UI copy, text/UI outside safe zone (`x: 120..780`, `y: 288..1248`), docked corner logos, fabricated ROI claims.
QA:      Check frames at 0.3s (Hook Frame 0/early), 6.2s (Notification stack), 12.8s (Shared Inbox assign), 18.2s (Kanban glide), 23.8s (AI KB Draft & Send), 28.8s (End Card hold).
