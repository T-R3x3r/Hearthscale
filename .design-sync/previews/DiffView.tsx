import { DiffView } from '@hearthscale/ui';

// The view fills the panel it is drawn in, so every story gives it a box of
// the shell's own colours to fill.

const stage: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  width: 720,
  height: 320,
  borderRadius: 12,
  border: '1px solid var(--winb)',
  overflow: 'hidden',
  background: 'var(--win)',
};

const WHOLE_FILE = `import { format } from './format.js';

/** One greeting, in the caller's own words. */
export const DEFAULT_NAME = 'friend';

export function greet(name: string) {
  return 'Hello, ' + name;
}
`;

const PATCH = `diff --git a/src/greet.ts b/src/greet.ts
index 1a2b3c4..5d6e7f8 100644
--- a/src/greet.ts
+++ b/src/greet.ts
@@ -6,3 +6,4 @@ import { format } from './format.js';
 export function greet(name: string) {
-  return 'Hello, ' + name;
+  const trimmed = name.trim();
+  return \`Hello, \${trimmed}\`;
 }
diff --git a/src/format.ts b/src/format.ts
new file mode 100644
--- /dev/null
+++ b/src/format.ts
@@ -0,0 +1,3 @@
+export const format = (value: number) => value.toFixed(2);
+
+export const round = (value: number) => Math.round(value);
`;

const RENAME = `diff --git a/src/old-name.ts b/src/new-name.ts
similarity index 92%
rename from src/old-name.ts
rename to src/new-name.ts
--- a/src/old-name.ts
+++ b/src/new-name.ts
@@ -1,3 +1,3 @@
 export const version = 3;
-export const label = 'old';
+export const label = 'new';
 export const ready = true;
`;

/** Two files: one changed above an unmodified run, one added whole. */
export function Patch() {
  return (
    <div className="hs-shell" style={stage}>
      <DiffView patch={PATCH} loadFile={() => Promise.resolve(WHOLE_FILE)} />
    </div>
  );
}

/** A rename, shown as `old → new` on the file header. */
export function Rename() {
  return (
    <div className="hs-shell" style={stage}>
      <DiffView patch={RENAME} loadFile={() => Promise.resolve('')} />
    </div>
  );
}

/** Text the parser does not read: the reason on the bar, the text below it. */
export function Raw() {
  return (
    <div className="hs-shell" style={stage}>
      <DiffView
        patch={'The build failed before it wrote a patch.\nSee the log for what it said.'}
        loadFile={() => Promise.resolve('')}
      />
    </div>
  );
}
