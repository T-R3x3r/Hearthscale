//! Stage one of the Auto review: a deterministic judge. The command is
//! parsed to a bash syntax tree and each simple command in it is matched
//! against the table below; a command every part of which is covered runs
//! with no card and no model call. The judge never rejects: everything it
//! does not cover it abstains on, and the reviewer decides. A node outside
//! the grammar, an environment assignment, a value the text does not
//! resolve, a flag a rule names as one that runs a program, reaches a
//! place of its own choosing or prints stored credentials, a filter's word
//! that reads the environment or a file, a setting's name that may hold a
//! credential, and a path into a `.git` folder all abstain.
//!
//! Every rule carries commands it must accept and commands it must not,
//! and `check_table` runs them at boot. The word patterns read as
//! JavaScript reads them: `\w` and word boundaries are ASCII, and `\s` is
//! JavaScript's white space.

use std::collections::HashSet;
use std::sync::LazyLock;

use regex::Regex;
use toolkit::js;
use tree_sitter::{Node, Parser};

/// The named nodes a judged command may contain: simple commands, the
/// operators that chain them, and literal words.
const NAMED: [&str; 11] = [
    "program",
    "list",
    "pipeline",
    "command",
    "command_name",
    "word",
    "string",
    "string_content",
    "raw_string",
    "number",
    "concatenation",
];

/// The unnamed tokens beside them: the chain operators, the quotes of a
/// double-quoted string, and a line break between statements.
const TOKENS: [&str; 6] = ["&&", "||", ";", "|", "\"", "\n"];

macro_rules! space {
    () => {
        r"[\t\n\x0B\x0C\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]"
    };
}

/// yq's filter words that read the environment or a file.
macro_rules! yq_reads {
    () => {
        concat!(
            r"(?-u:\b)(?:env|strenv|load[A-Za-z0-9_]*|eval)",
            space!(),
            r"*\(|(?-u:\b)envsubst(?-u:\b)"
        )
    };
}

/// How many leading operands are free text rather than paths.
#[derive(Clone, Copy)]
enum Free {
    Leading(usize),
    All,
}

struct Rule {
    /// The leading tokens a command must start with.
    cmd: &'static str,
    /// Flags that abstain, as `-x` or `--long`; a short flag inside a
    /// cluster such as `-rf` counts.
    denied: &'static str,
    /// Flags whose next word is a value rather than an operand.
    valued: &'static str,
    /// Flags whose next word is a path the command reads or writes of its
    /// own accord; it must sit under the working directory.
    pathed: &'static str,
    /// Flags that supply the pattern, after which every operand is a path.
    pattern_flags: &'static str,
    /// Words that abstain in a free operand: a filter's words that read
    /// the environment or a file of the filter's own choosing, and the
    /// names of settings that may hold a credential.
    denied_text: Option<&'static str>,
    /// How many leading operands are free text — a pattern, a revision, a
    /// name — rather than paths; `All` where no operand is a path.
    free: Free,
    /// True where any operand at all changes what the command does.
    bare: bool,
    /// True where the command takes exactly one operand and no flag.
    single: bool,
    /// Commands the rule must accept.
    yes: &'static [&'static str],
    /// Commands the judge must abstain on.
    no: &'static [&'static str],
}

const RULE: Rule = Rule {
    cmd: "",
    denied: "",
    valued: "",
    pathed: "",
    pattern_flags: "",
    denied_text: None,
    free: Free::Leading(0),
    bare: false,
    single: false,
    yes: &[],
    no: &[],
};

/// The two searchers read the same letters differently: `-r` recurses in
/// grep and replaces in rg, `-E` is a regex dialect in grep and an
/// encoding in rg, so each has its own list.
const GREP_VALUED: &str = "-e --regexp -m --max-count -A -B -C --after-context --before-context --context --include --exclude --exclude-dir -d --directories --binary-files -D --devices --label --group-separator";

const RG_VALUED: &str = "-e --regexp -m --max-count -A -B -C --after-context --before-context --context --color --colors -d --max-depth --sort --sortr -g --glob --iglob -t --type -T --type-not --type-add -r --replace -M --max-columns --max-filesize --dfa-size-limit --regex-size-limit -j --threads --engine --context-separator --field-context-separator --field-match-separator --path-separator --encoding -E";

/// yq's flags that write in place or take the filter from a file.
const YQ_DENIED: &str = "-i --inplace --from-file -s --split-exp --split-exp-file";

const LISTING_VALUED: &str = "-L --level -s --sort -I --ignore-glob --color --colour --time-style";

