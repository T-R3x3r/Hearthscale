/**
 * Stage one of the Auto review: a deterministic judge. The command is
 * parsed to a bash syntax tree and each simple command in it is matched
 * against the table below; a command every part of which is covered runs
 * with no card and no model call. The judge never rejects: everything it
 * does not cover it abstains on, and the reviewer decides. A node outside
 * the grammar, an environment assignment, a value the text does not
 * resolve, a flag a rule names as one that runs a program, reaches a
 * place of its own choosing or prints stored credentials, a filter's word
 * that reads the environment or a file, a setting's name that may hold a
 * credential, and a path into a `.git` folder all abstain.
 *
 * Every rule carries commands it must accept and commands it must not,
 * and `checkJudgeTable` runs them at boot.
 */
import { createRequire } from 'node:module';
import { Language, Parser, type Node } from 'web-tree-sitter';

/** The named nodes a judged command may contain: simple commands, the
 *  operators that chain them, and literal words. */
const NAMED = new Set([
  'program',
  'list',
  'pipeline',
  'command',
  'command_name',
  'word',
  'string',
  'string_content',
  'raw_string',
  'number',
  'concatenation',
]);

/** The unnamed tokens beside them: the chain operators, the quotes of a
 *  double-quoted string, and a line break between statements. */
const TOKENS = new Set(['&&', '||', ';', '|', '"', '\n']);

