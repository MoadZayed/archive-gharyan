import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, "..");
const cache = new Map();
function source(file) {
  if (!cache.has(file)) cache.set(file, ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true));
  return cache.get(file);
}
function definition(name, file) {
  const ast = source(file);
  for (const statement of ast.statements) {
    if (ts.isVariableStatement(statement)) {
      const declaration = statement.declarationList.declarations.find(d => d.name.getText(ast) === name);
      if (declaration?.initializer) return { node: declaration.initializer, file };
    }
    if (ts.isImportDeclaration(statement) && statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)) {
      const binding = statement.importClause.namedBindings.elements.find(e => e.name.text === name);
      const specifier = statement.moduleSpecifier.text;
      if (binding && specifier.startsWith(".")) return definition(binding.propertyName?.text ?? binding.name.text, path.resolve(path.dirname(file), specifier.endsWith(".ts") ? specifier : specifier + ".ts"));
    }
  }
  throw new Error(`Unresolved router ${name} in ${file}`);
}
const rows = [];
function walk(node, file, prefix) {
  if (ts.isIdentifier(node)) {
    const resolved = definition(node.text, file);
    return walk(resolved.node, resolved.file, prefix);
  }
  if (!ts.isCallExpression(node) || !node.arguments[0] || !ts.isObjectLiteralExpression(node.arguments[0])) throw new Error(`Unrecognized router ${prefix}`);
  for (const property of node.arguments[0].properties) {
    if (!ts.isPropertyAssignment(property)) throw new Error(`Unrecognized property ${prefix}`);
    const name = prefix + property.name.getText(source(file)).replace(/["']/g, "");
    const expression = property.initializer;
    if (ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression) && ["query", "mutation", "subscription"].includes(expression.expression.name.text)) {
      let base = expression;
      while (ts.isCallExpression(base) || ts.isPropertyAccessExpression(base)) base = base.expression;
      const line = source(file).getLineAndCharacterOfPosition(property.getStart()).line + 1;
      rows.push([name, expression.expression.name.text, base.getText(source(file)), path.relative(root, file).replaceAll("\\", "/") + ":" + line]);
    } else walk(expression, file, name + ".");
  }
}
const entry = definition("appRouter", path.join(root, "server/routers.ts"));
walk(entry.node, entry.file, "");
const http = [];
for (const relative of ["server/index.ts", "server/_core/oauth.ts"]) {
  const file = path.join(root, relative);
  const ast = source(file);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ["get", "post", "put", "patch", "delete", "use"].includes(node.expression.name.text) && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text.startsWith("/")) {
      http.push([node.expression.name.text, node.arguments[0].text, relative + ":" + (ast.getLineAndCharacterOfPosition(node.getStart()).line + 1)]);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
}
const table = (headers, entries) => [headers, headers.map(() => "---"), ...entries].map(row => "| " + row.join(" | ") + " |").join("\n");
const document = `# جرد مسارات GITA\n\nيُولّد بالأمر node scripts/inventory-routes.mjs. يتطلب تفسير الحماية مراجعة شروط المعالج أيضاً.\n\nعام: publicProcedure. هوية اختيارية: optionalStudentProcedure. حساب مسجل: studentProcedure. حساب معتمد: verifiedProcedure. مدير: adminProcedure. مدير أو مشرف: moderatorProcedure. أستاذ: professorProcedure. حساب أو مدير: studentOrAdminProcedure. nonProfStudentProcedure يمنع الأستاذ.\n\n## tRPC (${rows.length})\n\n${table(["الإجراء", "النوع", "وسيط الحماية", "المصدر"], rows)}\n\n## HTTP والمداخل\n\n${table(["الطريقة", "المسار", "المصدر"], http)}\n\nWebSocket يتحقق من توقيع الجلسة والأصل ويمنع الأستاذ ويقيد البث بالكلية في server/ws.ts. مسارات الصحة وGoogle عامة. التنزيل يطبق evaluateFileAccessForRequest، وتصدير XLSX يتحقق من Admin JWT. مسارا الرفع القديم وRSS مغلقان. Swagger للتطوير فقط.\n`;
fs.writeFileSync(path.join(root, "docs/ROUTE-INVENTORY.md"), document);
console.log(`Inventoried ${rows.length} tRPC procedures and ${http.length} HTTP entries.`);
