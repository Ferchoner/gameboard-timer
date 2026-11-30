import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { measureStartup } from '../../scripts/check-bundle-size.mjs'

// Build falso en una carpeta temporal: index.html con el importmap y los chunks en _nuxt/
describe('check-bundle-size: JavaScript al arrancar', () => {
    let dir

    const chunk = (name, source) => writeFileSync(join(dir, '_nuxt', name), source)
    const kb = source => gzipSync(source).length / 1024

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'size-'))
        mkdirSync(join(dir, '_nuxt'))
        writeFileSync(join(dir, 'index.html'),
            '<script type="importmap">{"imports":{"#entry":"/gameboard-timer/_nuxt/entry.js"}}</script>')
    })

    afterEach(() => rmSync(dir, { recursive: true, force: true }))

    it('suma la entrada y sus importaciones estáticas, también las indirectas', () => {
        const entry = 'import{a as e}from"./vue.js";import"./estilos.js";export*from"./util.js";e()'
        const vue = 'import{b}from"./dom.js";export const a=()=>b'
        const dom = 'export const b=1'
        const estilos = 'document.title="x"'
        const util = 'export const c=2'
        chunk('entry.js', entry); chunk('vue.js', vue); chunk('dom.js', dom)
        chunk('estilos.js', estilos); chunk('util.js', util)

        const { entry: path, chunks, totalKb } = measureStartup(dir)
        expect(path).toBe('_nuxt/entry.js')
        expect([...chunks.keys()].sort()).toEqual(
            ['_nuxt/dom.js', '_nuxt/entry.js', '_nuxt/estilos.js', '_nuxt/util.js', '_nuxt/vue.js'])
        expect(totalKb).toBeCloseTo(kb(entry) + kb(vue) + kb(dom) + kb(estilos) + kb(util), 10)
    })

    it('no cuenta los import() dinámicos (páginas que se cargan después)', () => {
        const entry = 'const p=()=>import("./pagina.js");export{p}'
        chunk('entry.js', entry)
        chunk('pagina.js', 'export default 1')

        const { chunks, totalKb } = measureStartup(dir)
        expect([...chunks.keys()]).toEqual(['_nuxt/entry.js'])
        expect(totalKb).toBeCloseTo(kb(entry), 10)
    })

    it('cuenta una sola vez un chunk importado desde varios sitios', () => {
        chunk('entry.js', 'import"./a.js";import"./b.js"')
        chunk('a.js', 'import"./comun.js"')
        chunk('b.js', 'import"./comun.js";import"./entry.js"')
        chunk('comun.js', 'export const x=1')

        expect(measureStartup(dir).chunks.size).toBe(4)
    })

    it('falla con un mensaje claro si index.html no tiene #entry', () => {
        writeFileSync(join(dir, 'index.html'), '<html></html>')
        expect(() => measureStartup(dir)).toThrow('No se encontró el chunk de entrada')
    })
})
