import { existsSync, readFileSync, readdirSync } from "node:fs"
import { dirname, extname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import {
  COMPONENT_IMPORTS,
  FORBIDDEN_DEPENDENCIES,
  SOURCE_EXTENSIONS,
  SOURCE_ROOTS,
} from "./constants/architecture.mjs"

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)

    return SOURCE_EXTENSIONS.includes(extname(path)) ? [path] : []
  })
}

function runtimeImport(node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause
    if (clause?.isTypeOnly) return

    const bindings = clause?.namedBindings
    if (
      !clause?.name &&
      bindings &&
      ts.isNamedImports(bindings) &&
      bindings.elements.length &&
      bindings.elements.every((binding) => binding.isTypeOnly)
    )
      return

    return node.moduleSpecifier.text
  }

  if (ts.isExportDeclaration(node)) {
    if (node.isTypeOnly) return

    const clause = node.exportClause
    if (
      clause &&
      ts.isNamedExports(clause) &&
      clause.elements.length &&
      clause.elements.every((binding) => binding.isTypeOnly)
    )
      return

    return node.moduleSpecifier?.text
  }

  if (
    ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ImportKeyword &&
    node.arguments[0] &&
    ts.isStringLiteral(node.arguments[0])
  )
    return node.arguments[0].text
}

function resolveImport(file, specifier) {
  const target = resolve(dirname(file), specifier)
  const candidates = extname(target)
    ? [target]
    : SOURCE_EXTENSIONS.flatMap((extension) => [
        target + extension,
        join(target, "index" + extension),
      ])

  return candidates.find(existsSync)
}

function findCycles(graph) {
  const visited = new Set()
  const active = []
  const cycles = []

  function visit(file) {
    const index = active.indexOf(file)
    if (index !== -1) {
      cycles.push([...active.slice(index), file].join(" → "))
      return
    }
    if (visited.has(file)) return

    active.push(file)
    for (const target of graph.get(file) ?? []) visit(target)
    active.pop()
    visited.add(file)
  }

  for (const file of graph.keys()) visit(file)

  return cycles
}

const root = fileURLToPath(new URL("../../", import.meta.url))
const name = (path) => relative(root, path).split(sep).join("/")
const graph = new Map()
const errors = []

for (const file of SOURCE_ROOTS.flatMap((dir) =>
  sourceFiles(join(root, dir)),
)) {
  const path = name(file)
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  )
  const dependencies = new Set()
  graph.set(path, dependencies)

  function inspect(node) {
    const line =
      source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
    if (
      path.startsWith("tui/src/") &&
      !path.startsWith("tui/src/types/") &&
      (ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isTypeLiteralNode(node))
    )
      errors.push(`${path}:${line}: move type declarations to types/`)

    const specifier = runtimeImport(node)
    if (specifier?.startsWith(".")) {
      const target = resolveImport(file, specifier)
      if (!target)
        errors.push(`${path}:${line}: unresolved import ${specifier}`)
      else {
        const destination = name(target)
        dependencies.add(destination)
        const forbidden = FORBIDDEN_DEPENDENCIES.some(
          (rule) =>
            path.startsWith(rule.from) && destination.startsWith(rule.to),
        )
        const componentDomainImport =
          path.startsWith("tui/src/components/") &&
          !COMPONENT_IMPORTS.some((allowed) => destination.startsWith(allowed))

        if (forbidden || componentDomainImport)
          errors.push(`${path}:${line}: forbidden dependency on ${destination}`)
      }
    }

    ts.forEachChild(node, inspect)
  }

  inspect(source)
}

errors.push(
  ...findCycles(graph).map((cycle) => `Runtime import cycle: ${cycle}`),
)
if (errors.length) {
  console.error(errors.join("\n"))
  process.exitCode = 1
} else {
  console.log(
    `Architecture OK: ${graph.size} modules; no runtime import cycles, forbidden dependencies or misplaced types.`,
  )
}