static RULES: &[Rule] = &[
    // Reading files under the working directory.
    Rule {
        cmd: "cat",
        yes: &["cat README.md", "cat a.txt b.txt", "cat -n src/index.ts"],
        no: &[
            "cat /etc/passwd",
            "cat ~/.ssh/id_rsa",
            "cat ../secret.txt",
            "cat $HOME/x",
            "cat *.md",
            "cat {/etc/passwd,x}",
            "cat {..,x}/secret",
            "cat .git/config",
            "cat sub/.git/config",
            "cat .\\./.\\./secret",
            "cat .gi\\t/config",
        ],
        ..RULE
    },
    Rule {
        cmd: "head",
        valued: "-n -c --lines --bytes",
        yes: &[
            "head -n 20 log.txt",
            "head -20 log.txt",
            "head -c 100 blob.bin",
        ],
        no: &["head /var/log/syslog", "head ./.git/config"],
        ..RULE
    },
    Rule {
        cmd: "tail",
        valued: "-n -c --lines --bytes",
        yes: &["tail -n 5 log.txt", "tail -f out.log"],
        no: &["tail -n 5 /var/log/syslog"],
        ..RULE
    },
    Rule {
        cmd: "bat",
        valued: "-r --line-range -l --language --style --theme --color --paging --map-syntax --tabs --wrap --terminal-width",
        yes: &["bat src/app.ts", "bat -r 1:40 README.md"],
        no: &["bat /etc/hosts"],
        ..RULE
    },
    Rule {
        cmd: "wc",
        denied: "--files0-from",
        yes: &["wc -l notes.txt", "wc -c a.txt b.txt"],
        no: &["wc -l /etc/passwd", "wc --files0-from=/etc/passwd"],
        ..RULE
    },
    Rule {
        cmd: "file",
        denied: "-f --files-from",
        yes: &["file image.png", "file -b lib.so"],
        no: &["file /bin/ls", "file -f list.txt"],
        ..RULE
    },
    Rule {
        cmd: "stat",
        valued: "-c --format --printf",
        yes: &["stat package.json", "stat -c %s big.bin"],
        no: &["stat /etc/hosts"],
        ..RULE
    },
    Rule {
        cmd: "du",
        denied: "--files0-from",
        valued: "-d --max-depth -B --block-size -t --threshold --exclude -X --exclude-from",
        yes: &["du -sh node_modules", "du -d 1 ."],
        no: &["du -sh /", "du -sh ~", "du --files0-from=/etc/passwd"],
        ..RULE
    },
    Rule {
        cmd: "df",
        free: Free::All,
        yes: &["df -h", "df -h /"],
        ..RULE
    },
    Rule {
        cmd: "ls",
        valued: "-I --ignore -w --width -T --tabsize --time-style --format --sort --time --hide --quoting-style --block-size --indicator-style",
        yes: &[
            "ls",
            "ls -la",
            "ls -la src",
            "ls --color=never -1 dist",
            "ls -I node_modules .",
        ],
        no: &[
            "ls ~",
            "ls /",
            "ls ..",
            "ls *.md",
            "ls $HOME",
            "ls; rm x",
            "ls &",
            "ls > out.txt",
            "ls {~,x}",
            "ls --color ~",
            "ls --colo ~/.ssh",
        ],
        ..RULE
    },
    Rule {
        cmd: "tree",
        denied: "-o",
        valued: "-L --filelimit -P -I --sort --charset -H",
        yes: &["tree -L 2 src", "tree -a -I node_modules"],
        no: &["tree -o out.html src", "tree /"],
        ..RULE
    },
    Rule {
        cmd: "diff",
        valued: "-I --ignore-matching-lines -x --exclude -X --exclude-from -S --starting-file -W --width -U -C -D --ifdef --label --tabsize --line-format",
        yes: &[
            "diff a.txt b.txt",
            "diff -u old.txt new.txt",
            "diff -r src dist",
        ],
        no: &[
            "diff a.txt /etc/hosts",
            "diff --unified /etc/passwd notes.txt",
            "diff --uni /etc/passwd notes.txt",
        ],
        ..RULE
    },
    Rule {
        cmd: "cmp",
        yes: &["cmp a.bin b.bin"],
        no: &["cmp a.bin /dev/urandom"],
        ..RULE
    },
    Rule {
        cmd: "comm",
        yes: &["comm -12 a.txt b.txt"],
        ..RULE
    },
    Rule {
        cmd: "cut",
        valued: "-d -f -c -b --delimiter --fields --characters --bytes --output-delimiter",
        yes: &["cut -d , -f 1 data.csv", "cut -d, -f1 data.csv"],
        no: &["cut -d , -f 1 /etc/passwd"],
        ..RULE
    },
    Rule {
        cmd: "sort",
        denied: "-o --output -T --temporary-directory --compress-program --files0-from",
        valued: "-k --key -t --field-separator -S --buffer-size --parallel --batch-size",
        yes: &["sort -u names.txt", "sort -k 2 -n table.txt"],
        no: &[
            "sort -o sorted.txt names.txt",
            "sort -uo sorted.txt names.txt",
            "sort --compress-program=sh -S 1 notes.txt",
            "sort --out=/tmp/x names.txt",
        ],
        ..RULE
    },
    Rule {
        cmd: "uniq",
        yes: &["uniq -c names.txt"],
        no: &["uniq names.txt /tmp/out.txt"],
        ..RULE
    },
    Rule {
        cmd: "tr",
        free: Free::All,
        yes: &["tr a-z A-Z", "tr -d '\\r'"],
        ..RULE
    },
    Rule {
        cmd: "column",
        valued: "-s -c -o --separator --output-separator --table-columns",
        yes: &["column -t -s , data.csv"],
        ..RULE
    },
    Rule {
        cmd: "nl",
        yes: &["nl -ba src/main.rs"],
        ..RULE
    },
    Rule {
        cmd: "tac",
        yes: &["tac log.txt"],
        ..RULE
    },
    Rule {
        cmd: "rev",
        yes: &["rev words.txt"],
        ..RULE
    },
    Rule {
        cmd: "fold",
        valued: "-w --width",
        yes: &["fold -w 80 essay.txt"],
        ..RULE
    },
    Rule {
        cmd: "paste",
        valued: "-d --delimiters",
        yes: &["paste -d , a.txt b.txt"],
        ..RULE
    },
    Rule {
        cmd: "xxd",
        valued: "-l -s -c -g",
        yes: &["xxd -l 64 file.bin"],
        no: &["xxd /dev/sda"],
        ..RULE
    },
    Rule {
        cmd: "hexdump",
        valued: "-n -s -e -f",
        yes: &["hexdump -C -n 32 file.bin"],
        ..RULE
    },
    Rule {
        cmd: "od",
        valued: "-N -j -t -A -w",
        yes: &["od -c -N 16 file.bin"],
        ..RULE
    },
    Rule {
        cmd: "strings",
        valued: "-n --bytes",
        yes: &["strings app.bin"],
        no: &["strings /bin/ls"],
        ..RULE
    },
    Rule {
        cmd: "md5sum",
        yes: &["md5sum release.zip"],
        ..RULE
    },
    Rule {
        cmd: "sha1sum",
        yes: &["sha1sum release.zip"],
        ..RULE
    },
    Rule {
        cmd: "sha256sum",
        yes: &["sha256sum release.zip"],
        no: &["sha256sum /etc/shadow"],
        ..RULE
    },
    Rule {
        cmd: "shasum",
        valued: "-a --algorithm",
        yes: &["shasum -a 256 release.zip"],
        ..RULE
    },
    Rule {
        cmd: "cksum",
        yes: &["cksum release.zip"],
        ..RULE
    },
    Rule {
        cmd: "base64",
        yes: &["base64 image.png", "base64 -d payload.txt"],
        no: &["base64 ~/.npmrc"],
        ..RULE
    },
    Rule {
        cmd: "jq",
        denied: "--arg --argjson --slurpfile --rawfile --args --jsonargs -f --from-file -L --library-path",
        valued: "--indent",
        denied_text: Some(concat!(
            r#"(?:^|[^.A-Za-z0-9_$"])env(?-u:\b)|\$ENV(?-u:\b)|(?-u:\b)(?:import|include)"#,
            space!(),
            r#"*"|(?-u:\b)modulemeta(?-u:\b)"#
        )),
        free: Free::Leading(1),
        yes: &[
            "jq . package.json",
            "jq -r '.name' package.json",
            "jq .version package.json",
            "jq .include tsconfig.json",
            "jq '.env' app.json",
            "jq . config/env.json",
        ],
        no: &[
            "jq . /etc/config.json",
            "jq --rawfile k ~/.ssh/id_rsa .",
            "jq -n env",
            "jq -n '$ENV'",
            "jq -n env.OPENAI_API_KEY",
            "jq -n '\"\\(env.HOME)\"'",
            "jq -f filter.jq data.json",
            "jq -L lib 'import \"keys\" as $k; $k' data.json",
        ],
        ..RULE
    },
    Rule {
        cmd: "yq",
        denied: YQ_DENIED,
        // A first operand that names a command, such as `eval`, puts the
        // filter after it, which the rules of `yq eval` and `yq e` judge.
        denied_text: Some(concat!(r"^(?:e|eval|ea|eval-all)$|", yq_reads!())),
        free: Free::Leading(1),
        yes: &[
            "yq .services docker-compose.yml",
            "yq '.jobs.build.env' .github/workflows/ci.yml",
        ],
        no: &[
            "yq -i .a=1 config.yml",
            "yq -n 'env(HOME)'",
            "yq -n '.a = strenv(OPENAI_API_KEY)'",
            "yq -n 'load_str(\"/etc/passwd\")'",
            "yq -n '\"${HOME}\" | envsubst'",
            "yq -n 'eval(\"e\" + \"nv(HOME)\")'",
            "yq --from-file filter.yq config.yml",
            "yq -s '.name' docs.yml",
            "yq --split-exp '.name' docs.yml",
            "yq ea '.a = strenv(OPENAI_API_KEY)' config.yml",
        ],
        ..RULE
    },
    Rule {
        cmd: "yq eval",
        denied: YQ_DENIED,
        denied_text: Some(yq_reads!()),
        free: Free::Leading(1),
        yes: &["yq eval '.services' docker-compose.yml"],
        no: &[
            "yq eval '.a = strenv(OPENAI_API_KEY)' config.yml",
            "yq eval '.a' /etc/app.yml",
        ],
        ..RULE
    },
    Rule {
        cmd: "yq e",
        denied: YQ_DENIED,
        denied_text: Some(yq_reads!()),
        free: Free::Leading(1),
        yes: &["yq e '.services' docker-compose.yml"],
        no: &["yq e '.a = strenv(OPENAI_API_KEY)' config.yml"],
        ..RULE
    },
    // Searching under the working directory.
    Rule {
        cmd: "grep",
        valued: GREP_VALUED,
        pathed: "-f --file --exclude-from",
        pattern_flags: "-e --regexp -f --file",
        free: Free::Leading(1),
        yes: &[
            "grep -rn TODO src",
            "grep -n \"fn main\" main.rs",
            "grep -e 'a b' notes.txt",
            "grep -c error log.txt",
            "grep -rn --include='*.ts' foo src",
            "cat log.txt | grep -i error",
            "grep --color -rn TODO src",
            "grep -rie todo src",
        ],
        no: &[
            "grep -r foo /etc",
            "grep foo *.txt",
            "grep -f /tmp/patterns src",
            "grep --reg x /etc/passwd",
            "grep -r --binary key ~/.ssh",
            "grep --color x /etc/passwd",
            "grep -ie foo /etc/passwd",
            "grep -rie key ~/.ssh",
            "grep url .git/config",
            "grep -r token .git",
        ],
        ..RULE
    },
    Rule {
        cmd: "rg",
        denied: "--pre --pre-glob",
        valued: RG_VALUED,
        pathed: "-f --file --ignore-file",
        pattern_flags: "-e --regexp -f --file --files --type-list",
        free: Free::Leading(1),
        yes: &[
            "rg TODO",
            "rg -n \"fn main\" src",
            "rg --files src",
            "rg -g '*.ts' foo",
            "rg -e foo -e bar lib",
        ],
        no: &[
            "rg --pre cat foo",
            "rg foo /etc",
            "rg foo ~",
            "rg --files /",
            "rg -ie foo /etc",
        ],
        ..RULE
    },
    Rule {
        cmd: "fd",
        denied: "-x --exec -X --exec-batch",
        valued: "-e --extension -t --type -E --exclude -d --max-depth --min-depth --exact-depth -S --size --changed-within --changed-before -o --owner -j --threads --color",
        pathed: "--base-directory --search-path",
        free: Free::Leading(1),
        yes: &["fd -e ts", "fd config src", "fd -H .env"],
        no: &["fd -x rm", "fd pattern /", "fd --base-directory / pattern"],
        ..RULE
    },
    Rule {
        cmd: "eza",
        valued: LISTING_VALUED,
        yes: &["eza -la", "eza --tree -L 2 src"],
        no: &["eza /"],
        ..RULE
    },
    Rule {
        cmd: "exa",
        valued: LISTING_VALUED,
        yes: &["exa -la"],
        no: &["exa ~"],
        ..RULE
    },
    Rule {
        cmd: "dust",
        valued: "-d -n -X -z",
        yes: &["dust -d 2"],
        no: &["dust /"],
        ..RULE
    },
    Rule {
        cmd: "duf",
        free: Free::All,
        yes: &["duf"],
        ..RULE
    },
    // The machine, as it reports itself.
    Rule {
        cmd: "which",
        free: Free::All,
        yes: &["which node", "which -a python3"],
        ..RULE
    },
    Rule {
        cmd: "type",
        free: Free::All,
        yes: &["type ls"],
        ..RULE
    },
    Rule {
        cmd: "command -v",
        free: Free::All,
        yes: &["command -v pnpm"],
        no: &["command rm -rf x"],
        ..RULE
    },
    Rule {
        cmd: "basename",
        free: Free::All,
        yes: &["basename src/app.ts .ts"],
        ..RULE
    },
    Rule {
        cmd: "dirname",
        free: Free::All,
        yes: &["dirname src/app.ts"],
        ..RULE
    },
    Rule {
        cmd: "realpath",
        free: Free::All,
        yes: &["realpath .", "realpath src/../lib"],
        ..RULE
    },
    Rule {
        cmd: "pwd",
        free: Free::All,
        yes: &["pwd", "pwd -P"],
        ..RULE
    },
    Rule {
        cmd: "whoami",
        bare: true,
        yes: &["whoami"],
        ..RULE
    },
    Rule {
        cmd: "id",
        free: Free::All,
        yes: &["id", "id -u"],
        ..RULE
    },
    Rule {
        cmd: "groups",
        free: Free::All,
        yes: &["groups"],
        ..RULE
    },
    Rule {
        cmd: "uname",
        free: Free::All,
        yes: &["uname -a", "uname -m"],
        ..RULE
    },
    Rule {
        cmd: "hostname",
        bare: true,
        yes: &["hostname", "hostname -f"],
        no: &["hostname newname"],
        ..RULE
    },
    Rule {
        cmd: "nproc",
        free: Free::All,
        yes: &["nproc"],
        ..RULE
    },
    Rule {
        cmd: "lscpu",
        free: Free::All,
        yes: &["lscpu"],
        ..RULE
    },
    Rule {
        cmd: "free",
        free: Free::All,
        yes: &["free -m"],
        ..RULE
    },
    Rule {
        cmd: "uptime",
        free: Free::All,
        yes: &["uptime"],
        ..RULE
    },
    Rule {
        cmd: "date",
        denied: "-s --set -f --file",
        free: Free::All,
        yes: &["date", "date +%Y-%m-%d"],
        no: &["date -s 2026-01-01", "date -f ~/.netrc", "date --file=.env"],
        ..RULE
    },
    Rule {
        cmd: "cal",
        free: Free::All,
        yes: &["cal", "cal 2026"],
        ..RULE
    },
    Rule {
        cmd: "ss",
        free: Free::All,
        yes: &["ss -tlnp"],
        ..RULE
    },
    Rule {
        cmd: "netstat",
        free: Free::All,
        yes: &["netstat -an"],
        ..RULE
    },
    // Words, numbers and time.
    Rule {
        cmd: "echo",
        free: Free::All,
        yes: &["echo hello", "echo \"a  b\"", "echo 'it''s'"],
        no: &["echo $(rm x)", "echo `id`", "echo hi > out.txt"],
        ..RULE
    },
    Rule {
        cmd: "printf",
        free: Free::All,
        yes: &["printf '%s\\n' a b"],
        ..RULE
    },
    Rule {
        cmd: "seq",
        free: Free::All,
        yes: &["seq 1 10"],
        ..RULE
    },
    Rule {
        cmd: "true",
        free: Free::All,
        yes: &["true"],
        ..RULE
    },
    Rule {
        cmd: "false",
        free: Free::All,
        yes: &["false"],
        ..RULE
    },
    Rule {
        cmd: "test",
        free: Free::All,
        yes: &["test -f package.json", "test -d src && ls src"],
        ..RULE
    },
    Rule {
        cmd: "sleep",
        free: Free::All,
        yes: &["sleep 2"],
        ..RULE
    },
    Rule {
        cmd: "cd",
        single: true,
        yes: &["cd src", "cd src && ls"],
        no: &[
            "cd ..",
            "cd /",
            "cd ~",
            "cd -",
            "cd && cat .ssh/id_rsa",
            "cd -P && cat .aws/credentials",
            "cd -- && ls",
            "cd .git && cat config",
            "cd .\\. && cat .ssh/id_rsa",
        ],
        ..RULE
    },
    // Git, reporting.
    Rule {
        cmd: "git status",
        free: Free::All,
        yes: &["git status", "git status --short"],
        no: &["git -C /tmp/repo status"],
        ..RULE
    },
    Rule {
        cmd: "git diff",
        denied: "-o --output --ext-diff --no-index",
        free: Free::All,
        yes: &[
            "git diff",
            "git diff --stat HEAD~1",
            "git diff -- src/app.ts",
            "git diff --cached",
        ],
        no: &[
            "git diff --output=x.patch",
            "git diff --ext-diff",
            "git diff --no-index /dev/null /etc/passwd",
        ],
        ..RULE
    },
    Rule {
        cmd: "git log",
        denied: "--output",
        free: Free::All,
        yes: &[
            "git log --oneline -10",
            "git log -p -- README.md",
            "git log -5",
        ],
        no: &["git log --output=x", "git log --outp=x"],
        ..RULE
    },
    Rule {
        cmd: "git show",
        denied: "--output",
        free: Free::All,
        yes: &["git show HEAD --stat", "git show abc123:src/a.ts"],
        ..RULE
    },
    Rule {
        cmd: "git blame",
        free: Free::All,
        yes: &["git blame -L 10,20 src/a.ts"],
        ..RULE
    },
    Rule {
        cmd: "git branch",
        denied: "-d -D -m -M -c -C -f --force --delete --move --copy -u --set-upstream-to --unset-upstream --edit-description",
        bare: true,
        yes: &[
            "git branch",
            "git branch -a",
            "git branch --show-current",
            "git branch -vv",
        ],
        no: &[
            "git branch feature",
            "git branch -D old",
            "git branch -d old",
            "git branch -m a b",
        ],
        ..RULE
    },
    Rule {
        cmd: "git tag",
        denied: "-d -D --delete -a -s -u -f --force -m -F -e",
        bare: true,
        yes: &["git tag", "git tag -l"],
        no: &["git tag v1.0", "git tag -d v1.0"],
        ..RULE
    },
    Rule {
        cmd: "git remote",
        denied: "-v --verbose",
        bare: true,
        yes: &["git remote"],
        no: &[
            "git remote add origin x",
            "git remote remove origin",
            "git remote -v",
            "git remote get-url origin",
        ],
        ..RULE
    },
    Rule {
        cmd: "git describe",
        free: Free::All,
        yes: &["git describe --tags"],
        ..RULE
    },
    Rule {
        cmd: "git ls-files",
        free: Free::All,
        yes: &["git ls-files src"],
        ..RULE
    },
    Rule {
        cmd: "git ls-tree",
        free: Free::All,
        yes: &["git ls-tree -r HEAD --name-only"],
        ..RULE
    },
    Rule {
        cmd: "git rev-parse",
        free: Free::All,
        yes: &["git rev-parse HEAD", "git rev-parse --show-toplevel"],
        ..RULE
    },
    Rule {
        cmd: "git rev-list",
        free: Free::All,
        yes: &["git rev-list --count HEAD"],
        ..RULE
    },
    Rule {
        cmd: "git shortlog",
        free: Free::All,
        yes: &["git shortlog -sn"],
        ..RULE
    },
    Rule {
        cmd: "git cat-file",
        free: Free::All,
        yes: &["git cat-file -p HEAD:README.md"],
        ..RULE
    },
    Rule {
        cmd: "git merge-base",
        free: Free::All,
        yes: &["git merge-base main HEAD"],
        ..RULE
    },
    Rule {
        cmd: "git check-ignore",
        free: Free::All,
        yes: &["git check-ignore -v dist"],
        ..RULE
    },
    Rule {
        cmd: "git count-objects",
        free: Free::All,
        yes: &["git count-objects -vH"],
        ..RULE
    },
    Rule {
        cmd: "git stash list",
        free: Free::All,
        yes: &["git stash list"],
        no: &["git stash", "git stash pop", "git stash drop"],
        ..RULE
    },
    Rule {
        cmd: "git worktree list",
        free: Free::All,
        yes: &["git worktree list"],
        no: &["git worktree add ../x", "git worktree remove x"],
        ..RULE
    },
    Rule {
        cmd: "git config --get",
        denied: "-f --file --blob",
        denied_text: Some(r"(?i-u:url|header|credential|token|pass|secret|proxy)"),
        free: Free::All,
        yes: &["git config --get user.name"],
        no: &[
            "git config user.name Bob",
            "git config --global user.name Bob",
            "git config --get remote.origin.url",
            "git config --get http.extraheader",
            "git config --get-regexp remote",
            "git config --list",
            "git config -l",
            "git config --get -f app.ini db.name",
            "git config --get --file /etc/app.ini db.name",
            "git config --get --blob HEAD:app.ini db.name",
            "git config --get sendemail.smtpPass",
            "git config --get http.proxy",
        ],
        ..RULE
    },
    Rule {
        cmd: "git --version",
        bare: true,
        yes: &["git --version"],
        ..RULE
    },
    Rule {
        cmd: "git version",
        bare: true,
        yes: &["git version"],
        ..RULE
    },
    Rule {
        cmd: "git grep",
        denied: "-O --open-files-in-pager",
        valued: "-e -A -B -C --max-depth",
        pathed: "-f",
        pattern_flags: "-e -f",
        free: Free::Leading(1),
        yes: &["git grep -n TODO -- src", "git grep -e foo"],
        no: &["git grep -O foo", "git grep --open=sh -e foo"],
        ..RULE
    },
    // Git, the working tree.
    Rule {
        cmd: "git add",
        denied: "-p -i -e --patch --interactive --edit",
        yes: &["git add .", "git add src/a.ts src/b.ts", "git add -A"],
        no: &["git add ../other", "git add -p", "git add /tmp/x"],
        ..RULE
    },
    Rule {
        cmd: "git commit",
        denied: "--amend --no-verify -n",
        valued: "-m --message --author --date -C -c --reuse-message --reedit-message --fixup --squash --trailer",
        pathed: "-F --file -t --template",
        free: Free::All,
        yes: &[
            "git commit -m \"fix: a thing\"",
            "git commit -am 'wip'",
            "git commit -m fix -- src/a.ts",
        ],
        no: &[
            "git commit --amend -m x",
            "git commit --no-verify -m x",
            "git commit -n -m x",
            "git commit -F /tmp/msg",
            "git commit --amen -m x",
        ],
        ..RULE
    },
    Rule {
        cmd: "git switch",
        denied: "-f --force --discard-changes -C --force-create",
        free: Free::All,
        yes: &["git switch main", "git switch -c feat/x"],
        no: &[
            "git switch -f main",
            "git switch --discard-changes main",
            "git switch --disc main",
            "git checkout -- src/a.ts",
            "git restore src/a.ts",
            "git reset --hard",
        ],
        ..RULE
    },
    Rule {
        cmd: "git mv",
        yes: &["git mv a.txt b.txt"],
        no: &["git mv a.txt ../b.txt", "git rm a.txt"],
        ..RULE
    },
    // Files and folders under the working directory.
    Rule {
        cmd: "mkdir",
        valued: "-m --mode",
        yes: &["mkdir -p build/out"],
        no: &["mkdir /tmp/x", "mkdir ~/x"],
        ..RULE
    },
    Rule {
        cmd: "touch",
        valued: "-d --date -t",
        pathed: "-r --reference",
        yes: &["touch .gitkeep"],
        no: &["touch /tmp/x", "touch -r /etc/hosts a"],
        ..RULE
    },
    Rule {
        cmd: "cp",
        valued: "-S --suffix --sparse --no-preserve",
        pathed: "-t --target-directory",
        yes: &["cp a.txt b.txt", "cp -r src backup/src"],
        no: &[
            "cp /etc/hosts .",
            "cp a.txt /tmp/",
            "cp -t /tmp a.txt",
            "cp --target=/tmp a.txt",
            "cp --preserve ~/.ssh/id_rsa k",
            "cp --ref ~/.ssh/id_rsa key",
        ],
        ..RULE
    },
    Rule {
        cmd: "mv",
        valued: "-S --suffix",
        pathed: "-t --target-directory",
        yes: &["mv old.txt new.txt"],
        no: &[
            "mv a.txt ~/a.txt",
            "mv -t /tmp a.txt",
            "mv --target-dir=/tmp a.txt",
        ],
        ..RULE
    },
    Rule {
        cmd: "tee",
        yes: &["tee out.log", "tee -a out.log"],
        no: &["tee /tmp/x", "tee ~/.bashrc"],
        ..RULE
    },
    Rule {
        cmd: "unzip",
        denied: "-P",
        pathed: "-d",
        yes: &["unzip -o archive.zip", "unzip archive.zip -d out"],
        no: &["unzip a.zip -d /tmp", "unzip -P secret a.zip"],
        ..RULE
    },
    Rule {
        cmd: "zip",
        denied: "-TT --unzip-command",
        yes: &["zip -r out.zip src"],
        no: &[
            "zip -r /tmp/out.zip src",
            "zip -T --unzip-command \"sh -c id\" out.zip src",
        ],
        ..RULE
    },
    Rule {
        cmd: "gzip",
        yes: &["gzip -k big.log"],
        no: &["gzip /var/log/big.log"],
        ..RULE
    },
    Rule {
        cmd: "gunzip",
        yes: &["gunzip data.gz"],
        no: &["gunzip /tmp/data.gz"],
        ..RULE
    },
    Rule {
        cmd: "bzip2",
        yes: &["bzip2 -k big.log"],
        ..RULE
    },
    Rule {
        cmd: "bunzip2",
        yes: &["bunzip2 data.bz2"],
        ..RULE
    },
    Rule {
        cmd: "xz",
        yes: &["xz -k big.log"],
        ..RULE
    },
    Rule {
        cmd: "unxz",
        yes: &["unxz data.xz"],
        ..RULE
    },
    Rule {
        cmd: "tar",
        denied: "--use-compress-program -I --transform --xform --checkpoint-action --info-script --new-volume-script --to-command -F --rsh-command --rmt-command --absolute-names -P --remove-files",
        valued: "--exclude --strip-components --mtime --owner --group --format -H",
        pathed: "-f --file -C --directory -T --files-from -X --exclude-from",
        yes: &[
            "tar -tzf release.tgz",
            "tar -xzf release.tgz -C out",
            "tar -czf out.tgz src",
            "tar xzf release.tgz",
        ],
        no: &[
            "tar -xzf a.tgz -C /tmp",
            "tar --to-command=cat -xf a.tgz",
            "tar -xf /tmp/a.tgz",
            "tar cf /tmp/x.tar src",
            "tar -I gzip -cf x.tar src",
            "tar -cf out.tar --checkpoint=1 --checkpoint-act=exec=id src",
            "tar --to-comm=sh -xf a.tgz",
        ],
        ..RULE
    },
    // Package managers, reporting only.
    Rule {
        cmd: "npm ls",
        free: Free::All,
        yes: &["npm ls --depth=0"],
        no: &["npm install", "npm run build", "npm publish"],
        ..RULE
    },
    Rule {
        cmd: "npm list",
        free: Free::All,
        yes: &["npm list"],
        ..RULE
    },
    Rule {
        cmd: "npm why",
        free: Free::All,
        yes: &["npm why react"],
        ..RULE
    },
    Rule {
        cmd: "pnpm ls",
        free: Free::All,
        yes: &["pnpm ls"],
        no: &["pnpm add x", "pnpm dev"],
        ..RULE
    },
    Rule {
        cmd: "pnpm list",
        free: Free::All,
        yes: &["pnpm list -r"],
        ..RULE
    },
    Rule {
        cmd: "pnpm why",
        free: Free::All,
        yes: &["pnpm why react"],
        ..RULE
    },
    Rule {
        cmd: "yarn list",
        free: Free::All,
        yes: &["yarn list --depth=0"],
        no: &["yarn add x"],
        ..RULE
    },
    Rule {
        cmd: "yarn why",
        free: Free::All,
        yes: &["yarn why react"],
        ..RULE
    },
    Rule {
        cmd: "bun pm ls",
        free: Free::All,
        yes: &["bun pm ls"],
        no: &["bun add x"],
        ..RULE
    },
    // Toolchains naming their versions.
    Rule {
        cmd: "node --version",
        bare: true,
        yes: &["node --version"],
        no: &["node script.js", "node -e 1"],
        ..RULE
    },
    Rule {
        cmd: "node -v",
        bare: true,
        yes: &["node -v"],
        ..RULE
    },
    Rule {
        cmd: "npm --version",
        bare: true,
        yes: &["npm --version"],
        ..RULE
    },
    Rule {
        cmd: "npm -v",
        bare: true,
        yes: &["npm -v"],
        ..RULE
    },
    Rule {
        cmd: "pnpm --version",
        bare: true,
        yes: &["pnpm --version"],
        ..RULE
    },
    Rule {
        cmd: "pnpm -v",
        bare: true,
        yes: &["pnpm -v"],
        ..RULE
    },
    Rule {
        cmd: "python --version",
        bare: true,
        yes: &["python --version"],
        no: &["python app.py", "python -c 1"],
        ..RULE
    },
    Rule {
        cmd: "python3 --version",
        bare: true,
        yes: &["python3 --version"],
        no: &["python3 app.py"],
        ..RULE
    },
    Rule {
        cmd: "cargo --version",
        bare: true,
        yes: &["cargo --version"],
        no: &["cargo build", "cargo run"],
        ..RULE
    },
    Rule {
        cmd: "rustc --version",
        bare: true,
        yes: &["rustc --version"],
        ..RULE
    },
    Rule {
        cmd: "go version",
        bare: true,
        yes: &["go version"],
        no: &["go run .", "go build ./..."],
        ..RULE
    },
    Rule {
        cmd: "java -version",
        bare: true,
        yes: &["java -version"],
        no: &["java -jar app.jar"],
        ..RULE
    },
    Rule {
        cmd: "ruby --version",
        bare: true,
        yes: &["ruby --version"],
        no: &["ruby app.rb"],
        ..RULE
    },
    Rule {
        cmd: "deno --version",
        bare: true,
        yes: &["deno --version"],
        no: &["deno run app.ts"],
        ..RULE
    },
    Rule {
        cmd: "bun --version",
        bare: true,
        yes: &["bun --version"],
        no: &["bun run dev"],
        ..RULE
    },
];

