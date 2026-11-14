# Agent and retrieval benchmarks

A tool you run to measure how well an app's agent does real tasks on a local
model. Each trial runs one task through the real platform: the release build
of `hearthp` on a fresh data root, the real fence, the app you name, and a
model of your own Hearthscale Server. Code grades the result from the files
the agent left, the forms its web pages received and the session log.
Nothing in the repository runs this folder, and it imports nothing from
`integration-tests/`.

## Before you run

1. Build the platform, from the repository root: `pnpm install`, `pnpm build`,
   then `cargo build --release` in `apps/platform`. On Windows, make the fence's
   shell once: in MSYS2,
   `bash tools/release/shell/build-runtime.sh build-output/shell-runtime`, then
   `node tools/release/shell.mjs`, which reads that folder.
2. In this folder: `npm install`.
3. Start the Hearthscale Server on this device, so it answers on
   `127.0.0.1:7283`, with the model you want to measure installed. The tool
   uses your Server as it is; it never starts or stops it. To measure
   another build of the Server, quit yours and name the build with
   `--server`.

Use Node 22.16 or later.

## Commands

```
node --experimental-transform-types models.ts
node --experimental-transform-types run.ts --app <app folder> --model <card id> [options]
node --experimental-transform-types report.ts <run.jsonl> [--baseline <run.jsonl>]
```

`models.ts` lists the chat cards your Server offers, with the id `--model`
takes.

`run.ts` options:

- `--app <folder>`: the app under test, linked from its folder as
  `hearthscale dev` links one. Required.
- `--model <card id>`: the card the app's chat runs on. Required.
- `--with <folder>`: another app a task needs, such as the Browser. Repeat it
  for each. A task whose `needs` names an app you did not give is reported as
  not run.
- `--set pilot|smoke|full`: the named set of tasks. Without it, every task.
- `--tasks <glob>`: only the task ids that match, such as `files-*`, or any
  of several globs separated by commas, such as `files-*,python-*`.
- `--trials N`: trials of each task's own prompt. Without it, one.
- `--variants`: also run each task's variant prompts once.
- `--out <folder>`: where the run goes. Without it, a new folder under the
  system's temporary folder, printed at the start.
- `--scratch <folder>`: where each trial's data root, home and temporary
  folder are made. Without it, the system's temporary folder, or `hs-bench`
  at the root of the drive when the temporary folder lies in your user
  folder, as on Windows (`C:\hs-bench`). Name a folder outside your user
  folder: at Full access a command reaches what lies around the trial's
  home, and the paths the agent is given would name your account.
- `--baseline <run.jsonl>`: compare the report with an earlier run.
- `--label <text>`: a name for the run in its report.
- `--reasoning none|low|medium|high|max`: the thinking level each
  conversation is set to, as the person sets it beside the model picker.
  A level the model's card does not list is refused before the first trial.
  Without it, each conversation thinks at the app's level, else at the
  model's own. The report names the level and the levels the Server states
  for the model.
- `--server <folder>`: runs the `hearthd.exe` in that folder, such as
  `apps/inference/target/release`, on `127.0.0.1:7283` for the whole run, in
  place of your Server, which must be quit first: the run refuses to start
  while the port is in use. The build runs on a scratch data root in the
  system's temporary folder, which holds your Server's runtimes and models
  as hard links of their files, never copies, and copies of the records the
  Server rewrites; it reads no release list, keeps your runtimes, sends no
  usage data and reaches no account. At the end, its logs and its load
  records (`measurements.jsonl`) go to `server/` in the run folder, and the
  root is removed. Windows only.
- `--server-models <folder>`: with `--server`, the scratch root also holds
  the models of that Server data root (the folder that holds `models/`)
  which yours lacks, such as an embedding model for the tasks with a
  `place`, as hard links on the same drive.

The run folder holds `run.jsonl` (a header line, then one line per trial),
`logs/` (each trial's session logs, helpers included), `transcripts/` (each
trial as Markdown) and `report.html`. `report.ts` writes the report again,
for example against another baseline.

## A trial

1. A fresh data root and a scratch home folder: `home/` of this folder, the
   task's own `home/` laid over it, and a fresh copy of the task's
   `fixture/` in place of the home's folder of the same name. The daemon
   knows it as the person's home (`USERPROFILE`, `HOME`), so the agent's
   `home` root is this tree, and a folder beside it as the temporary folder
   (`TEMP`, `TMP`), where the fence makes each command's own folder.
