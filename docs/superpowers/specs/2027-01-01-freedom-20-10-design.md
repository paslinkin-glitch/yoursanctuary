# Freedom 2.0 isolated playback experiment
Approved in chat: 30 scenes, a choice on scene 20 before 21, Trickster as editorial contrast, existing player frozen.
- Approach: opt-in experiment in a branch from audited main 944565c; reuse actual app shell and existing player API, never modify player.js, buffer.js, audio.js or existing S3 assets.
- Alternatives: modifying the engine or copying older lab engine would undermine verified playback. Not selected.
- Use existing authorized catalogue for technical validation only. Editorial replacement and licensing are separate gates.
- Precompute 19 contrasting scenes + an exact lake clip with two reviewed hotspot polygon centers from interactive lab v2 + 10 remaining unique scenes. Choose the order of the last ten once, with water vs mountain (space) leading. Ordinary forward swipe chooses the default. Backward revisits retain their order. Do not prewarm any undecided scene 21.
- Overlay appears only once scene 20 is ready, with no extra scene or blocking modal. No third video, engine reset, extra decoder, audio restart or auto navigation.
- Test only, no live deployment; disable analytics and service-worker registration for the experimental mode. Retain default behavior when flag absent.
