// Chequeo de tamaño del JavaScript que se carga al arrancar (SPEC 08, SPEC 10).
// Lee el chunk de entrada desde el importmap de .output/public/index.html y suma, comprimidos con
// gzip, ese chunk y todos los que importa de forma estática (recursivo): todos se descargan antes
// de arrancar. Los import() dinámicos no cuentan. Falla si pasa del límite.
// Antes: NITRO_PRESET=github-pages npm run build.
import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

// Límite en KB gzip: lo medido con Nuxt 4.7 (253,7 KB, entrada + importaciones estáticas) más un
// 10 %, redondeado hacia arriba. Hasta 2026-11-30 solo se medía el chunk de entrada (229 KB): con
// Nuxt 4.6 Vue iba en dos chunks aparte que también se cargaban al arrancar y no contaban.
export const LIMIT_KB = 280

// import{…}from"./x.js", import"./x.js" y export*from"./x.js"; no import("./x.js")
const STATIC_IMPORT = /(?:\bfrom|\bimport)\s*["'](\.\/[^"']+\.js)["']/g

// Devuelve los chunks que se cargan al arrancar, cada uno con su tamaño en KB gzip
export function measureStartup(publicDir) {
    const html = readFileSync(join(publicDir, 'index.html'), 'utf8')
    const match = html.match(/"#entry"\s*:\s*"([^"]+)"/)
    if (!match) throw new Error('No se encontró el chunk de entrada (#entry) en el importmap de index.html.')

    // La ruta lleva el baseURL (/gameboard-timer/_nuxt/...); en disco empieza en _nuxt/
    const entry = match[1].replace(/^.*?\/_nuxt\//, '_nuxt/')
    const chunks = new Map()
    const visit = (path) => {
        if (chunks.has(path)) return
        const source = readFileSync(join(publicDir, path), 'utf8')
        chunks.set(path, gzipSync(source).length / 1024)
        for (const [, relative] of source.matchAll(STATIC_IMPORT)) {
            visit(posix.join(posix.dirname(path), relative))
        }
    }
    visit(entry)
    const totalKb = [...chunks.values()].reduce((sum, kb) => sum + kb, 0)
    return { entry, chunks, totalKb }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    let result
    try {
        result = measureStartup(join(process.cwd(), '.output', 'public'))
    } catch (error) {
        console.error(error.message)
        process.exit(1)
    }
    for (const [path, kb] of result.chunks) console.log(`  ${path}: ${kb.toFixed(1)} KB gzip`)
    const count = `${result.chunks.size} chunk${result.chunks.size === 1 ? '' : 's'}`
    console.log(`JavaScript al arrancar (${count} desde ${result.entry}): ${result.totalKb.toFixed(1)} KB gzip (límite ${LIMIT_KB} KB gzip)`)
    if (result.totalKb > LIMIT_KB) {
        console.error(`El JavaScript al arrancar pasa del límite por ${(result.totalKb - LIMIT_KB).toFixed(1)} KB gzip.`)
        process.exit(1)
    }
}