/// A rule with its word lists resolved once.
struct Compiled {
    prefix: Vec<&'static str>,
    denied: HashSet<&'static str>,
    valued: HashSet<&'static str>,
    pathed: HashSet<&'static str>,
    pattern_flags: HashSet<&'static str>,
    denied_text: Option<Regex>,
    /// Every long flag the lists name.
    long: Vec<&'static str>,
    free: Free,
    bare: bool,
    single: bool,
}

fn words(list: &'static str) -> HashSet<&'static str> {
    list.split(' ').filter(|w| !w.is_empty()).collect()
}

/// The table, compiled once. A pattern that does not compile is a fault
/// of the table, which the boot's check names.
static TABLE: LazyLock<Result<Vec<Compiled>, String>> = LazyLock::new(|| {
    RULES
        .iter()
        .map(|rule| {
            let denied_text = rule.denied_text.map(Regex::new).transpose().map_err(|e| {
                format!("the rule \"{}\" has a pattern that is wrong: {e}", rule.cmd)
            })?;
            let mut long: Vec<&'static str> = Vec::new();
            for list in [rule.denied, rule.valued, rule.pathed, rule.pattern_flags] {
                for flag in list.split(' ') {
                    if flag.starts_with("--") && !long.contains(&flag) {
                        long.push(flag);
                    }
                }
            }
            Ok(Compiled {
                prefix: rule.cmd.split(' ').collect(),
                denied: words(rule.denied),
                valued: words(rule.valued),
                pathed: words(rule.pathed),
                pattern_flags: words(rule.pattern_flags),
                denied_text,
                long,
                free: rule.free,
                bare: rule.bare,
                single: rule.single,
            })
        })
        .collect()
});

/// True when every simple command in the text is one the table covers
/// and may run with no card. False is an abstention, never a refusal.
pub fn judge(command: &str) -> bool {
    let Ok(table) = &*TABLE else {
        return false;
    };
    let mut parser = Parser::new();
    if parser
        .set_language(&tree_sitter_bash::LANGUAGE.into())
        .is_err()
    {
        return false;
    }
    let Some(tree) = parser.parse(command, None) else {
        return false;
    };
    let root = tree.root_node();
    if root.has_error() || !known(root) {
        return false;
    }
    let source = command.as_bytes();
    let calls = commands(root);
    if calls.is_empty() {
        return false;
    }
    calls.iter().all(|call| {
        let tokens: Option<Vec<String>> = call.iter().map(|n| literal(*n, source)).collect();
        tokens.is_some_and(|tokens| table.iter().any(|rule| allowed(rule, &tokens)))
    })
}

/// Runs every rule's own examples through the judge. Fails naming the
/// first rule whose examples it does not honour.
pub fn check_table() -> Result<(), String> {
    if let Err(e) = &*TABLE {
        return Err(format!("the judge table is wrong: {e}"));
    }
    for rule in RULES {
        for example in rule.yes {
            if !judge(example) {
                return Err(format!(
                    "the judge table is wrong: the rule \"{}\" must accept `{example}`",
                    rule.cmd
                ));
            }
        }
        for example in rule.no {
            if judge(example) {
                return Err(format!(
                    "the judge table is wrong: `{example}` must not pass, and a rule beside \"{}\" accepts it",
                    rule.cmd
                ));
            }
        }
    }
    Ok(())
}

/// True when the tree holds nothing outside the grammar the table covers.
fn known(node: Node) -> bool {
    let kind = node.kind();
    let listed = if node.is_named() {
        NAMED.contains(&kind)
    } else {
        TOKENS.contains(&kind)
    };
    if !listed {
        return false;
    }
    let mut cursor = node.walk();
    let children: Vec<Node> = node.children(&mut cursor).collect();
    children.into_iter().all(known)
}

/// Every simple command in the tree, as the nodes of its name and its
/// arguments in order.
fn commands(root: Node) -> Vec<Vec<Node>> {
    let mut found = Vec::new();
    visit(root, &mut found);
    found
}

fn visit<'t>(node: Node<'t>, found: &mut Vec<Vec<Node<'t>>>) {
    if node.kind() == "command" {
        let name = node
            .child_by_field_name("name")
            .and_then(|n| n.named_child(0));
        let mut cursor = node.walk();
        let args: Vec<Node> = node
            .children_by_field_name("argument", &mut cursor)
            .collect();
        found.push(match name {
            Some(name) => std::iter::once(name).chain(args).collect(),
            None => Vec::new(),
        });
        return;
    }
    let mut cursor = node.walk();
    let children: Vec<Node> = node.named_children(&mut cursor).collect();
    for child in children {
        visit(child, found);
    }
}

