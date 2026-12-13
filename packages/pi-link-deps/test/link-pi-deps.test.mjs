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
 * @param {string[]} [hostPackages]
 */
function fakeInstall (root, version, names, hostPackages = []) {
    const releaseModules = join(root, 'releases', version, 'node_modules')
    const scope = join(releaseModules, '@earendil-works')
    for (const name of names) {
        mkdirSync(join(scope, name), {recursive: true})
        writeFileSync(join(scope, name, 'package.json'), JSON.stringify({name: `@earendil-works/${name}`, version}))
    }
    for (const name of hostPackages) {
        mkdirSync(join(releaseModules, name), {recursive: true})
        writeFileSync(join(releaseModules, name, 'package.json'), JSON.stringify({name, version}))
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
        assert.deepEqual(result.skipped, [])
        assert.match(result.reason ?? '', /not found/)
    } finally {
        rmSync(dir, {recursive: true, force: true})
    }
})

test('links typebox alongside @earendil-works packages and refreshes existing symlinks', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pi-link-deps-'))

    try {
        const installRoot = join(dir, 'install')
        fakeInstall(installRoot, '9.9.9', ['pi-tui'], ['typebox'])

        const target = join(dir, 'repo')
        const targetModules = join(target, 'node_modules')
        mkdirSync(targetModules, {recursive: true})
        // Simulate a stale/broken symlink from an earlier Pi release.
        symlinkSync(join(installRoot, 'old-typebox'), join(targetModules, 'typebox'), 'dir')

        const result = linkPiDeps({target, installRoot})

        assert.equal(result.ok, true)
        assert.deepEqual(result.linked.sort(), ['pi-tui', 'typebox'])
        assert.deepEqual(result.skipped, [])

        const link = join(targetModules, 'typebox')
        assert.equal(lstatSync(link).isSymbolicLink(), true)
        assert.equal(existsSync(join(link, 'package.json')), true)
    } finally {
        rmSync(dir, {recursive: true, force: true})
    }
})

test('skips typebox when a real copy is already installed in node_modules', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pi-link-deps-'))

    try {
        const installRoot = join(dir, 'install')
        fakeInstall(installRoot, '9.9.9', ['pi-tui'], ['typebox'])

        const target = join(dir, 'repo')
        const realTypebox = join(target, 'node_modules', 'typebox')
        mkdirSync(realTypebox, {recursive: true})
        writeFileSync(join(realTypebox, 'package.json'), JSON.stringify({name: 'typebox', version: '0.0.1-local'}))

        const result = linkPiDeps({target, installRoot})

        assert.equal(result.ok, true)
        assert.deepEqual(result.linked, ['pi-tui'])
        assert.deepEqual(result.skipped, ['typebox'])
        assert.equal(lstatSync(realTypebox).isSymbolicLink(), false)
    } finally {
        rmSync(dir, {recursive: true, force: true})
    }
})

test('removes stale typebox symlink without touching unrelated top-level symlinks', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pi-link-deps-'))

    try {
        const installRoot = join(dir, 'install')
        fakeInstall(installRoot, '9.9.9', ['pi-tui'])

        const target = join(dir, 'repo')
        const targetModules = join(target, 'node_modules')
        mkdirSync(targetModules, {recursive: true})
        symlinkSync(join(installRoot, 'old-typebox'), join(targetModules, 'typebox'), 'dir')
        symlinkSync(join(dir, 'other-pkg'), join(targetModules, 'other-pkg'), 'dir')

        const result = linkPiDeps({target, installRoot})

        assert.equal(result.ok, true)
        assert.deepEqual(result.linked, ['pi-tui'])
        assert.equal(lstatSync(join(targetModules, 'typebox'), {throwIfNoEntry: false}), undefined)
        assert.equal(lstatSync(join(targetModules, 'other-pkg')).isSymbolicLink(), true)
    } finally {
        rmSync(dir, {recursive: true, force: true})
    }
})
