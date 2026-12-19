// Placeholder body for functions whose implementation lands in a later FP task.
// The arguments are accepted so stubs keep their exact signatures under noUnusedParameters.

/** Always throws `not implemented: <task> <name>`. */
export function notImplemented(task: string, ...args: unknown[]): never {
  void args
  throw new Error(`not implemented: ${task}`)
}
