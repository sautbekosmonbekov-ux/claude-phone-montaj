# Phone montage — instructions for Claude

The user works **only from a phone** (Claude app → Code tab, cloud session). They cannot open files, run commands
or see a terminal. Talk to them in **Kyrgyz**, short and simple, no technical words. Never ask them to type commands.

## What the user sends
1. A **Google Drive link** to a vertical video (or a direct link).
2. Optionally the **text of what they say** in the video (their script). Kyrgyz speech recognition is weak,
   so this text is what makes subtitles correct.
3. Optionally wishes: subtitle colour (yellow / blue / white), position, "don't cut pauses", file name.

If the link or text is missing, ask for it once, in one short message.

## Steps
1. Check tools: `ffmpeg -version` and `python -c "import faster_whisper, gdown"`.
   If something is missing: `bash setup.sh` (needs sudo/root; the environment setup script normally does this).
2. Prepare: `python scripts/montaj.py prepare --url "<link>"`
   - Add `--lang ru` if the speech is Russian. For Kyrgyz leave it empty (auto) — timings are still good,
     only the words are wrong.
   - If download fails: the Drive file must be shared as "Anyone with the link". Tell the user exactly that,
     in Kyrgyz: «Drive'да файлды басып → Бөлүшүү → "Все, у кого есть ссылка" кылып, шилтемени кайра жибериңиз».
   - If the network blocks Google Drive, tell the user to add these domains in the environment's
     **Allowed domains** (or choose Full network): `drive.google.com`, `drive.usercontent.google.com`,
     `*.googleusercontent.com`, `huggingface.co`, `*.huggingface.co`, `*.hf.co`.
3. **Fix the subtitle text** in `work/lines.json`:
   - Each item is `{"text", "s", "e"}`. Keep `s` and `e` exactly. Rewrite only `text`.
   - Use the user's script: walk through the lines in order and put the correct Kyrgyz words for each time span
     (2–3 words per line, max ~18 characters). Correct spelling: ң ү ө.
   - No script given → fix obvious recognition mistakes as best you can and tell the user subtitles may need checking.
   - Do not add emojis or punctuation at line ends except `?` and `!`.
4. Render: `python scripts/montaj.py render --name <short-latin-name>`
   - Options: `--style yellow|blue|white`, `--pos 0.72` (0 = top, 1 = bottom), `--no-cut` (keep pauses).
   - The output is kept under 95 MB so it fits on GitHub.
5. Check: grab 2–3 frames (`ffmpeg -ss <t> -i output/<name>.mp4 -frames:v 1 work/check_<t>.jpg`) and look at them:
   subtitles readable, inside the frame, not over the face. Fix and re-render if needed.
6. Deliver: `git add output/<name>.mp4 && git commit -m "montaj: <name>" && git push`.
   Then tell the user in Kyrgyz how to get it:
   «Видео даяр ✅ GitHub'да ачыңыз → output папкасы → <name>.mp4 → ⋯ → Download (Жүктөө). Видео галереяңызга түшөт.»
   Also give the direct link: `https://github.com/<owner>/<repo>/raw/<branch>/output/<name>.mp4`
   (read owner/repo/branch from `git remote -v` and `git branch --show-current`).
7. Clean up old outputs on request only — never delete the user's videos without asking.

## Editing rules (house style)
- Start on the first spoken word; cut long pauses (the script does this).
- No music, no filters, no colour changes unless the user asks.
- Keep the original quality and frame size (vertical 9:16).
- Subtitles: big, bold, italic, upper case, 2–3 words, the spoken word highlighted.

## Limits to keep in mind
- Commands are limited to ~10 minutes. For long videos (> 3 min) render in parts or tell the user it may take longer.
- Files over 100 MB cannot be pushed to GitHub — the script prevents this by lowering bitrate.
