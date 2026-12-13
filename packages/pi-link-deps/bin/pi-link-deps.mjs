#!/usr/bin/env node
// @ts-check

import {readFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'

import {linkPiDeps} from '../src/index.mjs'

const HELP = `Usage: pi-link-deps [options]

Symlink the @earendil-works/* and typebox packages from a local managed Pi install into a
repo's node_modules so TypeScript, editors, and eslint match the installed Pi.

Options:
  -d, --dir <path>    Target repo (default: $INIT_CWD, then cwd)
  -r, --root <path>   Pi install root (default: $PI_MANAGED_INSTALL_ROOT, then ~/.pi/agent/install)
  -q, --quiet         Only print warnings and errors
      --strict        Exit non-zero when linking is skipped
  -h, --help          Show this help
  -v, --version       Show the package version
`

/**
 * @param {string[]} argv
 */
function parseArgs (argv) {
    const options = {quiet: false, strict: false, help: false, version: false, unknown: ''}

    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index]

        if (arg === '-h' || arg === '--help') options.help = true
        else if (arg === '-v' || arg === '--version') options.version = true
        else if (arg === '-q' || arg === '--quiet') options.quiet = true
        else if (arg === '--strict') options.strict = true
        else if (arg === '-d' || arg === '--dir') {
            options.dir = argv[index += 1]
        } else if (arg === '-r' || arg === '--root') {
            options.root = argv[index += 1]
        } else if (arg.startsWith('-')) {
            options.unknown = arg
        } else {
            options.dir = arg
        }
    }

    return options
}

const options = parseArgs(process.argv.slice(2))

if (options.help) {
    process.stdout.write(HELP)
    process.exit(0)
}

if (options.version) {
    const pkgPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json')
    process.stdout.write(`${JSON.parse(readFileSync(pkgPath, 'utf8')).version}\n`)
    process.exit(0)
}

if (options.unknown) {
    process.stderr.write(`[pi-link-deps] Unknown option: ${options.unknown}\n`)
    process.exit(options.strict ? 1 : 0)
}

const result = linkPiDeps({target: options.dir, installRoot: options.root})

if (result.ok) {
    if (!options.quiet) {
        process.stdout.write(
            `[pi-link-deps] Linked ${result.linked.length} packages from Pi ${result.version}: ${result.linked.join(', ')}\n`,
        )
    }
    if (result.skipped.length) {
        process.stderr.write(
            `[pi-link-deps] Skipped ${result.skipped.join(', ')} (already installed in node_modules)\n`,
        )
    }
    process.exit(0)
}

process.stderr.write(`[pi-link-deps] ${result.reason} — skipping (runtime is unaffected)\n`)
process.exit(options.strict ? 1 : 0)