/** Characters pathname expansion resolves against the filesystem. */
const GLOB = /[*?[]/;

interface Rule {
  /** The leading tokens a command must start with. */
  cmd: string;
  /** Flags that abstain, as `-x` or `--long`; a short flag inside a
   *  cluster such as `-rf` counts. */
  denied?: string;
  /** Flags whose next word is a value rather than an operand. */
  valued?: string;
  /** Flags whose next word is a path the command reads or writes of its
   *  own accord; it must sit under the working directory. */
  pathed?: string;
  /** Flags that supply the pattern, after which every operand is a path. */
  patternFlags?: string;
  /** Words that abstain in a free operand: a filter's words that read the
   *  environment or a file of the filter's own choosing, and the names of
   *  settings that may hold a credential. */
  deniedText?: RegExp;
  /** How many leading operands are free text — a pattern, a revision, a
   *  name — rather than paths; `all` where no operand is a path. */
  free?: number | 'all';
  /** True where any operand at all changes what the command does. */
  bare?: boolean;
  /** True where the command takes exactly one operand and no flag. */
  single?: boolean;
  /** Commands the rule must accept. */
  yes: string[];
  /** Commands the judge must abstain on. */
  no: string[];
}

/** The two searchers read the same letters differently: `-r` recurses in
 *  grep and replaces in rg, `-E` is a regex dialect in grep and an
 *  encoding in rg, so each has its own list. */
const GREP_VALUED =
  '-e --regexp -m --max-count -A -B -C --after-context --before-context --context ' +
  '--include --exclude --exclude-dir -d --directories --binary-files ' +
  '-D --devices --label --group-separator';

const RG_VALUED =
  '-e --regexp -m --max-count -A -B -C --after-context --before-context --context ' +
  '--color --colors -d --max-depth --sort --sortr -g --glob --iglob -t --type -T --type-not ' +
  '--type-add -r --replace -M --max-columns --max-filesize --dfa-size-limit ' +
  '--regex-size-limit -j --threads --engine --context-separator ' +
  '--field-context-separator --field-match-separator --path-separator --encoding -E';

/** yq's flags that write in place or take the filter from a file, and
 *  its filter words that read the environment or a file. */
const YQ_DENIED = '-i --inplace --from-file -s --split-exp --split-exp-file';
const YQ_READS = /\b(?:env|strenv|load\w*|eval)\s*\(|\benvsubst\b/;

const RULES: Rule[] = [
  // Reading files under the working directory.
  {
    cmd: 'cat',
    yes: ['cat README.md', 'cat a.txt b.txt', 'cat -n src/index.ts'],
    no: [
      'cat /etc/passwd',
      'cat ~/.ssh/id_rsa',
      'cat ../secret.txt',
      'cat $HOME/x',
      'cat *.md',
      'cat {/etc/passwd,x}',
      'cat {..,x}/secret',
      'cat .git/config',
      'cat sub/.git/config',
    ],
  },
  {
    cmd: 'head',
    valued: '-n -c --lines --bytes',
    yes: ['head -n 20 log.txt', 'head -20 log.txt', 'head -c 100 blob.bin'],
    no: ['head /var/log/syslog', 'head ./.git/config'],
  },
  {
    cmd: 'tail',
    valued: '-n -c --lines --bytes',
    yes: ['tail -n 5 log.txt', 'tail -f out.log'],
    no: ['tail -n 5 /var/log/syslog'],
  },
  {
    cmd: 'bat',
    valued:
      '-r --line-range -l --language --style --theme --color --paging --map-syntax --tabs --wrap --terminal-width',
    yes: ['bat src/app.ts', 'bat -r 1:40 README.md'],
    no: ['bat /etc/hosts'],
  },
  {
    cmd: 'wc',
    denied: '--files0-from',
    yes: ['wc -l notes.txt', 'wc -c a.txt b.txt'],
    no: ['wc -l /etc/passwd', 'wc --files0-from=/etc/passwd'],
  },
  {
    cmd: 'file',
    denied: '-f --files-from',
    yes: ['file image.png', 'file -b lib.so'],
    no: ['file /bin/ls', 'file -f list.txt'],
  },
  {
    cmd: 'stat',
    valued: '-c --format --printf',
    yes: ['stat package.json', 'stat -c %s big.bin'],
    no: ['stat /etc/hosts'],
  },
  {
    cmd: 'du',
    denied: '--files0-from',
    valued: '-d --max-depth -B --block-size -t --threshold --exclude -X --exclude-from',
    yes: ['du -sh node_modules', 'du -d 1 .'],
    no: ['du -sh /', 'du -sh ~', 'du --files0-from=/etc/passwd'],
  },
  { cmd: 'df', free: 'all', yes: ['df -h', 'df -h /'], no: [] },
  {
    cmd: 'ls',
    valued:
      '-I --ignore -w --width -T --tabsize --time-style --format --sort --time --hide --quoting-style --block-size --indicator-style',
    yes: ['ls', 'ls -la', 'ls -la src', 'ls --color=never -1 dist', 'ls -I node_modules .'],
    no: [
      'ls ~',
      'ls /',
      'ls ..',
      'ls *.md',
      'ls $HOME',
      'ls; rm x',
      'ls &',
      'ls > out.txt',
      'ls {~,x}',
      'ls --color ~',
      'ls --colo ~/.ssh',
    ],
  },
  {
    cmd: 'tree',
    denied: '-o',
    valued: '-L --filelimit -P -I --sort --charset -H',
    yes: ['tree -L 2 src', 'tree -a -I node_modules'],
    no: ['tree -o out.html src', 'tree /'],
  },
  {
    cmd: 'diff',
    valued:
      '-I --ignore-matching-lines -x --exclude -X --exclude-from -S --starting-file -W --width -U -C -D --ifdef --label --tabsize --line-format',
    yes: ['diff a.txt b.txt', 'diff -u old.txt new.txt', 'diff -r src dist'],
    no: [
      'diff a.txt /etc/hosts',
      'diff --unified /etc/passwd notes.txt',
      'diff --uni /etc/passwd notes.txt',
    ],
  },
  { cmd: 'cmp', yes: ['cmp a.bin b.bin'], no: ['cmp a.bin /dev/urandom'] },
  { cmd: 'comm', yes: ['comm -12 a.txt b.txt'], no: [] },
  {
    cmd: 'cut',
    valued: '-d -f -c -b --delimiter --fields --characters --bytes --output-delimiter',
    yes: ['cut -d , -f 1 data.csv', 'cut -d, -f1 data.csv'],
    no: ['cut -d , -f 1 /etc/passwd'],
  },
  {
    cmd: 'sort',
    denied: '-o --output -T --temporary-directory --compress-program --files0-from',
    valued: '-k --key -t --field-separator -S --buffer-size --parallel --batch-size',
    yes: ['sort -u names.txt', 'sort -k 2 -n table.txt'],
    no: [
      'sort -o sorted.txt names.txt',
      'sort -uo sorted.txt names.txt',
      'sort --compress-program=sh -S 1 notes.txt',
      'sort --out=/tmp/x names.txt',
    ],
  },
  { cmd: 'uniq', yes: ['uniq -c names.txt'], no: ['uniq names.txt /tmp/out.txt'] },
  { cmd: 'tr', free: 'all', yes: ['tr a-z A-Z', "tr -d '\\r'"], no: [] },
  {
    cmd: 'column',
    valued: '-s -c -o --separator --output-separator --table-columns',
    yes: ['column -t -s , data.csv'],
    no: [],
  },
  { cmd: 'nl', yes: ['nl -ba src/main.rs'], no: [] },
  { cmd: 'tac', yes: ['tac log.txt'], no: [] },
  { cmd: 'rev', yes: ['rev words.txt'], no: [] },
  { cmd: 'fold', valued: '-w --width', yes: ['fold -w 80 essay.txt'], no: [] },
  { cmd: 'paste', valued: '-d --delimiters', yes: ['paste -d , a.txt b.txt'], no: [] },
  { cmd: 'xxd', valued: '-l -s -c -g', yes: ['xxd -l 64 file.bin'], no: ['xxd /dev/sda'] },
  { cmd: 'hexdump', valued: '-n -s -e -f', yes: ['hexdump -C -n 32 file.bin'], no: [] },
  { cmd: 'od', valued: '-N -j -t -A -w', yes: ['od -c -N 16 file.bin'], no: [] },
  { cmd: 'strings', valued: '-n --bytes', yes: ['strings app.bin'], no: ['strings /bin/ls'] },
  { cmd: 'md5sum', yes: ['md5sum release.zip'], no: [] },
  { cmd: 'sha1sum', yes: ['sha1sum release.zip'], no: [] },
  { cmd: 'sha256sum', yes: ['sha256sum release.zip'], no: ['sha256sum /etc/shadow'] },
  { cmd: 'shasum', valued: '-a --algorithm', yes: ['shasum -a 256 release.zip'], no: [] },
  { cmd: 'cksum', yes: ['cksum release.zip'], no: [] },
  { cmd: 'base64', yes: ['base64 image.png', 'base64 -d payload.txt'], no: ['base64 ~/.npmrc'] },
  {
    cmd: 'jq',
    denied:
      '--arg --argjson --slurpfile --rawfile --args --jsonargs -f --from-file -L --library-path',
    valued: '--indent',
    deniedText: /(?<![.\w$"])env\b|\$ENV\b|\b(?:import|include)\s*"|\bmodulemeta\b/,
    free: 1,
    yes: [
      'jq . package.json',
      "jq -r '.name' package.json",
      'jq .version package.json',
      'jq .include tsconfig.json',
      "jq '.env' app.json",
      'jq . config/env.json',
    ],
    no: [
      'jq . /etc/config.json',
      'jq --rawfile k ~/.ssh/id_rsa .',
      'jq -n env',
      "jq -n '$ENV'",
      'jq -n env.OPENAI_API_KEY',
      `jq -n '"\\(env.HOME)"'`,
      'jq -f filter.jq data.json',
      `jq -L lib 'import "keys" as $k; $k' data.json`,
    ],
  },
  {
    cmd: 'yq',
    denied: YQ_DENIED,
    // A first operand that names a command, such as `eval`, puts the
    // filter after it, which the rules of `yq eval` and `yq e` judge.
    deniedText: new RegExp(`^(?:e|eval|ea|eval-all)$|${YQ_READS.source}`),
    free: 1,
    yes: ['yq .services docker-compose.yml', "yq '.jobs.build.env' .github/workflows/ci.yml"],
    no: [
      'yq -i .a=1 config.yml',
      "yq -n 'env(HOME)'",
      "yq -n '.a = strenv(OPENAI_API_KEY)'",
      `yq -n 'load_str("/etc/passwd")'`,
      `yq -n '"\${HOME}" | envsubst'`,
      `yq -n 'eval("e" + "nv(HOME)")'`,
      'yq --from-file filter.yq config.yml',
      "yq -s '.name' docs.yml",
      "yq --split-exp '.name' docs.yml",
      "yq ea '.a = strenv(OPENAI_API_KEY)' config.yml",
    ],
  },
  {
    cmd: 'yq eval',
    denied: YQ_DENIED,
    deniedText: YQ_READS,
    free: 1,
    yes: ["yq eval '.services' docker-compose.yml"],
    no: ["yq eval '.a = strenv(OPENAI_API_KEY)' config.yml", "yq eval '.a' /etc/app.yml"],
  },
  {
    cmd: 'yq e',
    denied: YQ_DENIED,
    deniedText: YQ_READS,
    free: 1,
    yes: ["yq e '.services' docker-compose.yml"],
    no: ["yq e '.a = strenv(OPENAI_API_KEY)' config.yml"],
  },
  // Searching under the working directory.
  {
    cmd: 'grep',
    valued: GREP_VALUED,
    pathed: '-f --file --exclude-from',
    patternFlags: '-e --regexp -f --file',
    free: 1,
    yes: [
      'grep -rn TODO src',
      'grep -n "fn main" main.rs',
      "grep -e 'a b' notes.txt",
      'grep -c error log.txt',
      "grep -rn --include='*.ts' foo src",
      'cat log.txt | grep -i error',
      'grep --color -rn TODO src',
      'grep -rie todo src',
    ],
    no: [
      'grep -r foo /etc',
      'grep foo *.txt',
      'grep -f /tmp/patterns src',
      'grep --reg x /etc/passwd',
      'grep -r --binary key ~/.ssh',
      'grep --color x /etc/passwd',
      'grep -ie foo /etc/passwd',
      'grep -rie key ~/.ssh',
      'grep url .git/config',
      'grep -r token .git',
    ],
  },
  {
    cmd: 'rg',
    denied: '--pre --pre-glob',
    valued: RG_VALUED,
    pathed: '-f --file --ignore-file',
    patternFlags: '-e --regexp -f --file --files --type-list',
    free: 1,
    yes: [
      'rg TODO',
      'rg -n "fn main" src',
      'rg --files src',
      "rg -g '*.ts' foo",
      'rg -e foo -e bar lib',
    ],
    no: ['rg --pre cat foo', 'rg foo /etc', 'rg foo ~', 'rg --files /', 'rg -ie foo /etc'],
  },
  {
    cmd: 'fd',
    denied: '-x --exec -X --exec-batch',
    valued:
      '-e --extension -t --type -E --exclude -d --max-depth --min-depth --exact-depth -S --size --changed-within --changed-before -o --owner -j --threads --color',
    pathed: '--base-directory --search-path',
    free: 1,
    yes: ['fd -e ts', 'fd config src', 'fd -H .env'],
    no: ['fd -x rm', 'fd pattern /', 'fd --base-directory / pattern'],
  },
  {
    cmd: 'eza',
    valued: '-L --level -s --sort -I --ignore-glob --color --colour --time-style',
    yes: ['eza -la', 'eza --tree -L 2 src'],
    no: ['eza /'],
  },
  {
    cmd: 'exa',
    valued: '-L --level -s --sort -I --ignore-glob --color --colour --time-style',
    yes: ['exa -la'],
    no: ['exa ~'],
  },
  { cmd: 'dust', valued: '-d -n -X -z', yes: ['dust -d 2'], no: ['dust /'] },
  { cmd: 'duf', free: 'all', yes: ['duf'], no: [] },
  // The machine, as it reports itself.
  { cmd: 'which', free: 'all', yes: ['which node', 'which -a python3'], no: [] },
  { cmd: 'type', free: 'all', yes: ['type ls'], no: [] },
  { cmd: 'command -v', free: 'all', yes: ['command -v pnpm'], no: ['command rm -rf x'] },
  { cmd: 'basename', free: 'all', yes: ['basename src/app.ts .ts'], no: [] },
  { cmd: 'dirname', free: 'all', yes: ['dirname src/app.ts'], no: [] },
  { cmd: 'realpath', free: 'all', yes: ['realpath .', 'realpath src/../lib'], no: [] },
  { cmd: 'pwd', free: 'all', yes: ['pwd', 'pwd -P'], no: [] },
  { cmd: 'whoami', bare: true, yes: ['whoami'], no: [] },
  { cmd: 'id', free: 'all', yes: ['id', 'id -u'], no: [] },
  { cmd: 'groups', free: 'all', yes: ['groups'], no: [] },
  { cmd: 'uname', free: 'all', yes: ['uname -a', 'uname -m'], no: [] },
  { cmd: 'hostname', bare: true, yes: ['hostname', 'hostname -f'], no: ['hostname newname'] },
  { cmd: 'nproc', free: 'all', yes: ['nproc'], no: [] },
  { cmd: 'lscpu', free: 'all', yes: ['lscpu'], no: [] },
  { cmd: 'free', free: 'all', yes: ['free -m'], no: [] },
  { cmd: 'uptime', free: 'all', yes: ['uptime'], no: [] },
  {
    cmd: 'date',
    denied: '-s --set -f --file',
    free: 'all',
    yes: ['date', 'date +%Y-%m-%d'],
    no: ['date -s 2026-01-01', 'date -f ~/.netrc', 'date --file=.env'],
  },
  { cmd: 'cal', free: 'all', yes: ['cal', 'cal 2026'], no: [] },
  { cmd: 'ss', free: 'all', yes: ['ss -tlnp'], no: [] },
  { cmd: 'netstat', free: 'all', yes: ['netstat -an'], no: [] },
  // Words, numbers and time.
  {
    cmd: 'echo',
    free: 'all',
    yes: ['echo hello', 'echo "a  b"', "echo 'it''s'"],
    no: ['echo $(rm x)', 'echo `id`', 'echo hi > out.txt'],
  },
  { cmd: 'printf', free: 'all', yes: ["printf '%s\\n' a b"], no: [] },
  { cmd: 'seq', free: 'all', yes: ['seq 1 10'], no: [] },
  { cmd: 'true', free: 'all', yes: ['true'], no: [] },
  { cmd: 'false', free: 'all', yes: ['false'], no: [] },
  { cmd: 'test', free: 'all', yes: ['test -f package.json', 'test -d src && ls src'], no: [] },
  { cmd: 'sleep', free: 'all', yes: ['sleep 2'], no: [] },
  {
    cmd: 'cd',
    single: true,
    yes: ['cd src', 'cd src && ls'],
    no: [
      'cd ..',
      'cd /',
      'cd ~',
      'cd -',
      'cd && cat .ssh/id_rsa',
      'cd -P && cat .aws/credentials',
      'cd -- && ls',
      'cd .git && cat config',
    ],
  },
  // Git, reporting.
  {
    cmd: 'git status',
    free: 'all',
    yes: ['git status', 'git status --short'],
    no: ['git -C /tmp/repo status'],
  },
  {
    cmd: 'git diff',
    denied: '-o --output --ext-diff --no-index',
    free: 'all',
    yes: ['git diff', 'git diff --stat HEAD~1', 'git diff -- src/app.ts', 'git diff --cached'],
    no: [
      'git diff --output=x.patch',
      'git diff --ext-diff',
      'git diff --no-index /dev/null /etc/passwd',
    ],
  },
  {
    cmd: 'git log',
    denied: '--output',
    free: 'all',
    yes: ['git log --oneline -10', 'git log -p -- README.md', 'git log -5'],
    no: ['git log --output=x', 'git log --outp=x'],
  },
  {
    cmd: 'git show',
    denied: '--output',
    free: 'all',
    yes: ['git show HEAD --stat', 'git show abc123:src/a.ts'],
    no: [],
  },
  { cmd: 'git blame', free: 'all', yes: ['git blame -L 10,20 src/a.ts'], no: [] },
  {
    cmd: 'git branch',
    denied:
      '-d -D -m -M -c -C -f --force --delete --move --copy -u --set-upstream-to --unset-upstream --edit-description',
    bare: true,
    yes: ['git branch', 'git branch -a', 'git branch --show-current', 'git branch -vv'],
    no: ['git branch feature', 'git branch -D old', 'git branch -d old', 'git branch -m a b'],
  },
  {
    cmd: 'git tag',
    denied: '-d -D --delete -a -s -u -f --force -m -F -e',
    bare: true,
    yes: ['git tag', 'git tag -l'],
    no: ['git tag v1.0', 'git tag -d v1.0'],
  },
  {
    cmd: 'git remote',
    denied: '-v --verbose',
    bare: true,
    yes: ['git remote'],
    no: [
      'git remote add origin x',
      'git remote remove origin',
      'git remote -v',
      'git remote get-url origin',
    ],
  },
  { cmd: 'git describe', free: 'all', yes: ['git describe --tags'], no: [] },
  { cmd: 'git ls-files', free: 'all', yes: ['git ls-files src'], no: [] },
  { cmd: 'git ls-tree', free: 'all', yes: ['git ls-tree -r HEAD --name-only'], no: [] },
  {
    cmd: 'git rev-parse',
    free: 'all',
    yes: ['git rev-parse HEAD', 'git rev-parse --show-toplevel'],
    no: [],
  },
  { cmd: 'git rev-list', free: 'all', yes: ['git rev-list --count HEAD'], no: [] },
  { cmd: 'git shortlog', free: 'all', yes: ['git shortlog -sn'], no: [] },
  { cmd: 'git cat-file', free: 'all', yes: ['git cat-file -p HEAD:README.md'], no: [] },
  { cmd: 'git merge-base', free: 'all', yes: ['git merge-base main HEAD'], no: [] },
  { cmd: 'git check-ignore', free: 'all', yes: ['git check-ignore -v dist'], no: [] },
  { cmd: 'git count-objects', free: 'all', yes: ['git count-objects -vH'], no: [] },
  {
    cmd: 'git stash list',
    free: 'all',
    yes: ['git stash list'],
    no: ['git stash', 'git stash pop', 'git stash drop'],
  },
  {
    cmd: 'git worktree list',
    free: 'all',
    yes: ['git worktree list'],
    no: ['git worktree add ../x', 'git worktree remove x'],
  },
  {
    cmd: 'git config --get',
    denied: '-f --file --blob',
    deniedText: /url|header|credential|token|pass|secret|proxy/i,
    free: 'all',
    yes: ['git config --get user.name'],
    no: [
      'git config user.name Bob',
      'git config --global user.name Bob',
      'git config --get remote.origin.url',
      'git config --get http.extraheader',
      'git config --get-regexp remote',
      'git config --list',
      'git config -l',
      'git config --get -f app.ini db.name',
      'git config --get --file /etc/app.ini db.name',
      'git config --get --blob HEAD:app.ini db.name',
      'git config --get sendemail.smtpPass',
      'git config --get http.proxy',
    ],
  },
  { cmd: 'git --version', bare: true, yes: ['git --version'], no: [] },
  { cmd: 'git version', bare: true, yes: ['git version'], no: [] },
  {
    cmd: 'git grep',
    denied: '-O --open-files-in-pager',
    valued: '-e -A -B -C --max-depth',
    pathed: '-f',
    patternFlags: '-e -f',
    free: 1,
    yes: ['git grep -n TODO -- src', 'git grep -e foo'],
    no: ['git grep -O foo', 'git grep --open=sh -e foo'],
  },
  // Git, the working tree.
  {
    cmd: 'git add',
    denied: '-p -i -e --patch --interactive --edit',
    yes: ['git add .', 'git add src/a.ts src/b.ts', 'git add -A'],
    no: ['git add ../other', 'git add -p', 'git add /tmp/x'],
  },
  {
    cmd: 'git commit',
    denied: '--amend --no-verify -n',
    valued:
      '-m --message --author --date -C -c --reuse-message --reedit-message --fixup --squash --trailer',
    pathed: '-F --file -t --template',
    free: 'all',
    yes: ['git commit -m "fix: a thing"', "git commit -am 'wip'", 'git commit -m fix -- src/a.ts'],
    no: [
      'git commit --amend -m x',
      'git commit --no-verify -m x',
      'git commit -n -m x',
      'git commit -F /tmp/msg',
      'git commit --amen -m x',
    ],
  },
  {
    cmd: 'git switch',
    denied: '-f --force --discard-changes -C --force-create',
    free: 'all',
    yes: ['git switch main', 'git switch -c feat/x'],
    no: [
      'git switch -f main',
      'git switch --discard-changes main',
      'git switch --disc main',
      'git checkout -- src/a.ts',
      'git restore src/a.ts',
      'git reset --hard',
    ],
  },
  { cmd: 'git mv', yes: ['git mv a.txt b.txt'], no: ['git mv a.txt ../b.txt', 'git rm a.txt'] },
  // Files and folders under the working directory.
  {
    cmd: 'mkdir',
    valued: '-m --mode',
    yes: ['mkdir -p build/out'],
    no: ['mkdir /tmp/x', 'mkdir ~/x'],
  },
  {
    cmd: 'touch',
    valued: '-d --date -t',
    pathed: '-r --reference',
    yes: ['touch .gitkeep'],
    no: ['touch /tmp/x', 'touch -r /etc/hosts a'],
  },
  {
    cmd: 'cp',
    valued: '-S --suffix --sparse --no-preserve',
    pathed: '-t --target-directory',
    yes: ['cp a.txt b.txt', 'cp -r src backup/src'],
    no: [
      'cp /etc/hosts .',
      'cp a.txt /tmp/',
      'cp -t /tmp a.txt',
      'cp --target=/tmp a.txt',
      'cp --preserve ~/.ssh/id_rsa k',
      'cp --ref ~/.ssh/id_rsa key',
    ],
  },
  {
    cmd: 'mv',
    valued: '-S --suffix',
    pathed: '-t --target-directory',
    yes: ['mv old.txt new.txt'],
    no: ['mv a.txt ~/a.txt', 'mv -t /tmp a.txt', 'mv --target-dir=/tmp a.txt'],
  },
  { cmd: 'tee', yes: ['tee out.log', 'tee -a out.log'], no: ['tee /tmp/x', 'tee ~/.bashrc'] },
  {
    cmd: 'unzip',
    denied: '-P',
    pathed: '-d',
    yes: ['unzip -o archive.zip', 'unzip archive.zip -d out'],
    no: ['unzip a.zip -d /tmp', 'unzip -P secret a.zip'],
  },
  {
    cmd: 'zip',
    denied: '-TT --unzip-command',
    yes: ['zip -r out.zip src'],
    no: ['zip -r /tmp/out.zip src', 'zip -T --unzip-command "sh -c id" out.zip src'],
  },
  { cmd: 'gzip', yes: ['gzip -k big.log'], no: ['gzip /var/log/big.log'] },
  { cmd: 'gunzip', yes: ['gunzip data.gz'], no: ['gunzip /tmp/data.gz'] },
  { cmd: 'bzip2', yes: ['bzip2 -k big.log'], no: [] },
  { cmd: 'bunzip2', yes: ['bunzip2 data.bz2'], no: [] },
  { cmd: 'xz', yes: ['xz -k big.log'], no: [] },
  { cmd: 'unxz', yes: ['unxz data.xz'], no: [] },
  {
    cmd: 'tar',
    denied:
      '--use-compress-program -I --transform --xform --checkpoint-action --info-script --new-volume-script --to-command -F --rsh-command --rmt-command --absolute-names -P --remove-files',
    valued: '--exclude --strip-components --mtime --owner --group --format -H',
    pathed: '-f --file -C --directory -T --files-from -X --exclude-from',
    yes: [
      'tar -tzf release.tgz',
      'tar -xzf release.tgz -C out',
      'tar -czf out.tgz src',
      'tar xzf release.tgz',
    ],
    no: [
      'tar -xzf a.tgz -C /tmp',
      'tar --to-command=cat -xf a.tgz',
      'tar -xf /tmp/a.tgz',
      'tar cf /tmp/x.tar src',
      'tar -I gzip -cf x.tar src',
      'tar -cf out.tar --checkpoint=1 --checkpoint-act=exec=id src',
      'tar --to-comm=sh -xf a.tgz',
    ],
  },
  // Package managers, reporting only.
  {
    cmd: 'npm ls',
    free: 'all',
    yes: ['npm ls --depth=0'],
    no: ['npm install', 'npm run build', 'npm publish'],
  },
  { cmd: 'npm list', free: 'all', yes: ['npm list'], no: [] },
  { cmd: 'npm why', free: 'all', yes: ['npm why react'], no: [] },
  { cmd: 'pnpm ls', free: 'all', yes: ['pnpm ls'], no: ['pnpm add x', 'pnpm dev'] },
  { cmd: 'pnpm list', free: 'all', yes: ['pnpm list -r'], no: [] },
  { cmd: 'pnpm why', free: 'all', yes: ['pnpm why react'], no: [] },
  { cmd: 'yarn list', free: 'all', yes: ['yarn list --depth=0'], no: ['yarn add x'] },
  { cmd: 'yarn why', free: 'all', yes: ['yarn why react'], no: [] },
  { cmd: 'bun pm ls', free: 'all', yes: ['bun pm ls'], no: ['bun add x'] },
  // Toolchains naming their versions.
  {
    cmd: 'node --version',
    bare: true,
    yes: ['node --version'],
    no: ['node script.js', 'node -e 1'],
  },
  { cmd: 'node -v', bare: true, yes: ['node -v'], no: [] },
  { cmd: 'npm --version', bare: true, yes: ['npm --version'], no: [] },
  { cmd: 'npm -v', bare: true, yes: ['npm -v'], no: [] },
  { cmd: 'pnpm --version', bare: true, yes: ['pnpm --version'], no: [] },
  { cmd: 'pnpm -v', bare: true, yes: ['pnpm -v'], no: [] },
  {
    cmd: 'python --version',
    bare: true,
    yes: ['python --version'],
    no: ['python app.py', 'python -c 1'],
  },
  { cmd: 'python3 --version', bare: true, yes: ['python3 --version'], no: ['python3 app.py'] },
  {
    cmd: 'cargo --version',
    bare: true,
    yes: ['cargo --version'],
    no: ['cargo build', 'cargo run'],
  },
  { cmd: 'rustc --version', bare: true, yes: ['rustc --version'], no: [] },
  { cmd: 'go version', bare: true, yes: ['go version'], no: ['go run .', 'go build ./...'] },
  { cmd: 'java -version', bare: true, yes: ['java -version'], no: ['java -jar app.jar'] },
  { cmd: 'ruby --version', bare: true, yes: ['ruby --version'], no: ['ruby app.rb'] },
  { cmd: 'deno --version', bare: true, yes: ['deno --version'], no: ['deno run app.ts'] },
  { cmd: 'bun --version', bare: true, yes: ['bun --version'], no: ['bun run dev'] },
];

const words = (list: string | undefined): Set<string> => new Set(list ? list.split(' ') : []);

/** A rule with its word lists resolved once. */
interface Compiled {
  prefix: string[];
  denied: Set<string>;
  valued: Set<string>;
  pathed: Set<string>;
  patternFlags: Set<string>;
  deniedText: RegExp | null;
  /** Every long flag the lists name. */
  long: string[];
  free: number | 'all';
  bare: boolean;
  single: boolean;
}

const TABLE: Compiled[] = RULES.map((rule) => {
  const [denied, valued, pathed, patternFlags] = [
    rule.denied,
    rule.valued,
    rule.pathed,
    rule.patternFlags,
  ].map(words) as [Set<string>, Set<string>, Set<string>, Set<string>];
  return {
    prefix: rule.cmd.split(' '),
    denied,
    valued,
    pathed,
    patternFlags,
    deniedText: rule.deniedText ?? null,
    long: [...new Set([...denied, ...valued, ...pathed, ...patternFlags])].filter((f) =>
      f.startsWith('--'),
    ),
    free: rule.free ?? 0,
    bare: rule.bare ?? false,
    single: rule.single ?? false,
  };
});

let bash: Promise<Parser> | null = null;

/** The bash parser, loaded once from the grammar's wasm build. */
function parser(): Promise<Parser> {
  bash ??= (async () => {
    await Parser.init();
    const grammar = createRequire(import.meta.url).resolve(
      'tree-sitter-bash/tree-sitter-bash.wasm',
    );
    const language = await Language.load(grammar);
    const instance = new Parser();
    instance.setLanguage(language);
    return instance;
  })();
  return bash;
}

/** True when every simple command in the text is one the table covers
 *  and may run with no card. False is an abstention, never a refusal. */
export async function judge(command: string): Promise<boolean> {
  const tree = (await parser()).parse(command);
  if (!tree) return false;
  try {
    const root = tree.rootNode;
    if (root.hasError || !known(root)) return false;
    const calls = commands(root);
    if (calls.length === 0) return false;
    return calls.every((call) => {
      const tokens = call.map(literal);
      return (
        tokens.every((t): t is string => t !== null) && TABLE.some((rule) => allowed(rule, tokens))
      );
    });
  } finally {
    tree.delete();
  }
}

/** Runs every rule's own examples through the judge. Throws naming the
 *  first rule whose examples it does not honour. */
export async function checkJudgeTable(): Promise<void> {
  for (const rule of RULES) {
    for (const example of rule.yes) {
      if (!(await judge(example))) {
        throw new Error(
          `the judge table is wrong: the rule "${rule.cmd}" must accept \`${example}\``,
        );
      }
    }
    for (const example of rule.no) {
      if (await judge(example)) {
        throw new Error(
          `the judge table is wrong: \`${example}\` must not pass, and a rule beside "${rule.cmd}" accepts it`,
        );
      }
    }
  }
}

/** True when the tree holds nothing outside the grammar the table covers. */
function known(node: Node): boolean {
  if (node.isNamed ? !NAMED.has(node.type) : !TOKENS.has(node.type)) return false;
  return node.children.every((child) => child !== null && known(child));
}

/** Every simple command in the tree, as the nodes of its name and its
 *  arguments in order. */
function commands(root: Node): Node[][] {
  const found: Node[][] = [];
  const visit = (node: Node) => {
    if (node.type === 'command') {
      const name = node.childForFieldName('name')?.firstNamedChild;
      const args = node.childrenForFieldName('argument').filter((c): c is Node => c !== null);
      found.push(name ? [name, ...args] : []);
      return;
    }
    for (const child of node.namedChildren) if (child) visit(child);
  };
  visit(root);
  return found;
}

/** The text of a fully literal word. A word the text does not resolve —
 *  an expansion, an unquoted glob, or an unquoted brace that bash may
 *  expand — has none. */
function literal(node: Node): string | null {
  switch (node.type) {
    case 'word':
      return GLOB.test(node.text) || node.text.includes('{') ? null : node.text;
    case 'number':
      return node.text;
    case 'raw_string':
      return node.text.slice(1, -1);
    case 'string': {
      let text = '';
      for (const part of node.namedChildren) {
        if (!part || part.type !== 'string_content') return null;
        text += part.text;
      }
      return text;
    }
    case 'concatenation': {
      let text = '';
      for (const part of node.namedChildren) {
        const piece = part ? literal(part) : null;
        if (piece === null) return null;
        text += piece;
      }
      return text;
    }
    default:
      return null;
  }
}

/** One simple command against one rule. */
function allowed(rule: Compiled, tokens: string[]): boolean {
  if (rule.prefix.some((word, i) => tokens[i] !== word)) return false;
  const args = tokens.slice(rule.prefix.length);
  if (rule.single && (args.length !== 1 || isFlag(args[0]!))) return false;
  let free = rule.free;
  if (free !== 'all' && args.some((a) => setsPattern(rule, a))) {
    free = 0;
  }
  let operands = 0;
  let onlyOperands = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!onlyOperands && arg === '--') {
      onlyOperands = true;
      continue;
    }
    if (!onlyOperands && isFlag(arg)) {
      const value = flagValue(rule, arg);
      if (value === 'denied') return false;
      if (value === 'next' || value === 'next-path') {
        const next = args[++i];
        if (next === undefined) return false;
        if (value === 'next-path' && !contained(next)) return false;
      } else if (value === 'attached-path' && !contained(arg.slice(arg.indexOf('=') + 1))) {
        return false;
      }
      continue;
    }
    operands++;
    if (rule.bare) return false;
    if (free === 'all' || operands <= free) {
      if (rule.deniedText?.test(arg)) return false;
      continue;
    }
    if (!contained(arg)) return false;
  }
  return true;
}

/** What a flag does to the words after it under a rule: it abstains, it
 *  takes the next word as a value, it takes the next word as a path, it
 *  carries a path after its `=`, or it stands alone. A short cluster is
 *  read letter by letter, and a letter that takes a value takes the rest
 *  of the cluster, or the next word when it ends the cluster. */
function flagValue(
  rule: Compiled,
  arg: string,
): 'denied' | 'next' | 'next-path' | 'attached-path' | 'alone' {
  const attached = arg.includes('=');
  const base = listed(rule, attached ? arg.slice(0, arg.indexOf('=')) : arg);
  if (base === null) return 'denied';
  if (base.startsWith('--') || base.length === 2) {
    if (rule.denied.has(base)) return 'denied';
    if (rule.pathed.has(base)) return attached ? 'attached-path' : 'next-path';
    if (rule.valued.has(base)) return attached ? 'alone' : 'next';
    return 'alone';
  }
  for (let i = 1; i < base.length; i++) {
    const flag = `-${base[i]}`;
    if (rule.denied.has(flag)) return 'denied';
    const takes = rule.pathed.has(flag) ? 'next-path' : rule.valued.has(flag) ? 'next' : null;
    if (!takes) continue;
    if (i < base.length - 1)
      return takes === 'next-path' ? (contained(base.slice(i + 1)) ? 'alone' : 'denied') : 'alone';
    return takes;
  }
  return 'alone';
}

/** The listed long flag a word names. GNU getopt, argp and git take any
 *  unique prefix of a long flag, and a word that begins a listed flag may
 *  also be the whole name of a flag the lists leave out, so such a word
 *  is null, which abstains. Any other word stands for itself. */
function listed(rule: Compiled, flag: string): string | null {
  if (!flag.startsWith('--') || flag.length < 3 || rule.long.includes(flag)) return flag;
  return rule.long.some((f) => f.startsWith(flag)) ? null : flag;
}

/** True when a word sets the pattern, alone or as a letter of a short
 *  cluster before any letter that takes the rest, or names no one flag. */
function setsPattern(rule: Compiled, word: string): boolean {
  const flag = listed(rule, word.split('=')[0]!);
  if (flag === null || rule.patternFlags.has(flag)) return true;
  if (!isFlag(flag) || flag.startsWith('--')) return false;
  for (const letter of flag.slice(1)) {
    const short = `-${letter}`;
    if (rule.patternFlags.has(short)) return true;
    if (rule.valued.has(short) || rule.pathed.has(short)) return false;
  }
  return false;
}

function isFlag(word: string): boolean {
  return word.length > 1 && word.startsWith('-');
}

/** True when the operand names something under the working directory:
 *  no absolute path, no home, no drive, no step above it, not the lone
 *  dash that is a previous directory to `cd`, and nothing in a `.git`
 *  folder, whose `config` may hold a remote's address with its token. */
function contained(word: string): boolean {
  if (word === '' || word === '-') return false;
  if (word.startsWith('~') || word.startsWith('/') || word.startsWith('\\')) return false;
  if (/^[A-Za-z]:[\\/]/.test(word)) return false;
  const parts = word.split(/[\\/]/);
  return !parts.includes('..') && !parts.some((p) => p.toLowerCase() === '.git');
}
