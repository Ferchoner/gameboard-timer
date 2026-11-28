import { defineStore } from 'pinia';
import {useUserStore} from "~/stores/UserStore";
import { guardWrite } from "~/stores/MainStore";
import { randomName, randomColor } from '~/utils/randomPlayer';
import type { TimerData, PlayerData } from '~/types/models';

type UserStore = ReturnType<typeof useUserStore>;

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 12;
export const MAX_NAME_LENGTH = 20; // caracteres por nombre de jugador en el editor
export const MAX_TITLE_LENGTH = 40; // caracteres del título; firestore.rules exige lo mismo (SPEC 09)
export const TIMER_KEY_LENGTH = 20; // caracteres aleatorios del id tras `${uid}-` (SPEC 09)

const KEY_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

// Parte aleatoria del id de un timer: con 62^20 combinaciones, setDoc no pisa otro timer
export function timerKey(length: number = TIMER_KEY_LENGTH): string {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    // 248 es el mayor múltiplo de 62 que cabe en un byte: se descartan los bytes de arriba para no sesgar
    let key = '';
    for (const byte of bytes) {
        if (byte < 248) key += KEY_CHARS[byte % 62];
    }
    return key.length === length ? key : key + timerKey(length - key.length);
}

export const useTimerStore = defineStore( 'TimerStore', {
    state: () => {
        return {
            // Timer al crearlo en la app; TimerData tal como llega de Firestore
            timers: [] as TimerData[],
            index: 0
        }
    },
    getters: {
        playersCount: (state) => state.timers.map((timer) => timer.players.length)
    },
    actions: {
        addTimer(data: Partial<TimerData> | string, userStore: UserStore): number {
            this.timers.push(new Timer(data));
            if (userStore.user.uid && userStore.usrChecked) { // User exists in Firestore
                this.syncTimers(this.timers.length - 1, userStore);
            }
            return this.timers.length -1
        },
        removeTimer(index: number): TimerData | undefined {
            const userStore = useUserStore();
            const deletedTimer = this.timers.splice(index, 1);
            // El índice del modal nunca debe quedar fuera de la lista
            if (this.index >= this.timers.length) {
                this.index = Math.max(this.timers.length - 1, 0);
            }
            if (userStore.user.uid && userStore.usrChecked) { // User exists in Firesore
                this.syncTimers(index, userStore, deletedTimer[0]);
            }
            return deletedTimer[0];
        },
        addPlayer(timerIndex: number): number {
            const players = this.timers[timerIndex]!.players;
            if (players.length >= MAX_PLAYERS) {
                return players.length;
            }
            // El jugador nuevo toma el tiempo actual del timer
            const player = new Player();
            if (players.length) {
                player.timeValue = Number(players[0]!.timeValue);
                player.currentTime = player.timeValue;
            }
            return players.push(player);
        },
        removePlayer(timerIndex: number): PlayerData[] {
            // Quita siempre al último jugador; el primero guarda el tiempo del timer
            const players = this.timers[timerIndex]!.players;
            if (players.length <= MIN_PLAYERS) {
                return [];
            }
            return players.splice(players.length - 1, 1);
        },
        async syncTimers(i: number, userStore: UserStore, dTimer?: TimerData) {
            const { setDocument, deleteDocument } = useFirestore();
            const key = timerKey();

            if (!dTimer) {
                this.timers[i]!.FSid = `${userStore.user.uid}-${key}`;
                const frData = { ...this.timers[i]! };
                frData.players = this.timers[i]!.players.map(player => { return {...player} });

                // Primero el timer y después la referencia: las reglas solo dejan referenciar timers propios
                await guardWrite(setDocument('Timers', this.timers[i]!.FSid, frData));
                return await userStore.updateTimers(this.timers[i]!.FSid, 'add');
            }
            else {
                await guardWrite(deleteDocument('Timers', dTimer.FSid));
                return await userStore.updateTimers(dTimer.FSid, 'delete');
            }
        },
        applySharedTime(i: number) {
            // Todos los jugadores comparten el tiempo del primero (invitado o con cuenta)
            const players = this.timers[i]!.players;
            const fixedTime = Number(players[0]!.timeValue);
            players.forEach(player => {
                player.timeValue = fixedTime;
                player.currentTime = fixedTime;
            });
        },
        syncTimer(i: number) {
            this.applySharedTime(i);
            const userStore = useUserStore();
            if (userStore.user.uid && userStore.usrChecked) { // User exists in Firesore
                const { updateDocument } = useFirestore();
                const frData = { ...this.timers[i]! };
                frData.players = this.timers[i]!.players.map(player => ({ ...player }));
                return guardWrite(updateDocument('Timers', this.timers[i]!.FSid, frData));
            }
        },
        // timeValues: centésimas restantes por jugador. Actualiza currentTime (en minutos) en memoria,
        // también como invitado, para que al volver a abrir el timer se vea el tiempo restante.
        // Con sesión escribe en Firestore solo si algún tiempo cambió: en pausa no hay escrituras.
        async syncTimeValues(i: number, timeValues: number[]) {
            const userStore = useUserStore();
            const timer = this.timers[i];
            if (!timer) return null;
            const changed = timer.players.some((player, j) =>
                timeValues[j] !== undefined && Math.round(Number(player.currentTime) * 6000) !== timeValues[j]);
            if (!changed) return null;

            timer.players.forEach((player, j) => {
                if (timeValues[j] !== undefined) player.currentTime = timeValues[j]! / 6000;
            });
            if (!userStore.user.uid || !userStore.usrChecked) return null;

            const { updateDocument } = useFirestore();
            const frData: { players?: PlayerData[] } = {};  // Only pass players to update them
            frData.players = timer.players.map(player => ({...player}));
            return guardWrite(updateDocument('Timers', timer.FSid, frData));
        }
    }
})

export const Timer = class implements TimerData {
    FSid = '';
    progresive = false;
    title = 'Timer Title';
    players: PlayerData[] = [];
    createdAt: TimerData['createdAt'] = new Date();
    updateAt: TimerData['updateAt'] = new Date();

    constructor(data?: Partial<TimerData> | string) {
        if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
            // Copia los campos con valor; los falsos se ignoran a propósito (comportamiento de siempre)
            const fields = data as Record<string, unknown>;
            for(const key in fields) {
                if (fields[key]) {
                    (this as unknown as Record<string, unknown>)[key] = fields[key];
                }
            }
        } else if (typeof data === 'string') {
            this.title = data;
            this.players = [
               new Player(),
               new Player()
            ]
        }
    }
}

export const Player = class implements PlayerData {
    timeValue = 25;
    currentTime = 25;
    name = 'Jack';
    color = '#000000';

    constructor(data?: Partial<PlayerData> | string | number) {
        if (!data) {
            this.timeValue = 25;
            this.currentTime = 25;
            this.name = randomName();
            this.color = randomColor();
        }
        if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
            const fields = data as Record<string, unknown>;
            for(const key in fields) {
                if (fields[key]) {
                    (this as unknown as Record<string, unknown>)[key] = fields[key];
                }
            }
        } else if (typeof data === 'string') {
            this.name = data;
            this.color = randomColor();
            this.timeValue = 25;
            this.currentTime = 25;
        } else if (typeof data === 'number') {
            this.timeValue = data;
            this.name = randomName();
            this.color = randomColor();
            this.currentTime = 25;
        }
    }
}