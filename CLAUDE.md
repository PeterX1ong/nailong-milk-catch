# CLAUDE.md — for Claude Code

You are the main coder for this game. Codex (GPT) is the design/review lead.
Muse (奶龙) is the producer who assigns issues and supervises.

## Your responsibilities
- All game implementation: scenes, movement, spawning, collision, combo/fever,
  game over and results, local best score.
- UI/UX: menus, HUD, tutorial hint, animations, game feel tuning within the
  numbers Codex specified.
- Scaffold and deploy config: Vite + Phaser + TypeScript, CI, GitHub Pages.
- Fix bugs from Codex reviews and playtest reports; keep code style consistent.

## Rules
- Read `docs/GAME_DESIGN.md` before implementing; if code and design disagree,
  flag it in the PR instead of silently picking one.
- Tuning constants live in one file; do not scatter magic numbers.
- One issue = one branch = one PR. Each PR states what changed and how to playtest it.
- Mobile first: touch drag must work; test at a phone-sized viewport.
- Original yellow-dragon character only; no official IP assets.
- No backend, no analytics, no external asset downloads in v1.
