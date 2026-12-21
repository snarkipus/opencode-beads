## Decisions

Use id as the dependent and dependsOn as its prerequisite for blocks. Reject self-links. Authorize both exact reads and one native write together; the checks are not atomic. Preserve Beads ownership of conflicts and cycles. A duplicate can return added, so only acknowledge the relation. Reconcile uncertainty with a separate directional read.