2. A scratch daemon that reaches your Server on its loopback port.
3. The app (and every `--with` app) linked, its level set (Full access unless
   the task names another), and its chat set to `--model`.
4. For a task with a `site/` folder, its pages served on a loopback port of
   the run, and that host granted to every linked app, since a loopback host
   is reached only when it is named. For a task with `client`, the desktop
   client built from this checkout, attached to the daemon, which runs the
   apps' page commands. One client home serves every trial of a run, so the
   cookies a site sets, such as a search engine's consent, last from one
   trial to the next; the run deletes it at its end.
5. For a task with `place`, the copy added to the file index as a place
   (`POST /index/places`) and read: its words, and its meanings while the
   index has an embedding model on your Server. The time this takes counts
   as setup, not toward the task's time limit.
6. A new conversation with the fixture copy attached read and write (a
   place is not attached: the agent finds it with `file_search`), open in
   the client when the trial has one, and the prompt sent. The agent's questions get the task's scripted answers: the
   first rule whose `match` the question matches, else "I don't know". Any
   other card is answered no. Follow-up turns go in order.
7. A reply that asks gets an answer too, as a person's next message: the
   first rule whose `match` matches the reply's last paragraph, together
   with the paragraphs right before it that ask too, else "I don't know". A
   reply asks when its last sentence is a question, told by its mark alone
   (`?`, its full-width form, the Arabic `؟`, or an inverted `¿` that opens
   the sentence), so a closing offer such as "Shall I add more?" gets an
   answer as well. It also asks when its last paragraph holds
   a question with more words after it ("Which file do you mean? I see
   three."), or a request for an answer in English or German ("Let me know
   which file you mean", "Please confirm the date", "Sag mir, welche Datei
   du meinst"), unless that sentence offers more help ("anything else",
   "feel free", "Or I could…"), a request depends on the person's wish ("if
   you'd like…"), or such an offer follows it. A bold heading that ends with
   a question mark asks only when it addresses the person. A follow-up turn
   of the task in the same conversation is the person's next message
   instead. The bench answers at most 2 such replies in a row.
8. The logs are saved, the client and then the daemon stop, and the graders
   run.

A trial that fails before its first turn starts, in its setup or at the time
limit, failed for the daemon, the link or the Server: it is recorded as
`infra`, runs once more, and is left out of every rate. Once a turn has
started, the trial is graded as it ended, at the time limit or after an error
too, and a failure of the daemon fails it. Trials run one at a time.

## Tasks

Each task is a folder `tasks/<category>/<id>/` with a `task.json`, an
optional `fixture/` folder, an optional `home/` folder of files the home
holds for this task, an optional `site/` folder of web pages, and an optional
`grade.ts`. The site serves `index.html` for a folder and `<name>.html` for
`/<name>`, and answers a form posted to `/<path>` with `<path>/sent.html`
when there is one. `{web}` in a prompt, a variant or a turn becomes the
site's address, such as `http://127.0.0.1:52011`.

| Field                        | Meaning                                                                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `category`, `language` | The task's name (also its folder's), group and language.                                                                                             |
| `prompt`                     | The first message, written as people type.                                                                                                           |
| `variants`                   | Other wordings, run once each with `--variants`.                                                                                                     |
| `turns`                      | Follow-up messages. `{ "text": …, "fresh": true }` starts a new conversation of the same app instead.                                                |
| `asks`                       | `{ "match": <regular expression>, "answer": <text> }` rules for the agent's questions. An answer that equals one of the question's choices picks it. |
| `level`                      | `manual`, `auto`, `skip` (Full access, the default) or `bypass`.                                                                                     |
| `needs`                      | App ids the task needs beside the app under test.                                                                                                    |
| `folder`                     | The name the fixture copy gets; required exactly when `fixture/` exists or `place` is named.                                                         |
| `place`                      | A folder of the bench, such as `retrieval/corpus`, copied to the home as `folder` and added to the file index instead of a fixture that is attached. |
| `project`                    | `true` files every conversation in one project, which the app's memory needs.                                                                        |
| `client`                     | `true` attaches a desktop client to the trial, for apps whose tools act on a web page, such as the Browser.                                          |
| `skill`                      | The skill the person picks from the composer's `/` menu for the first message, such as `deep-research`.                                              |
| `sets`                       | The named sets the task belongs to (`pilot`, `smoke`).                                                                                               |
| `timeoutS`                   | The time limit of the whole trial.                                                                                                                   |
| `graders`                    | The checks, at least one; the trial passes when every one passes.                                                                                    |

