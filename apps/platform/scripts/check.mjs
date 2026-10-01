// Type-checks compare.ts, prints every alias resolved, and names each pair
// whose generated type differs from the hand-written one. Exits 1 when a
// pair differs or the comparison does not compile.
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const file = fileURLToPath(new URL('./compare.ts', import.meta.url));
const program = ts.createProgram([file], {
  noEmit: true,
  strict: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  skipLibCheck: true,
  lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
});
const diagnostics = ts.getPreEmitDiagnostics(program);
for (const d of diagnostics) {
  console.log(
    'diagnostic:',
    d.file?.fileName ?? '',
    ts.flattenDiagnosticMessageText(d.messageText, '\n'),
  );
}
const checker = program.getTypeChecker();
const differences = [];
for (const statement of program.getSourceFile(file).statements) {
  if (!ts.isTypeAliasDeclaration(statement)) continue;
  const name = statement.name.text;
  if (!/^[DA]_/.test(name)) continue;
  const text = checker.typeToString(
    checker.getTypeAtLocation(statement.name),
    undefined,
    ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias,
  );
  const agrees = name.startsWith('D_')
    ? text === 'never' || text === 'true'
    : text === '["hand->gen", "gen->hand"]';
  if (!agrees) differences.push(`${name}: ${text}`);
  console.log(`${agrees ? '  ' : '! '}${name.padEnd(28)} ${text}`);
}
console.log(
  differences.length === 0
    ? 'no difference'
    : `${differences.length} difference${differences.length === 1 ? '' : 's'}:\n${differences.join('\n')}`,
);
if (differences.length > 0 || diagnostics.length > 0) process.exitCode = 1;
