/**
 * Stage one of the Auto review: a deterministic, free judge. The command
 * is parsed to a bash AST and matched against the read-only shapes
 * below; a match runs with no card and no model call. The judge holds no
 * denylist and never rejects — everything it does not cover it abstains
 * on, and the reviewer decides.
 *
 * Three shapes abstain on their own: an AST node outside the table, an
 * environment assignment, and a value the text does not resolve — an
 * expansion or a glob — because each is a way to run something other
 * than what is written.
 */
// The package ships no types of its own, and a reference is what
// carries the declaration beside this file into every project that
// compiles it.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./mvdan-sh.d.ts" />
import sh, { type ShNode } from 'mvdan-sh';

const { syntax } = sh;
const parser = syntax.NewParser(syntax.Variant(syntax.LangBash));

const words = (list: string): Set<string> => new Set(list.split(' '));

/** The whole grammar a judged command may use: simple commands, and the
 *  operators that chain them. A redirection, an assignment, a
 *  substitution, a loop, a function — none of these is a node here. */
const NODES = words('File Stmt CallExpr BinaryCmd Word Lit SglQuoted DblQuoted');

/** The commands whose operands are paths and whose flags cannot write. */
const READ_ONLY = words('ls cat head tail wc file stat pwd which');

const SEARCH = words('rg grep');

/** Search flags that only shape the output. A flag outside this set —
 *  `rg --pre` runs a program of its own — abstains. */
const SEARCH_FLAGS = words(
  '-i --ignore-case -S --smart-case -s --case-sensitive --no-messages ' +
    '-n --line-number -N --no-line-number --column --vimgrep --trim ' +
    '-H --with-filename -h --no-filename --heading --no-heading --color ' +
    '-l --files-with-matches -L --files-without-match -c --count --count-matches ' +
    '-w --word-regexp -x --line-regexp -v --invert-match -o --only-matching ' +
    '-F --fixed-strings -E --extended-regexp -G --basic-regexp -P --perl-regexp ' +
    '-e --regexp -A --after-context -B --before-context -C --context ' +
    '-m --max-count --max-depth --sort -U --multiline -z --null ' +
    '-r --recursive -R --dereference-recursive --hidden --no-ignore --files ' +
    '-g --glob -t --type --include --exclude -a --text --binary-files',
);

/** Search flags whose next word is their value, and is not a path. */
const SEARCH_VALUES = words(
  '-e --regexp -A --after-context -B --before-context -C --context ' +
    '-m --max-count --max-depth --sort -g --glob -t --type ' +
    '--include --exclude --color --binary-files',
);

/** The `git` subcommands that only report. */
const GIT_REPORTS = words('status diff log show');

/** `git diff --output=<file>` writes a file, so the reports lose it. */
const GIT_WRITES = words('-o --output');

/** Characters pathname expansion resolves against the filesystem. */
const GLOB = /[*?[]/;

/** True when the command is one of the read-only shapes the table holds
 *  and may run with no card. False is an abstention, never a refusal. */
export function judge(command: string): boolean {
  let file: ShNode;
  try {
    file = parser.Parse(command, 'command.sh');
  } catch {
    return false;
  }
  const calls: ShNode[] = [];
  let known = true;
  syntax.Walk(file, (node) => {
    if (!known || !node) return false;
    const type = syntax.NodeType(node);
    if (!NODES.has(type)) known = false;
    else if (type === 'Stmt' && (node.Negated || node.Background || node.Coprocess)) known = false;
    else if (type === 'CallExpr') calls.push(node);
    return known;
  });
  if (!known || calls.length === 0) return false;
  return calls.every(allowed);
}

/** One simple command against the table. */
function allowed(call: ShNode): boolean {
  const parts: string[] = [];
  for (const word of call.Args ?? []) {
    const text = literal(word);
    if (text === null) return false;
    parts.push(text);
  }
  const [name, ...args] = parts;
  if (name === undefined) return false;
  // `echo` writes nothing and opens nothing, so its arguments are text.
  if (name === 'echo') return true;
  if (READ_ONLY.has(name)) return args.every((a) => isFlag(a) || contained(a));
  if (SEARCH.has(name)) return searchAllowed(args);
  if (name === 'git') return gitAllowed(args);
  return false;
}

/** `rg` and `grep`: known output flags, one expression, then paths. */
function searchAllowed(args: string[]): boolean {
  let expression = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (isFlag(arg)) {
      const flag = arg.split('=')[0];
      if (!SEARCH_FLAGS.has(flag)) return false;
      if (!arg.includes('=') && SEARCH_VALUES.has(flag)) i++;
      continue;
    }
    if (!expression) {
      expression = true;
      continue;
    }
    if (!contained(arg)) return false;
  }
  return expression;
}

/** `git`: a reporting subcommand first, so a global option that runs a
 *  program of its own (`git -c core.pager=…`) never reaches one. */
function gitAllowed(args: string[]): boolean {
  const [subcommand, ...rest] = args;
  if (subcommand === undefined || !GIT_REPORTS.has(subcommand)) return false;
  return rest.every((a) => (isFlag(a) ? !GIT_WRITES.has(a.split('=')[0]) : contained(a)));
}

function isFlag(word: string): boolean {
  return word.length > 1 && word.startsWith('-');
}

/** True when the operand names something under the working directory:
 *  no absolute path, no home, no drive, no step above it. */
function contained(word: string): boolean {
  if (word === '') return false;
  if (word.startsWith('~') || word.startsWith('/') || word.startsWith('\\')) return false;
  if (/^[A-Za-z]:[\\/]/.test(word)) return false;
  return !word.split(/[\\/]/).includes('..');
}

/** The text of a fully literal word. A word the text does not resolve —
 *  an expansion, or an unquoted glob — has none, and abstains. */
function literal(word: ShNode): string | null {
  let text = '';
  for (const part of word.Parts ?? []) {
    switch (syntax.NodeType(part)) {
      case 'Lit': {
        const value = part.Value ?? '';
        if (GLOB.test(value)) return null;
        text += value;
        break;
      }
      case 'SglQuoted':
        text += part.Value ?? '';
        break;
      case 'DblQuoted':
        for (const inner of part.Parts ?? []) text += inner.Value ?? '';
        break;
      default:
        return null;
    }
  }
  return text;
}
