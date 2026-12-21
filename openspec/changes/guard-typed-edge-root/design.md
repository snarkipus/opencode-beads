## Decisions

A dependency list identifies neighbors but cannot prove which root Beads resolved. Authorize `show` and `dep list` together, then require one exact root before listing. This costs one read and does not make the pair an atomic snapshot. Keep `find` parent filters literal: they select rows without asserting the parent exists.
