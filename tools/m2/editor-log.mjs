// Creator 3.8.8 duplicates this runtime-bridge transport warning in the asset and main logs.
// Match only that entire warning. Import/script failures and wrong exit codes remain fatal.
const telemetry=/^(?:Warn: \[Assets\] |\d{4}-\d\d-\d\d \d\d:\d\d:\d\d - warn: )\[RB\] Build statistics diagnostic\. stage=init(?:-retry-[23]-of-3)? reason=transport type=Error sdk=\d+:\d+$/;
// A successful Creator CLI run can SIGTERM its engine worker on shutdown as
// well as its script worker. Only match a standalone debug message and stack.
const engineShutdown=/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d - debug: Error: Exit process with code:null, signal:SIGTERM in task build-engine(?:\r\s+at [^\r\n]+)*$/;
export function editorFailures(log,exitCode) {
  return log.filter(line=>/Importer exec failed|Missing class|\berror\b/i.test(line)&&
    !(exitCode===36&&engineShutdown.test(line.trim()))&&
    !telemetry.test(line.trim())&&!line.includes(' - debug: Error: Exit process with code:null, signal:SIGTERM in task build-script'));
}
