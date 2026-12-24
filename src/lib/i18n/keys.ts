import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

/**
 * Mengumpulkan semua teks antarmuka yang harus punya terjemahan Inggris (dipakai tes `i18n.test.ts`, bukan aplikasi):
 * argumen teks `t("…")`, pesan `jsonError(…, "…")` dan `UserFacingError("…")` (ditampilkan lewat `t(...)` di klien),
 * serta nilai string dari konstanta label yang ditampilkan lewat `t(KONSTANTA[...])`.
 */

const LABEL_CONSTANTS = new Set([
  "SESSION_LABEL",
  "PERMISSION_LABEL",
  "SCOPE_LABEL",
  "CHUNK_MESSAGE",
  "STATUS_LABEL",
  "ROLE_LABEL",
  "ROLE_NOTE",
  "THEME_LABEL",
  "THEME_NOTE",
  "DETAIL_LABEL",
  "NAV",
  "KINDS",
  "steps",
  "brains",
  "copy",
  "GROUPS",
  "LABEL",
  "VIEW_LABEL",
  "PROGRESS_LABEL",
  "UPGRADE_LABEL",
  "BADGE_LABEL",
  "MARK_LABEL",
  "TAB_LABEL",
  "TAB_HINT",
]);
const MESSAGE_CALLS = new Set(["jsonError", "UserFacingError", "ShareError"]);
/** Komponen yang menerjemahkan prop `label`-nya sendiri. */
const LABEL_COMPONENTS = new Set(["LoadingAnnouncement", "AuthFormSkeleton", "CardPageSkeleton"]);
/** Bukan teks antarmuka: skema database (`brains`) dan prompt AI (label sesi untuk model, tetap bahasa Indonesia). */
const SKIP_FILES = new Set(["schema.ts", "prompts.ts"]);
/** Properti yang berisi kunci, alamat, atau kelas CSS, bukan teks. */
const SKIP_PROPS = ["href", "value", "jenis", "key", "tone"];

function walk(dir: string, out: string[]) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !full.includes(`${path.sep}i18n${path.sep}`) && !SKIP_FILES.has(entry.name)) out.push(full);
  }
}

export function collectKeys(root: string): Map<string, string> {
  const files: string[] = [];
  walk(path.join(root, "src"), files);
  const keys = new Map<string, string>();
  const add = (text: string, where: string) => {
    if (/[A-Za-zÀ-ÿ]{2,}/.test(text) && !keys.has(text)) keys.set(text, where);
  };
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const where = (node: ts.Node) => `${path.relative(root, file)}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const callee = node.expression;
        const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
        const args = node.arguments ?? ts.factory.createNodeArray();
        const literal = (arg: ts.Expression | undefined) =>
          arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) ? arg.text : null;
        if (name === "t") {
          const first = literal(args[0]);
          if (first !== null) add(first, where(node));
          // t(a ?? "cadangan")
          if (args[0] && ts.isBinaryExpression(args[0])) {
            const right = literal(args[0].right);
            if (right !== null) add(right, where(node));
          }
          // t(kondisi ? "a" : "b")
          if (args[0] && ts.isConditionalExpression(args[0])) {
            for (const branch of [args[0].whenTrue, args[0].whenFalse]) {
              const text = literal(branch);
              if (text !== null) add(text, where(node));
            }
          }
        }
        if (MESSAGE_CALLS.has(name)) {
          for (const arg of args) {
            const text = literal(arg);
            if (text !== null) add(text, where(node));
          }
        }
      }
      if (
        ts.isJsxAttribute(node) &&
        node.name.getText() === "label" &&
        node.initializer &&
        ts.isStringLiteral(node.initializer) &&
        LABEL_COMPONENTS.has(node.parent.parent.tagName.getText())
      ) {
        add(node.initializer.text, where(node));
      }
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && LABEL_CONSTANTS.has(node.name.text) && node.initializer) {
        const collect = (n: ts.Node) => {
          // Nama properti adalah kunci (mis. `"poin-kunci"`), bukan teks; hanya nilainya yang dibaca.
          if (ts.isPropertyAssignment(n)) {
            if (!SKIP_PROPS.includes(n.name.getText())) collect(n.initializer);
            return;
          }
          if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text, where(n));
          ts.forEachChild(n, collect);
        };
        collect(node.initializer);
      }
      if (ts.isFunctionDeclaration(node) && node.name?.text === "explain") {
        const collect = (n: ts.Node) => {
          if (ts.isReturnStatement(n) && n.expression && ts.isStringLiteral(n.expression)) add(n.expression.text, where(n));
          if (ts.isBinaryExpression(n) && ts.isStringLiteral(n.right)) add(n.right.text, where(n));
          ts.forEachChild(n, collect);
        };
        collect(node);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return keys;
}
