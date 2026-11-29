import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import useCountdown from '~/composables/useCountdown'
import useAutoSave, { AUTO_SAVE_INTERVAL_MS } from '~/composables/useAutoSave'

const SEC = 1000

// document y window falsos: las unitarias corren en node, sin navegador
function fakePage() {
    const doc = new EventTarget()
    doc.visibilityState = 'visible'
    const win = new EventTarget()
    const hide = () => {
        doc.visibilityState = 'hidden'
        doc.dispatchEvent(new Event('visibilitychange'))
    }
    const show = () => {
        doc.visibilityState = 'visible'
        doc.dispatchEvent(new Event('visibilitychange'))
    }
    return { doc, win, hide, show }
}

describe('useAutoSave (SPEC 10)', () => {
    let countdown, autoSave, save, page

    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-11-12T12:00:00Z'))
        countdown = useCountdown()
        countdown.init([10, 10])
        save = vi.fn()
        page = fakePage()
        autoSave = useAutoSave(countdown, () => 2, save, AUTO_SAVE_INTERVAL_MS, { document: page.doc, window: page.win })
        autoSave.start()
    })

    afterEach(() => {
        autoSave.stop()
        countdown.dispose()
        vi.useRealTimers()
    })

    it('guarda cada 15 s, no cada 5 s', () => {
        expect(AUTO_SAVE_INTERVAL_MS).toBe(15000)
        countdown.start(0)
        vi.advanceTimersByTime(14 * SEC)
        expect(save).not.toHaveBeenCalled()
        vi.advanceTimersByTime(1 * SEC)
        expect(save).toHaveBeenCalledTimes(1)
        expect(save).toHaveBeenLastCalledWith([10 * 6000 - 1500, 10 * 6000])
    })

    it('al pausar un jugador guarda enseguida sus tiempos', () => {
        countdown.start(1)
        vi.advanceTimersByTime(3 * SEC)
        autoSave.pause(1)
        expect(countdown.isRunning(1)).toBe(false)
        expect(save).toHaveBeenCalledTimes(1)
        expect(save).toHaveBeenLastCalledWith([10 * 6000, 10 * 6000 - 300])
    })

    it('al pausar todos (Continuous: pausa o siguiente) guarda enseguida', () => {
        countdown.start(0)
        vi.advanceTimersByTime(2 * SEC)
        autoSave.pauseAll()
        expect(countdown.anyRunning()).toBe(false)
        expect(save).toHaveBeenLastCalledWith([10 * 6000 - 200, 10 * 6000])
    })

    it('stop corta el guardado periódico y deja de guardar al ocultar', () => {
        autoSave.stop()
        vi.advanceTimersByTime(60 * SEC)
        page.hide()
        page.win.dispatchEvent(new Event('pagehide'))
        expect(save).not.toHaveBeenCalled()
    })

    it('al pasar a segundo plano guarda enseguida; al volver no', () => {
        countdown.start(0)
        vi.advanceTimersByTime(4 * SEC)
        page.hide()
        expect(save).toHaveBeenCalledTimes(1)
        expect(save).toHaveBeenLastCalledWith([10 * 6000 - 400, 10 * 6000])
        page.show()
        expect(save).toHaveBeenCalledTimes(1)
    })

    it('al cerrar o recargar la página (pagehide) guarda enseguida', () => {
        countdown.start(1)
        vi.advanceTimersByTime(2 * SEC)
        page.win.dispatchEvent(new Event('pagehide'))
        expect(save).toHaveBeenLastCalledWith([10 * 6000, 10 * 6000 - 200])
    })

    it('al cerrar con la página ya oculta no guarda dos veces', () => {
        countdown.start(0)
        vi.advanceTimersByTime(2 * SEC)
        page.hide()
        vi.advanceTimersByTime(10)
        page.win.dispatchEvent(new Event('pagehide'))
        expect(save).toHaveBeenCalledTimes(1)
    })

    it('el primer guardado tras un salto de reloj guarda el tiempo real', () => {
        countdown.start(0)
        // El navegador congela los intervalos: pasan 2 min sin que corra ninguno
        vi.setSystemTime(Date.now() + 2 * 60 * SEC)
        autoSave.saveNow()
        expect(save).toHaveBeenLastCalledWith([8 * 6000, 10 * 6000])
    })
})