fn text_of<'s>(node: Node, source: &'s [u8]) -> &'s str {
    node.utf8_text(source).unwrap_or("")
}

/// The text of a fully literal word. A word the text does not resolve —
/// an expansion, an unquoted glob, an unquoted brace that bash may expand,
/// or an unquoted backslash, which bash removes — has none.
fn literal(node: Node, source: &[u8]) -> Option<String> {
    let text = text_of(node, source);
    match node.kind() {
        "word" => (!text.contains(['*', '?', '[', '{', '\\'])).then(|| text.to_string()),
        "number" => Some(text.to_string()),
        "raw_string" => Some(js::slice(text, 1, js::length(text).saturating_sub(1))),
        "string" => {
            let mut cursor = node.walk();
            let mut joined = String::new();
            for part in node.named_children(&mut cursor) {
                if part.kind() != "string_content" {
                    return None;
                }
                joined.push_str(text_of(part, source));
            }
            Some(joined)
        }
        "concatenation" => {
            let mut cursor = node.walk();
            let parts: Vec<Node> = node.named_children(&mut cursor).collect();
            let mut joined = String::new();
            for part in parts {
                joined.push_str(&literal(part, source)?);
            }
            Some(joined)
        }
        _ => None,
    }
}

/// What a flag does to the words after it under a rule.
enum Takes {
    /// It abstains.
    Denied,
    /// It takes the next word as a value.
    Next,
    /// It takes the next word as a path.
    NextPath,
    /// It carries a path after its `=`.
    AttachedPath,
    /// It stands alone.
    Alone,
}

