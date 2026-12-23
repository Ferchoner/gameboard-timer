// Chequeo de coherencia de package-lock.json.
// Lee el árbol que describe el lock (sin instalar ni ir a la red) y falla si algún paquete tiene
// una dependencia que el lock resuelve a una versión que no cumple su rango.
// Por qué: Dependabot dejó en el lock magic-string 0.30.21 donde nitropack pide ^1.4.5. npm ci
// pasaba mientras la última magic-string 1.x coincidía con el lock y empezó a fallar cuando salió
// una versión nueva, tres semanas después (diciembre de 2026). Este chequeo lo ve el mismo día.
// Las dependencias peer no cuentan: algunas de devtools no cuadran y npm ci las tolera.
// Usa @npmcli/arborist, el que trae npm instalado con Node, así que no necesita npm ci antes.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

function loadArborist() {
    const globalRoot = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim()
    const require = createRequire(join(globalRoot, 'npm', 'package.json'))
    return require('@npmcli/arborist')
}

// Devuelve las dependencias (no peer) que el lock resuelve mal: { from, type, name, spec, found }
export async function findInvalidEdges(projectDir) {
    const Arborist = loadArborist()
    const tree = await new Arborist({ path: projectDir }).loadVirtual()
    const invalid = []
    for (const node of tree.inventory.values()) {
        for (const edge of node.edgesOut.values()) {
            if (edge.valid || edge.type.startsWith('peer')) continue
            invalid.push({
                from: node.location || '(raíz)',
                type: edge.type,
                name: edge.name,
                spec: edge.spec,
                found: edge.to ? edge.to.version : null
            })
        }
    }
    return invalid
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const invalid = await findInvalidEdges(process.cwd())
    if (invalid.length) {
        console.error('package-lock.json no es coherente:')
        for (const e of invalid) {
            console.error(`  ${e.from} pide ${e.name}@${e.spec} (${e.type}) y el lock da ${e.found ?? 'nada'}`)
        }
        console.error('Arreglarlo con npm install en local (o mover la copia anidada) y subir el lock.')
        process.exit(1)
    }
    console.log('package-lock.json coherente: todas las dependencias cumplen su rango.')
}
