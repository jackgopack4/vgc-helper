# VGC Battle Helper

Suggests which Pokémon to bring and what to do each turn in VGC doubles. The core targets Snap SPECS (Lens Studio); the CLI runs it on a computer.

## Setup

Tested with Node 24.

```sh
npm install
npm test
```

## Commands

| command | does |
| --- | --- |
| `npm run cli` | interactive battle advisor. Flags: `--profile cli\|device`, `--level beginner\|intermediate\|worst`, `--view actual\|worst`, `--json`, `--cold` |
| `npm run -s cli -- --cold < fixtures/cli/walkthrough.txt` | plays the scripted walkthrough battle |
| `npm run eval:replays -- --run-id <id>` | scores the engine against the replay fixtures |
| `npm run replays:fetch -- --count <n>` | downloads and anonymizes public replays |
| `npm run data:build` | rebuilds the game data |
| `npm run typecheck`, `npm run lint` | static checks |
| `npm run coverage:report` | rebuilds `COVERAGE.md` |

## Layout

- `packages/vgc-core`: engine, with no platform I/O
- `tools`: CLI, replay parser and data scripts
- `fixtures`: test inputs, including anonymized replays
- `.claude`: plans and handoffs

## Results and limits

- [PHASE0-RESULTS.md](PHASE0-RESULTS.md)
- [PHASE1-RESULTS.md](PHASE1-RESULTS.md): replay evaluation
- [COVERAGE.md](COVERAGE.md): which moves, abilities and items are modelled

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). Third-party code and data keep their own licenses: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Pokémon names belong to their owners; this license grants no rights to them.
