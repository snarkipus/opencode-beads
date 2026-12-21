## 1. Typed discussion read

- [x] 1.1 Extend the existing CLI contract and continuity tests first, then implement the typed registration, schema, fixed read and validation in the existing adapter. Cover legitimate empty vs missing, exact multiline evidence, exact vs shortened IDs on empty and populated threads, count mismatch, projection and failure redaction, wrong target, malformed or truncated data and permission/Stop behavior. Preserve get and comment contracts.
- [x] 1.2 Reconcile packaged skill, discovery descriptions and integration documentation. Demonstrate projecting the submitted revision and citation without assuming the newest comment is a submission.

## 2. Qualification

- [x] 2.1 Run repository checks, package smoke and strict specifications. Verify native reads at minimum and validated Beads versions in isolated stores. Compare get plus thread with a direct thread read for permission scope and intervening changes.
- [x] 2.2 Exercise fresh unhinted OpenCode sessions with direct shell absent and with scoped CLI available. Require typed discovery and exact recovery of a non-HEAD submission with author, time, comment ID and evidence. Check refusal separately, no bypass or fabricated answer, and unchanged independent readback. Record route choice and limitations for independent review before acceptance.
