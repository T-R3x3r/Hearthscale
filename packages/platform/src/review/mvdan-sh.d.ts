/**
 * `mvdan-sh`, the JavaScript build of mvdan/sh, ships no types. This
 * declares the part of its API the judge uses: one bash parser, the
 * node-type name, the walk, and the node fields the judge reads. A node
 * carries a field only for the types that have it, so every read is
 * optional.
 */
declare module 'mvdan-sh' {
  export interface ShNode {
    /** `File`. */
    Stmts?: ShNode[];
    /** `Stmt`. */
    Cmd?: ShNode;
    Negated?: boolean;
    Background?: boolean;
    Coprocess?: boolean;
    /** `CallExpr`. */
    Args?: ShNode[];
    /** `Word`, `DblQuoted`. */
    Parts?: ShNode[];
    /** `Lit`, `SglQuoted`. */
    Value?: string;
  }

  export interface Syntax {
    NewParser(...options: unknown[]): { Parse(source: string, name: string): ShNode };
    Variant(language: unknown): unknown;
    LangBash: unknown;
    NodeType(node: ShNode): string;
    Walk(node: ShNode, visit: (node: ShNode | null) => boolean): void;
  }

  const sh: { syntax: Syntax };
  export default sh;
}
