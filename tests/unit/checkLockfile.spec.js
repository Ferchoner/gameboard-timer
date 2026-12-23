import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findInvalidEdges } from '../../scripts/check-lockfile.mjs'

// Proyecto falso en una carpeta temporal: package.json y package-lock.json (v3), sin node_modules
describe('check-lockfile: coherencia de package-lock.json', () => {
    let dir

    const pkg = (name, version, extra = {}) => ({
        version,
        resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`,
        ...extra
    })

    const project = (packages) => {
        writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', dependencies: { a: '^1.0.0' } }))
        writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({
            name: 'demo',
            lockfileVersion: 3,
            requires: true,
            packages: { '': { name: 'demo', dependencies: { a: '^1.0.0' } }, ...packages }
        }))
    }

    beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'lock-')) })
    afterEach(() => rmSync(dir, { recursive: true, force: true }))

    it('acepta un lock donde cada dependencia cumple su rango', async () => {
        project({
            'node_modules/a': pkg('a', '1.2.0', { dependencies: { b: '^2.0.0' } }),
            'node_modules/b': pkg('b', '2.1.0')
        })
        expect(await findInvalidEdges(dir)).toEqual([])
    })

    it('detecta una copia anidada que no cumple el rango (caso nitropack y magic-string)', async () => {
        // a pide b ^2 pero el lock le deja b 1.0.0 anidado, que era para su dependencia c
        project({
            'node_modules/a': pkg('a', '1.2.0', { dependencies: { b: '^2.0.0', c: '^1.0.0' } }),
            'node_modules/a/node_modules/b': pkg('b', '1.0.0'),
            'node_modules/a/node_modules/c': pkg('c', '1.0.0', { dependencies: { b: '^1.0.0' } }),
            'node_modules/b': pkg('b', '2.1.0')
        })
        expect(await findInvalidEdges(dir)).toEqual([
            { from: 'node_modules/a', type: 'prod', name: 'b', spec: '^2.0.0', found: '1.0.0' }
        ])
    })

    it('detecta una dependencia que falta en el lock', async () => {
        project({ 'node_modules/a': pkg('a', '1.2.0', { dependencies: { b: '^2.0.0' } }) })
        expect(await findInvalidEdges(dir)).toEqual([
            { from: 'node_modules/a', type: 'prod', name: 'b', spec: '^2.0.0', found: null }
        ])
    })

    it('no cuenta las dependencias peer que no cuadran', async () => {
        project({
            'node_modules/a': pkg('a', '1.2.0', { peerDependencies: { b: '^3.0.0' } }),
            'node_modules/b': pkg('b', '2.1.0')
        })
        expect(await findInvalidEdges(dir)).toEqual([])
    })
})