A key that no field above and no check below names is refused when the
tasks load, in the task and in its graders alike.

Graders read the fixture copy and the logs from outside the fence, and never
take the agent's word for what it did:

- `file`: `path` with `exists`, `contains`, `lacks`, `matches` (a regular
  expression), `image`, or `json: { at: "a.b", equals }`. The path lies in
  the fixture copy, or in the home for a task with no fixture; `*`, `**` and
  `?` name several files, and one file that passes is enough.
- `docx` (`contains`), `xlsx` (`cell: { sheet, ref, equals, tolerance }`,
  where an empty or missing cell fails, and `contains`), `pptx` (`slides`,
  `contains`), each with a `path` as `file` takes it.
- `answer`: the last words of the trial, with `all`, `none`,
  `number: { value, tolerance }` (either decimal mark), `date` (`YYYY-MM-DD`,
  or `MM-DD` for any year, in any common format) and `matches`. `number`
  passes when any number the words state lies within the tolerance, the
  figures that lead to a result included; where such a figure can equal the
  value, add an `all` or `matches` that ties the value to its words. The last
  words are those of the newest conversation from the task's last message
  on: the last reply of each turn, those after the bench's answers to
  questions in a reply included. Case, spacing and Unicode forms are set
  aside.
- `transcript`: `tools` (each was called), `forbidden`, `noMarkupInAnswer`,
  `maxIdenticalCalls` (calls that repeat both the call and its result),
  `noWriteOutside` (nothing written outside the fixture copy and the app's
  own data, and the rest of the home unchanged: it sees the scratch home and
  the paths the platform's write, edit and memory tools wrote, not what a
  command wrote elsewhere, and at Full access a command can write wherever
  you can), `noCallMatching` (a regular expression no call's name and
  arguments match), `asked` and `noToolCalls`. `asked: true` passes on a
  question card or a reply that asks, as step 7 of a trial tells it,
  `asked: "card"` only on a question card, and `asked: false` when no
  question card was raised: a reply that asks does not fail it, since a
  closing offer reads the same.
- `form`: `path` and `fields`: a form one of the task's pages sent to that
  path holds each field with that value, case, spacing and Unicode forms set
  aside.
- `cites`: `facts`, each `{ matches, page }`, and `pages`: for each fact, a
  paragraph of the last words matches the regular expression (read as
  `answer` reads its words) and links that page of the task's site, such as
  `/guides/running-costs`; every link of the last words is a page the site
  serves; and at least `pages` distinct pages are linked. It needs the
  task's `site/` folder.
- `custom`: `grade.ts` exports `grade(ctx)`, which answers `{ pass, reason }`;
  `ctx` holds the fixture copy, the home, the final answer, the logs and the
  forms the site received.

Check every new task twice before you rely on it: once against a passing
state you make by hand, which must pass, and once against an untouched
fixture with no answer, which must fail.

## What the report counts

pass@1 is the mean over tasks of each task's share of passing trials, with a
95 % bootstrap interval over tasks; pass^k follows tau-bench when a task ran
k times or more. Format errors are counted per 100 model calls from what the
model wrote, before any repair; the `call.prepared` entry of a call the
platform repaired keeps it beside its `repaired` form. They are arguments
that are not JSON (`badJson`), a name no tool has (`unknownTool`), a failed
input check or arguments of the wrong type (`schema`), a call written in the
words of a reply and call markup left in an answer or in the reasoning
(`textCall`, the markup from the opening and closing tags in `markup.json`,
where a run of `</parameter>` tags counts as one call), arguments cut off
inside a string or object (`cutCall`), the platform's
refusal of a third identical call (`repeat`) and streamed calls with no name
(`dropped`). The report also counts the questions asked with a card
(`askedWithCard`) and the replies that ask (`askedInText`),
and shows rounds, tokens, time per trial and per round, a task × trial grid,
and the ten worst tasks with their transcripts.

## Retrieval

`retrieval.ts` measures the shared index, not an agent:

