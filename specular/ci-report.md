# Incremental CI report

All 39 unresolved findings of the previous version are fixed: each old trigger was taken again on the new source, by a real trace replayed in the model or by a regression test that fails on the old source. The fixes bring in or leave open 17 reproduced defects: 2 High, 10 Medium, 5 Low. One more is masked. The most serious: a leaderboard message that is wrongly skipped (MC-23), and a started game that is replaced after failed reads at launch (MC-24). CR-D-52 needs two browser tabs. The model was rebuilt for the update, and corrected twice after confirmation (CR-3, CR-5).

CI verdict: **FAIL**. Reproduced bugs: 17; other unresolved findings: 1; other dispositions: 39.

[Findings and evidence](findings.md) · [Severity](severity.md)

## Validation limits

- Nine searches ended at their time limit without a violation and are not proofs: MC, MC_hunt_baseline, MC_hunt_s2_shared_slot, MC_hunt_s4_queue, MC_hunt_s8_clock, Update_full_rest, Update_focus, Update_discharge, Update_s5_late_read_rest.
- CR-1, CR-2, CR-7 and the CR-D findings lie outside the model; they were confirmed by tests of the app code only.
- Two browser tabs and two devices were read and tested, not modeled.
- No phone, emulator or production leaderboard was used. The app ran in Jest, partly in Chromium, against local stand-ins for storage and notifications, and a stub of the leaderboard server; only MC-26 was also tested on a local PocketBase.
- A re-created Android activity was simulated as an unmount and a mount in one JavaScript runtime.