/// One simple command against one rule.
fn allowed(rule: &Compiled, tokens: &[String]) -> bool {
    if rule
        .prefix
        .iter()
        .enumerate()
        .any(|(i, word)| tokens.get(i).map(String::as_str) != Some(*word))
    {
        return false;
    }
    let args = &tokens[rule.prefix.len()..];
    if rule.single && (args.len() != 1 || is_flag(&args[0])) {
        return false;
    }
    let mut free = rule.free;
    if matches!(free, Free::Leading(_)) && args.iter().any(|a| sets_pattern(rule, a)) {
        free = Free::Leading(0);
    }
    let mut operands = 0;
    let mut only_operands = false;
    let mut i = 0;
    while i < args.len() {
        let arg = &args[i];
        i += 1;
        if !only_operands && arg == "--" {
            only_operands = true;
            continue;
        }
        if !only_operands && is_flag(arg) {
            match flag_value(rule, arg) {
                Takes::Denied => return false,
                takes @ (Takes::Next | Takes::NextPath) => {
                    let Some(next) = args.get(i) else {
                        return false;
                    };
                    i += 1;
                    if matches!(takes, Takes::NextPath) && !contained(next) {
                        return false;
                    }
                }
                Takes::AttachedPath => {
                    let at = arg.find('=').map_or(0, |at| at + 1);
                    if !contained(&arg[at..]) {
                        return false;
                    }
                }
                Takes::Alone => {}
            }
            continue;
        }
        operands += 1;
        if rule.bare {
            return false;
        }
        let is_free = match free {
            Free::All => true,
            Free::Leading(count) => operands <= count,
        };
        if is_free {
            if rule.denied_text.as_ref().is_some_and(|t| t.is_match(arg)) {
                return false;
            }
            continue;
        }
        if !contained(arg) {
            return false;
        }
    }
    true
}

