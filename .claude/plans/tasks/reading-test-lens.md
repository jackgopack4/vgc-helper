# Feature: a Lens that tests how well SPECS hear Pokémon names

Design: "The reading test" in `plans/voice-input-research.md`. Read that section and "Decisions from the user" first. It is a test tool, not product UI.

**Build** one script, `lens/Assets/Scripts/Test/VgcReadingTest.ts`, and a list, `lens/Assets/Scripts/Test/reading-list.ts`.
- One panel shows one prompt. `AsrModule` runs all the time; results belong to the prompt on screen. It goes on after a final result and 1.5 s of quiet, or with a pinch. Buttons: redo, skip. **The user holds the controller in one hand:** everything must work with a single pinch of either hand, never two hands.
- Blocks: 1 game muted, 2 game sound on, 3 settings (silence 500 ms; `HighSpeed`; candidate names in `textBefore`). A start screen chooses the block. Baseline: `HighAccuracy`, 750 ms, language `en`.
- The list is fixed and comes from the design's rule. Leave the user's own team out of the repository: name a git-ignored file it can be read from, and work without it.
- One log line of JSON for each reading: prompt id and text, block, settings, every result (`text`, `isFinal`, ms since the prompt appeared), errors, redo or skip. Log lost sessions and prompts with no result too: they count as failures. **No audio and no camera.** Write the format in the handoff, for the scorer.
- Progress goes to the persistent store after every prompt, and a restart goes on from there: taking the glasses off closes the Lens.

**Limits.** Use the MCP tools for Lens Studio, never raw HTTP. Do not rename or remove anything in the scene; add one object, disabled by default, and keep `Scene.scene`'s diff as small as possible. Nobody else may edit the Lens project meanwhile. If Lens Studio shows unsaved changes before you start, stop and ask. **Do not push to the glasses in this task:** the user wants the push, but must be wearing them, and the planner arranges it.

**Check** in the Lens Studio preview: the prompts advance, the log lines are complete, and a restart resumes. If speech does not work in the preview, say so, and test the flow with made-up results.

**Done:** ready for a push to the glasses, with a short list of what the user will do and see.
