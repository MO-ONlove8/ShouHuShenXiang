// Creator 3.8.8 duplicates this runtime-bridge transport warning in the asset and main logs.
// Match only that entire warning. Import/script failures and wrong exit codes remain fatal.
const telemetry=/^(?:Warn: \[Assets\] |\d{4}-\d\d-\d\d \d\d:\d\d:\d\d - warn: )\[RB\] Build statistics diagnostic\. stage=init(?:-retry-[23]-of-3)? reason=transport type=Error sdk=\d+:\d+$/;
export function editorFailures(log) {
  return log.filter(line=>/Importer exec failed|Missing class|\berror\b/i.test(line)&&
    !telemetry.test(line.trim())&&!line.includes(' - debug: Error: Exit process with code:null, signal:SIGTERM in task build-script'));
}
