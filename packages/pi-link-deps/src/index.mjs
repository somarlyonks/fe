// @ts-check

import {existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

/** Default location of a managed Pi install. */
export const DEFAULT_INSTALL_ROOT = join(homedir(), '.pi', 'agent', 'install')

/** Package scope Pi publishes its runtime packages under. */
const SCOPE = '@earendil-works'

/** Unscoped host packages Pi also aliases at runtime. */
const HOST_PACKAGES = ['typebox']

/**
 * @typedef {object} LinkPiDepsOptions
 * @property {string} [target] Directory whose node_modules receives the links. Defaults to $INIT_CWD, then cwd.
 * @property {string} [installRoot] Pi install root. Defaults to $PI_MANAGED_INSTALL_ROOT, then ~/.pi/agent/install.
 */

/**
 * @typedef {object} LinkPiDepsResult
 * @property {boolean} ok Whether linking succeeded.
 * @property {string} [reason] Why linking was skipped, when ok is false.
 * @property {string} [version] Pi release version that was linked.
 * @property {string[]} linked Package names that were linked.
 * @property {string[]} skipped Host packages skipped because a non-symlink copy already exists.
 * @property {string} [scopeDir] node_modules/@earendil-works directory that was populated.
 */

/**
 * Resolve the active release version, falling back to the greatest `releases/*` entry.
 * @param {string} installRoot
 * @returns {string | undefined}
 */
function resolveVersion (installRoot) {
    const versionFile = join(installRoot, 'current-version')
    if (existsSync(versionFile)) {
        const version = readFileSync(versionFile, 'utf8').trim()
        if (version) return version
    }

    const releasesDir = join(installRoot, 'releases')
    if (!existsSync(releasesDir)) return undefined

    return readdirSync(releasesDir).sort().at(-1)
}

/**
 * Symlink the `@earendil-works/*` and host packages (`typebox`) from a local
 * managed Pi install into a target repo's node_modules, so
 * TypeScript/editors/eslint resolve exactly the API version the installed Pi runs.
 *
 * Pi aliases these packages at runtime, so the links are dev-tooling only.
 * @param {LinkPiDepsOptions} [options]
 * @returns {LinkPiDepsResult}
 */
export function linkPiDeps (options = {}) {
    const target = options.target ?? process.env.INIT_CWD ?? process.cwd()
    const installRoot
        = options.installRoot ?? process.env.PI_MANAGED_INSTALL_ROOT ?? DEFAULT_INSTALL_ROOT

    if (!existsSync(installRoot)) {
        return {ok: false, linked: [], skipped: [], reason: `Pi install root not found: ${installRoot}`}
    }

    const version = resolveVersion(installRoot)
    if (!version) {
        return {ok: false, linked: [], skipped: [], reason: `No release version under ${installRoot}`}
    }

    const releaseModules = join(installRoot, 'releases', version, 'node_modules')
    const scopeDir = join(releaseModules, SCOPE)
    if (!existsSync(scopeDir)) {
        return {ok: false, linked: [], skipped: [], reason: `Release packages not found: ${scopeDir}`}
    }

    const targetModules = join(target, 'node_modules')
    const destDir = join(targetModules, SCOPE)
    mkdirSync(destDir, {recursive: true})

    const symlinkType = process.platform === 'win32' ? 'junction' : 'dir'
    const names = readdirSync(scopeDir).filter(name =>
        existsSync(join(scopeDir, name, 'package.json')))
    for (const name of names) {
        const dest = join(destDir, name)
        rmSync(dest, {recursive: true, force: true})
        symlinkSync(join(scopeDir, name), dest, symlinkType)
    }

    // Drop links we created for packages that are no longer in the release.
    for (const name of readdirSync(destDir)) {
        if (names.includes(name)) continue
        const dest = join(destDir, name)
        if (lstatSync(dest).isSymbolicLink()) rmSync(dest, {force: true})
    }

    const linked = [...names]
    const skipped = []

    for (const name of HOST_PACKAGES) {
        const src = join(releaseModules, name)
        const dest = join(targetModules, name)
        const existing = lstatSync(dest, {throwIfNoEntry: false})

        if (!existsSync(join(src, 'package.json'))) {
            if (existing?.isSymbolicLink()) rmSync(dest, {force: true})
            continue
        }

        if (existing && !existing.isSymbolicLink()) {
            skipped.push(name)
            continue
        }

        if (existing) rmSync(dest, {force: true})
        symlinkSync(src, dest, symlinkType)
        linked.push(name)
    }

    return {ok: true, version, linked, skipped, scopeDir: destDir}
}