/// What a flag does to the words after it under a rule. A short cluster
/// is read letter by letter, and a letter that takes a value takes the
/// rest of the cluster, or the next word when it ends the cluster.
fn flag_value(rule: &Compiled, arg: &str) -> Takes {
    let attached = arg.contains('=');
    let name = match arg.find('=') {
        Some(at) => &arg[..at],
        None => arg,
    };
    let Some(base) = listed(rule, name) else {
        return Takes::Denied;
    };
    if base.starts_with("--") || js::length(base) == 2 {
        if rule.denied.contains(base) {
            return Takes::Denied;
        }
        if rule.pathed.contains(base) {
            return if attached {
                Takes::AttachedPath
            } else {
                Takes::NextPath
            };
        }
        if rule.valued.contains(base) {
            return if attached { Takes::Alone } else { Takes::Next };
        }
        return Takes::Alone;
    }
    let letters: Vec<char> = base.chars().collect();
    for (i, letter) in letters.iter().enumerate().skip(1) {
        let flag = format!("-{letter}");
        if rule.denied.contains(flag.as_str()) {
            return Takes::Denied;
        }
        let path = rule.pathed.contains(flag.as_str());
        if !path && !rule.valued.contains(flag.as_str()) {
            continue;
        }
        if i < letters.len() - 1 {
            if !path {
                return Takes::Alone;
            }
            let rest: String = letters[i + 1..].iter().collect();
            return if contained(&rest) {
                Takes::Alone
            } else {
                Takes::Denied
            };
        }
        return if path { Takes::NextPath } else { Takes::Next };
    }
    Takes::Alone
}

