import type useCountdown from '~/composables/useCountdown'

// Guardado de los tiempos de un timer en marcha (SPEC 10): cada 15 s, al pausar, al salir de la
// pantalla, al pasar la app a segundo plano y al cerrar o recargar la página (pagehide). En
// segundo plano el navegador frena o congela el intervalo y puede descartar la pestaña.
// `save` recibe las centésimas restantes de cada jugador; TimerStore.syncTimeValues no escribe si
// nada cambió desde lo último guardado, así que en pausa el intervalo no genera escrituras.

export const AUTO_SAVE_INTERVAL_MS = 15000

type Countdown = ReturnType<typeof useCountdown>

// Dónde escuchar el segundo plano y el cierre; las pruebas unitarias pasan unos falsos
type PageEvents = {
    document?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
    window?: Pick<Window, 'addEventListener' | 'removeEventListener'>
}

export default function (countdown: Countdown, playerCount: () => number, save: (timeValues: number[]) => void,
                         intervalMs: number = AUTO_SAVE_INTERVAL_MS,
                         page: PageEvents = { document: globalThis.document, window: globalThis.window }) {
    let interval: ReturnType<typeof setInterval> | null = null

    const saveNow = () => {
        save(Array.from({ length: playerCount() }, (_, i) => countdown.centisecondsNow(i)))
    }

    const onVisibilityChange = () => {
        if (page.document?.visibilityState === 'hidden') saveNow()
    }

    // Al cerrar, los navegadores emiten visibilitychange (hidden) y luego pagehide: si ya estaba
    // oculta, ese guardado ya se hizo y no se escribe dos veces
    const onPageHide = () => {
        if (page.document?.visibilityState !== 'hidden') saveNow()
    }

    const start = () => {
        if (interval) return
        interval = setInterval(saveNow, intervalMs)
        page.document?.addEventListener('visibilitychange', onVisibilityChange)
        page.window?.addEventListener('pagehide', onPageHide)
    }

    const stop = () => {
        if (interval) clearInterval(interval)
        interval = null
        page.document?.removeEventListener('visibilitychange', onVisibilityChange)
        page.window?.removeEventListener('pagehide', onPageHide)
    }

    // Pausas que guardan enseguida
    const pause = (i: number) => {
        countdown.pause(i)
        saveNow()
    }

    const pauseAll = () => {
        countdown.pauseAll()
        saveNow()
    }

    return { start, stop, saveNow, pause, pauseAll }
}
