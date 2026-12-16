/**
 * Loaded into the application by `make profile` (node --import): the first SIGWINCH starts a CPU
 * profile and samples of the process, the second writes both to PROFILE_DIR. Not SIGUSR2: Nest's
 * shutdown hooks end the application on it.
 */
import fs from 'node:fs';
import { Session } from 'node:inspector/promises';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

const folder = process.env.PROFILE_DIR ?? '/profile';
const session = new Session();
session.connect();
let running = null;

async function start() {
    await session.post('Profiler.enable');
    await session.post('Profiler.start');
    const delay = monitorEventLoopDelay({ resolution: 10 });
    delay.enable();
    const memory = [];
    running = {
        at: performance.now(),
        cpu: process.cpuUsage(),
        loop: performance.eventLoopUtilization(),
        delay,
        memory,
        timer: setInterval(() => {
            const { rss, heapUsed } = process.memoryUsage();
            memory.push({ rss, heapUsed });
        }, 500),
    };
}

async function stop() {
    const { at, cpu, loop, delay, memory, timer } = running;
    running = null;
    clearInterval(timer);
    delay.disable();
    const used = process.cpuUsage(cpu);
    const measured = {
        seconds: (performance.now() - at) / 1000,
        cpuSeconds: (used.user + used.system) / 1e6,
        eventLoopUtilization: performance.eventLoopUtilization(loop).utilization,
        eventLoopDelayMs: {
            p50: delay.percentile(50) / 1e6,
            p99: delay.percentile(99) / 1e6,
            max: delay.max / 1e6,
        },
        memory,
    };
    const { profile } = await session.post('Profiler.stop');
    fs.writeFileSync(`${folder}/app.cpuprofile`, JSON.stringify(profile));
    fs.writeFileSync(`${folder}/process.json`, JSON.stringify(measured));
}

process.on('SIGWINCH', () => {
    (running ? stop() : start()).catch((error) => console.error(error));
});
