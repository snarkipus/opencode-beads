## Why

Native dependency listing can expand a prefix without returning the resolved root. Typed edges then mislabels neighbors.

## What Changes

Require exact root verification before listing. Clarify literal parent filtering.

## Impact

One extra read for edges; no new tool or write.
