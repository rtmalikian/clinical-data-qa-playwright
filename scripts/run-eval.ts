import { runEval } from '../src/eval/runEval.ts';

const report = await runEval();
console.log(JSON.stringify(report, null, 2));
console.log(report.pass ? '\nEVAL PASS' : '\nEVAL FAIL');
process.exit(report.pass ? 0 : 1);
