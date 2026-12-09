// Plain support module (not a test file): the token stream of a JavaScript
// source as the TypeScript parser sees it. Comments and whitespace are trivia
// and never tokens; string, template and regular-expression tokens keep their
// full text, newlines and indentation included (issue #271).
import ts from 'typescript';

export function jsTokens(text: string): Array<[number, string]> {
  const sf = ts.createSourceFile('view.mjs', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const diagnostics = (sf as any).parseDiagnostics ?? [];
  if (diagnostics.length) {
    throw new Error(`parse error: ${ts.flattenDiagnosticMessageText(diagnostics[0].messageText, '\n')}`);
  }
  const out: Array<[number, string]> = [];
  const walk = (node: ts.Node) => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    const children = node.getChildren(sf);
    if (children.length === 0) {
      if (node.kind !== ts.SyntaxKind.EndOfFileToken) out.push([node.kind, node.getText(sf)]);
      return;
    }
    for (const c of children) walk(c);
  };
  walk(sf);
  return out;
}
