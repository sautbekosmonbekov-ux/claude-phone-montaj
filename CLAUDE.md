# Phone montage — instructions for Claude

The user works **only from a phone** (Claude app → Code tab, cloud session). They cannot open files, run commands
or see a terminal. Talk to them in **Kyrgyz**, short and simple, no technical words. Never ask them to type commands.

## What the user sends
1. A **Google Drive link** to a vertical video (or a direct link).
2. Optionally the **text of what they say** (their script). Kyrgyz speech recognition is weak, so this text
   is what makes on-screen words correct. If it is missing, work from the recognition and keep on-screen text short.
3. Optionally wishes: accent colour, their @name for the cursor tag, "simple subtitles only", file name.

**Default = MOTION mode** (kinetic text + effects + sounds, like modern Reels designers).
Use SIMPLE mode (`render`) only if the user asks for "жөн гана субтитр" / simple subtitles.

## Setup checks (once per session)
- `ffmpeg -version`, `python -c "import faster_whisper, gdown"` → if missing: `bash setup.sh`.
- Motion mode: `cd motion && npm install` (first time only, ~1 min).
- Network: if a download is blocked, ask the user (in Kyrgyz) to approve the environment change. Needed hosts:
  `drive.google.com`, `drive.usercontent.google.com`, `*.googleusercontent.com`,
  `huggingface.co`, `*.huggingface.co`, `*.hf.co`, `*.xethub.hf.co`, `us.aws.cdn.hf.co`,
  `storage.googleapis.com` (Remotion's headless Chrome), plus package managers (npm, pip, apt).

## Steps — MOTION mode
1. `python scripts/montaj.py prepare --url "<link>"` (add `--lang ru` for Russian speech; Kyrgyz → leave empty).
   Download fails → «Drive'да файлды басып → Бөлүшүү → "Все, у кого есть ссылка" кылып, шилтемени кайра жибериңиз».
2. Fix the text in `work/lines.json` (keep `s`/`e`; use the user's script; correct Kyrgyz spelling ң ү ө).
3. `python scripts/montaj.py cut` → `work/cut.mp4` (pauses removed) + `work/cut_lines.json` (times on the new clock).
4. **Write `work/timeline.json`** from `cut_lines.json` (times in seconds on the cut clock):
   ```json
   {
     "accent": "#FFD21F",
     "name": "@username",
     "events": [
       {"type": "text", "t": 0.1, "d": 2.4, "y": 0.62, "box": true,
        "lines": [[{"w": "бул", "s": "small"}, {"w": "ЖӨНӨКӨЙ", "s": "big", "accent": true}], [{"w": "монтаж", "s": "mid"}]]},
       {"type": "zoom", "t": 0.1, "d": 2.6, "scale": 1.12},
       {"type": "pill", "t": 3.0, "d": 2.0, "text": "Claude Code", "y": 0.42},
       {"type": "cursor", "t": 6.0, "d": 2.0, "x0": 0.9, "y0": 0.85, "x1": 0.55, "y1": 0.62},
       {"type": "title", "t": 9.0, "d": 2.2, "text": "3 КАДАМ", "sub": "баары телефондон"},
       {"type": "sfx", "t": 12.0, "d": 1, "file": "ding"}
     ]
   }
   ```
   Event types:
   - `text` — kinetic words. Each line is a list of words; `s`: `big` (key word, upper case), `mid`, `small` (italic linking word);
     `accent: true` = accent colour; `script: true` = handwritten font; `box: true` = designer selection frame + cursor tag around accent words;
     `y` = vertical centre (0 top … 1 bottom, keep 0.55–0.7 so it sits on the chest, never on the face).
   - `pill` — small white badge (`text`, `x`, `y`). `cursor` — cursor with the user's @name moving from (x0,y0) to (x1,y1) and clicking.
   - `zoom` — punch-in on the video (`scale` 1.08–1.2, optional `x`,`y` focus). `title` — full-screen card over blurred video (`text`, `sub`).
   - `sfx` — extra sound: `pop`, `click`, `whoosh`, `ding`, `type`, `rise`. Each event already gets a default sound
     (text→pop, pill→click, cursor→click, zoom→whoosh, title→rise, scene→whoosh); set `"sfx": null` to mute one or `"sfx": "ding"` to change it.
     **Only if `motion/public/sfx/pack/` exists** (the owner's private copy): 189 more sounds, `"sfx": "pack/whoosh/short2.mp3"` —
     list with durations in `motion/public/sfx/pack/INDEX.md`. In the public template it is absent: use only the 6 built-in sounds.
   - `scene` — one of the 32 library animations (see «Animation library» below): `{"type":"scene","src":"23","t":4,"d":3,"mode":"split"}`.
     `mode`: `full` (full-screen insert, the speaker is hidden), `split` (animation in the top half, the speaker slides into the
     lower half — set `faceY` = face height in the original, e.g. 0.3), `pip` (small rounded card top-right). `from` = start
     second inside the animation. Keep `d` ≤ the scene length (catalog `dur`). Render it first with `montaj.py scene` (below).
   Style rules (this is what makes it look professional):
   - Hook in the first 0–3 s: a `text` with a big accent word + `box`, plus a `zoom`.
   - Not subtitles: only **2–4 key words** of a sentence, not every word. One `text` event every ~3–6 s, `d` 2–3 s.
   - Mix sizes in one block: one `big` accent word + `small` linking words. Numbers (prices, %, counts) → `big` + accent or a `title`.
   - Something visual every 3–6 s (text / pill / cursor / zoom); events must not overlap except `zoom`.
   - One accent colour per video (`#FFD21F` yellow default; `#1E7BFF` blue, `#FF7A1A` orange, `#7CFF4F` lime, `#B44CFF` violet).
   - Last 2–3 s: a short CTA pill (e.g. «Шилтеме профилде 👆») or nothing.
   - **Never cover the product.** If the person holds or shows a product (clothes, food, a phone, a car…), find where it is
     (look at 2–3 frames of `work/cut.mp4`) and put `text` above it — usually `y` 0.40–0.48, between the face and the product —
     or use small `pill`s at the side. Same for the face: nothing between `y` 0.15 and 0.35 if the face is there.
   - Line width: at most ~12 characters for a `big` word line; long words go `mid`. The renderer shrinks lines that are too wide,
     but short lines look better.
   - Never invent facts: no phone numbers, prices, addresses or promises the user did not say or write.
     A pill like «Заказ — төмөнкү номерге» is only allowed if the number itself is shown too.
   - `zoom` max 1.15 (the user dislikes strong zoom).
5. `python scripts/montaj.py motion --name <short-latin-name>` (≈2–5 min for 30–60 s of video).
6. Check 3–4 frames: `ffmpeg -ss <t> -i output/<name>.mp4 -frames:v 1 work/check_<t>.jpg` and look at them
   (text readable, not on the face, nothing cut off). Fix `timeline.json` and re-run step 5 if needed.

## Animation library (32 Apple-style scenes, 1080x1920)
- `library/catalog.jpg` — numbered picture of all 32 (send its raw link to the user when they ask «кандай анимациялар бар?»).
  `library/catalog.json` / `library/INDEX.md` — title, length, what it shows, what can be changed. `library/NN-*/spec.md` — details.
- The user picks by number («23-анимацияны 5-секундага кой») or you suggest 1–3 that fit the words (stats → 09/28/29/30,
  reviews → 23, messages → 04/25/31, subscribe/CTA → 08/12/22/32, calendar/date → 21, tasks → 19, money → 27).
- `python scripts/montaj.py scene --id 23` copies it to `work/scenes/23-…/index.html`: replace the sample Russian texts
  (names, numbers, «your.brand») with the user's words in **Kyrgyz** (or their language), keep the HTML structure and timings.
  Then `python scripts/montaj.py scene --id 23 --render` → `motion/public/scenes/23.mp4` (≈1 min per scene). Check one frame.
- `library/styles/` — 3 whole-video styles (read their README before using one when the user names a style).
- Max ~3 scenes per minute of video; leave the hook (0–3 s) on the speaker's face.

## Fonts
`text` events take `"font"`: `montserrat` (default), `oswald`, `body`, `script`, `inter`, `pixel` (pixel/retro).
**Only if `motion/public/fonts/user/` holds them** (the owner's private copy): `futura`, `neutral`, `neutralBold` — the owner
allowed them; use when they ask for «менин шрифтим» or a clean premium look. If the files are missing these names fall back to a
plain font, so never use them in the public template. Check Kyrgyz letters ң ү ө look right in a frame before delivering.

## Steps — SIMPLE mode
`prepare` → fix `work/lines.json` → `python scripts/montaj.py render --name <name>` (`--style yellow|blue|white`, `--pos 0.72`, `--no-cut`).

## Deliver
`git add output/<name>.mp4 && git commit -m "montaj: <name>" && git push`, then tell the user in Kyrgyz:
«Видео даяр ✅ Шилтемени ачып → Download (Жүктөө) басыңыз, видео галереяңызга түшөт.»
Give the direct link `https://github.com/<owner>/<repo>/raw/<branch>/output/<name>.mp4`
(owner/repo from `git remote -v`, branch from `git branch --show-current`).

## House rules
- Start on the first spoken word; long pauses are cut automatically.
- No music, no colour filters unless asked. Keep original quality and 9:16 size.
- Fonts in `motion/public/fonts`, sounds in `motion/public/sfx` and the 32 library scenes are allowed (`fonts/user/` and
  `sfx/pack/` only in the owner's private copy, see above). New fonts/sounds a user adds: use them only if they say so, and
  never commit paid fonts or sounds to a **public** repository.
- Commands are limited to ~10 minutes; for videos longer than ~90 s use `--concurrency 4` and warn it takes longer.
- Never delete the user's videos without asking.
