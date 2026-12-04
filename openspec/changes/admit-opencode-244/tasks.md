## 1. Prepare the candidate

- [x] 1.1 Apply the assessed test-only fixture correction. Verify tests, typecheck and package smoke against exact SDKs 2.4.3 and 2.4.4; retain the pinned-floor regression suite.
- [x] 1.2 Extend candidate registration, diagnostics and optional SDK peer admission to exact stable 2.4.4. Verify registration and diagnostics use the same selector, prior admissions, refusal of unlisted versions and prereleases, and package smoke through the new admitted path. Freeze the candidate archive and record its identity.

## 2. Qualify and reconcile

- [ ] 2.1 With separate live-run authorization, exercise registration, typed read, denied write, Stop with late approval, reopen/replay and child handoff on exact native 2.4.4 using the frozen package. Record case results, route and cleanup. Stop on failure; do not advertise support from SDK evidence alone.
- [ ] 2.2 After native acceptance, reconcile compatibility evidence, user docs, changelog and reviewed-version marker; resolve predecessor ordering and synchronize the canonical spec. Verify strict OpenSpec and ordinary repository checks. Do not publish or upgrade an operator host.
