// @ts-check

import assert from 'node:assert/strict'
import {existsSync, lstatSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'

import {linkPiDeps} from '../src/index.mjs'

/**
 * @param {string} root
 * @param {string} version
 * @param {string[]} names
 */
function fakeInstall (root, version, names) {
    const scope = join(root, 'releases', version, 'node_modules', '@earendil-works')
    for (const name of names) {
        mkdirSync(join(scope, name), {recursive: true})
        writeFileSync(join(scope, name, 'package.json'), JSON.stringify({name: `@earendil-works/${name}`, version}))
    }
    writeFileSync(join(root, 'current-version'), version)
    return scope
}

test('links packages from the active release and drops stale links', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pi-link-deps-'))

    try {
        const installRoot = join(dir, 'install')
        fakeInstall(installRoot, '9.9.9', ['pi-tui', 'pi-ai'])

        const target = join(dir, 'repo')
        const destScope = join(target, 'node_modules', '@earendil-works')
        mkdirSync(destScope, {recursive: true})
        symlinkSync(join(installRoot, 'gone'), join(destScope, 'gone'), 'dir')

        const result = linkPiDeps({target, installRoot})

        assert.equal(result.ok, true)
        assert.equal(result.version, '9.9.9')
        assert.deepEqual(result.linked.sort(), ['pi-ai', 'pi-tui'])

        const link = join(destScope, 'pi-tui')
        assert.equal(lstatSync(link).isSymbolicLink(), true)
        assert.equal(existsSync(join(link, 'package.json')), true)

        // The pre-existing stale link is removed.
        assert.equal(lstatSync(join(destScope, 'gone'), {throwIfNoEntry: false}), undefined)
    } finally {
        rmSync(dir, {recursive: true, force: true})
    }
})

test('falls back to the greatest release when current-version is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pi-link-deps-'))

    try {
        const installRoot = join(dir, 'install')
        fakeInstall(installRoot, '1.0.0', ['pi-tui'])
        fakeInstall(installRoot, '1.2.0', ['pi-tui'])
        rmSync(join(installRoot, 'current-version'))

        const result = linkPiDeps({target: join(dir, 'repo'), installRoot})

        assert.equal(result.ok, true)
        assert.equal(result.version, '1.2.0')
    } finally {
        rmSync(dir, {recursive: true, force: true})
    }
})

test('skips gracefully without a Pi install', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pi-link-deps-'))

    try {
        const result = linkPiDeps({target: dir, installRoot: join(dir, 'missing')})

        assert.equal(result.ok, false)
        assert.deepEqual(result.linked, [])
        assert.match(result.reason ?? '', /not found/)
    } finally {
        rmSync(dir, {recursive: true, force: true})
    }
})
