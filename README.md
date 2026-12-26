# HyperFrames Lite — DaVinci Resolve Studio 21.0.4

Lightweight native **DaVinci Resolve Studio Workflow Integration Plugin** + **Fusion Title Macros (`.setting` / `.drfx`)** for viral captions and hooks on macOS (Apple Silicon M2). Every inserted caption remains 100% editable in the DaVinci Resolve Edit Page **Inspector**.

## Project Layout

```text
HyperFramesLite/
├── plugin/
│   └── HyperFramesLite/
│       ├── manifest.xml       # Resolve Studio Workflow Integration registration
│       ├── package.json       # Bundled Electron app config (zero paid/external dependencies)
│       ├── main.js            # Electron main process + WorkflowIntegration.node bridge
│       ├── preload.js         # Context-isolated IPC bridge for Resolve 21 Electron
│       ├── index.html         # Dark-mode Resolve UI with live preview & preset cards
│       └── renderer.js        # Preset controls + "Insert at Playhead" workflow
├── templates/
│   ├── Edit/Titles/HyperFramesLite/
│   │   ├── Hormozi Pop.setting
│   │   ├── Clean Minimal.setting
│   │   └── Neon Glow.setting
│   └── HyperFramesLite.drfx   # Optional 1-click Resolve Template Bundle
└── install_macos.sh           # Interactive macOS installer script
```

## Included Native Fusion Title Presets

1. **Hormozi Pop** (`Hormozi Pop.setting`) — Heavy `Arial Black` lettering, thick black outline + soft drop shadow, and an 8-frame spring overshoot pop-in scale animation.
2. **Clean Minimal** (`Clean Minimal.setting`) — `Avenir Next Demi Bold` over an auto-sizing translucent rounded pill box with a 12-frame cubic slide-up and fade.
3. **Neon Glow** (`Neon Glow.setting`) — `Avenir Next Heavy` with dual-radius Gaussian neon bloom linked directly to your chosen Highlight Color.

## Important Edit Page Note (Video Track 2 Overlay)

In DaVinci Resolve Studio 21.0.4, `Timeline.InsertFusionTitleIntoTimeline()` always inserts onto whichever track holds the Edit Page's **Destination Track Selector** (the orange `[V1]` pill in the timeline track header):

- HyperFrames Lite automatically creates, unlocks, and enables **Video Track 2 (`V2`)** if your timeline only has `V1`.
- Click the orange **`[V1]`** destination patch onto **`V2`** (or press **`Option + 2`** on macOS) once on the Edit Page so every title overlays cleanly onto **Video Track 2** without splitting footage on `V1`.
