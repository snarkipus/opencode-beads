// Diagnostic preload for the two focused tests. Do not print arguments or environment.
const spawn = Bun.spawn;
const spawnSync = Bun.spawnSync;
function label(command: unknown) {
  const executable = Array.isArray(command) ? String(command[0]).split(/[\\/]/).at(-1) : undefined;
  const operation = Array.isArray(command) && executable === "tar" ? ` ${command[1]}` : "";
  return `${executable ?? "unknown"}${operation}`;
}
let sequence = 0;
Bun.spawn = ((...args: Parameters<typeof spawn>) => {
  const id = ++sequence;
  const start = performance.now();
  console.error(`[spawn ${id}] start ${label(args[0])}`);
  const child = Reflect.apply(spawn, Bun, args) as ReturnType<typeof spawn>;
  void child.exited.then((code) => {
    console.error(`[spawn ${id}] exit ${code} after ${(performance.now() - start).toFixed(1)}ms`);
  });
  return child;
}) as typeof spawn;
Bun.spawnSync = ((...args: Parameters<typeof spawnSync>) => {
  const id = ++sequence;
  const start = performance.now();
  console.error(`[spawn ${id}] start ${label(args[0])}`);
  try {
    return Reflect.apply(spawnSync, Bun, args);
  } finally {
    console.error(`[spawn ${id}] returned after ${(performance.now() - start).toFixed(1)}ms`);
  }
}) as typeof spawnSync;
