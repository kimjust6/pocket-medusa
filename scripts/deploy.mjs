import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

function getProdNodeModulesIncludes() {
    const raw = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], {
        cwd: rootDir,
        encoding: 'utf8',
    })

    const dirs = raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(1) // first line is rootDir

    const folderSet = new Set()
    const patternSet = new Set()

    for (const absDir of dirs) {
        if (!fs.existsSync(absDir)) continue
        const rel = path.relative(rootDir, absDir).split(path.sep).join('/')
        if (!rel.startsWith('node_modules/')) continue

        // Ensure parent node_modules folders (e.g. node_modules, pkg/node_modules) are included as folder entries
        const parts = rel.split('/')
        for (let i = 0; i < parts.length; i++) {
            if (parts[i] === 'node_modules') {
                folderSet.add(parts.slice(0, i + 1).join('/'))
            }
        }

        patternSet.add(rel)
        patternSet.add(`${rel}/**/*`)
    }

    return [...folderSet, ...patternSet]
}

const cliArgs = process.argv.slice(2)
const instanceName = cliArgs.find((arg) => !arg.startsWith('-')) || 'medusa'
const extraFlags = cliArgs.filter((arg) => arg !== instanceName)

const prodNodeModulesIncludes = getProdNodeModulesIncludes()
const includes = ['pb_*/**/.well-known', 'pb_*/**/.well-known/**/*', ...prodNodeModulesIncludes]
const excludes = [
    'pb_data',
    'pb_data/**/*',
    'pb_migrations/*.db*',
    'package.json',
    'bun.lock',
    'bun.lockb',
    'patches',
    'patches/**/*',
    'tests/**/*',
]

console.log(`[deploy] Deploying to "${instanceName}" with ${prodNodeModulesIncludes.length} prod node_modules patterns...`)

const phioArgs = ['phio', 'deploy', instanceName, ...extraFlags, '-i', ...includes, '-e', ...excludes]
const result = spawnSync('npx', phioArgs, {
    cwd: rootDir,
    stdio: 'inherit',
})

if (result.error) {
    throw result.error
}
process.exit(result.status ?? 0)