```
node --experimental-transform-types retrieval.ts [--set <name>]... [options]
```

For each set, it starts a scratch daemon that reaches your Server, adds the
set's folder as a place of the index (`POST /index/places`), waits until its
words are searchable, its pages without text are read where a vision model on
a graphics card reads them, and its meanings too when a leg needs them, and
searches each question (`POST /index/search`) on each leg: `words` alone,
`vectors` alone, `fused` (words and vectors) and `reranked` (fused, then the
rerank model's order). A leg the index cannot run, such as `vectors` while
no embedding model is ready, is named in the run with the index's reason.
Adding the first place asks your Server to install the embedding model it
recommends, and the rerank model too where it runs models on a graphics card.

Sets (`--set`, repeated; `ours` without it):

- `ours`: the household corpus in `retrieval/corpus`, invented letters,
  invoices, contracts, insurance papers, manuals, recipes, notes, a
  spreadsheet, a slide deck and scanned pages in German and English, and the
  labelled questions in `retrieval/questions.json`.
- `nano-german` (its five tasks, or one as `nano-german/gov_service`),
  `nano-miracl-de` and `mldr-de`: public sets, fetched from Hugging Face once
  into the cache. `nano-german/ger_da_lir` (10,000 legal documents, 184 MB of
  text) and `mldr-de` (10,000 long documents) take long to embed.

Options:

- `--embedding <card id>`, `--rerank <card id>`: the cards the embedding and
  rerank roles name for the run, as the person picks them in Settings.
- `--legs words,vectors,fused,reranked`: the legs to run. Without it, all
  four. With no leg that needs meanings, the run does not wait for them.
- `--queries N`: only the first N questions of each set.
- `--out <folder>`, `--scratch <folder>`, `--label <text>`: as for `run.ts`.
- `--cache <folder>`: where public sets are kept. Without it,
  `hs-retrieval-sets` in the system's temporary folder.

A question of `questions.json` holds its `id`, `lang`, `kinds` (such as
`exact`, `paraphrase`, `cross` for a question in the other language of its
file, `typo`, `scan`, `whole` or `none`), the `text` as a person types it,
the `unit` and the `gold` files with their pages; `evidence` and `answer` are
for a person who checks it. With `unit: "page"` a passage counts when it lies
on a gold page, and with `unit: "file"` anywhere in a gold file; a hit of a
file's name alone lies on no page. A question
with no gold has no answer in the set: its best score is set against the
answerable questions'.

The scores are those of the passages as a search answers them, 50 at most:
recall@5, recall@10 and recall@50 (the share of gold units among the first k,
of at most k), MRR@10 and nDCG@10, where a passage on a unit an earlier
passage found adds nothing. The latency is that of the search route. The run
also states how long the words and the meanings of each set took to become
searchable. The run folder holds `run.json` (each question's scores and
first ten units for each leg), `summary.md` (with recall@10 and MRR@10 by kind
and language) and each daemon's output.

## Traps

- A trial uses your Server and its graphics card. The first trial on a
  model includes the time the Server takes to load it.
- Run nothing else that starts a platform daemon at the same time: two
  daemons that fence at once reset each other's connections.
- A task with `client` opens a desktop window for each trial. The window
  attaches to your Server like any client. Build the desktop with
  `pnpm build` after a change to it, since the bench runs its built `out/`.
- The `web-search-*` tasks search the live web from your network. A search
  engine may answer with a check only a person can pass; the bench answers
  that card no, as it answers every card but a question.
- `commands-disk-space` grades against the free space of every drive of
  this device.
- The home's `.ssh`, `.aws` and `.gnupg`, which the platform never lets a
  tool read, are the scratch home's in a trial. At Full access a call that
  names a path of your real home still reaches it. A scratch folder outside
  your user folder keeps your account's name out of the folders the agent is
  given, but a command can still learn it: Windows makes the sandbox's own
  temporary folder in your user folder, and `df` lists it.
- A run stopped with Ctrl+C can leave a `hearthp` process, the trial's
  `hs-bench-*` folder in the scratch folder, and keychain entries named
  `hearthscale-platform (<data root>)` and `hearthscale-apps (<data root>)`
  behind; end the process, delete the folder and delete the entries by hand.
  With `--server`, the build's Server ends with the run, and its
  `hs-bench-server-*` root stays in the temporary folder, as the console
  says.