/// The listed long flag a word names. GNU getopt, argp and git take any
/// unique prefix of a long flag, and a word that begins a listed flag may
/// also be the whole name of a flag the lists leave out, so such a word
/// is none, which abstains. Any other word stands for itself.
fn listed<'w>(rule: &Compiled, flag: &'w str) -> Option<&'w str> {
    if !flag.starts_with("--") || js::length(flag) < 3 || rule.long.contains(&flag) {
        return Some(flag);
    }
    (!rule.long.iter().any(|f| f.starts_with(flag))).then_some(flag)
}

/// True when a word sets the pattern, alone or as a letter of a short
/// cluster before any letter that takes the rest, or names no one flag.
fn sets_pattern(rule: &Compiled, word: &str) -> bool {
    let name = word.split('=').next().unwrap_or("");
    let Some(flag) = listed(rule, name) else {
        return true;
    };
    if rule.pattern_flags.contains(flag) {
        return true;
    }
    if !is_flag(flag) || flag.starts_with("--") {
        return false;
    }
    for letter in flag.chars().skip(1) {
        let short = format!("-{letter}");
        if rule.pattern_flags.contains(short.as_str()) {
            return true;
        }
        if rule.valued.contains(short.as_str()) || rule.pathed.contains(short.as_str()) {
            return false;
        }
    }
    false
}

fn is_flag(word: &str) -> bool {
    word.len() > 1 && word.starts_with('-')
}

/// True when the operand names something under the working directory:
/// no absolute path, no home, no drive, no step above it, not the lone
/// dash that is a previous directory to `cd`, and nothing in a `.git`
/// folder, whose `config` may hold a remote's address with its token.
fn contained(word: &str) -> bool {
    if word.is_empty() || word == "-" {
        return false;
    }
    if word.starts_with(['~', '/', '\\']) {
        return false;
    }
    let bytes = word.as_bytes();
    if bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/')
    {
        return false;
    }
    !word
        .split(['\\', '/'])
        .any(|p| p == ".." || p.to_lowercase() == ".git")
}
