import puppeteer from 'puppeteer-core';
import {spawnSync} from 'node:child_process';

const gpu = process.env.FILM_GPU;
export const metrics = {gpu: gpu || null, renderer: null, encoder: null, drawMs: 0, drainMs: 0};

export function graphicsArgs(device) {
    if (!device) return ['--single-process', '--in-process-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
    if (!['L4', 'T4'].includes(device)) throw Error('Unsupported FILM_GPU');
    return ['--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', '--disable-software-rasterizer'];
}

export function verify(renderer) {
    if (!/\bNVIDIA\b/i.test(renderer) || /swiftshader|llvmpipe|software|lavapipe|softpipe/i.test(renderer))
        throw Error('Expected NVIDIA WebGL2, got ' + (renderer || 'no renderer'));
}

export async function launch(defaultViewport) {
    return puppeteer.launch({
        executablePath: '/usr/lib/chromium/chromium', pipe: true, headless: true, protocolTimeout: 900000, defaultViewport,
        args: ['--no-sandbox', '--no-zygote', '--use-gl=angle', ...graphicsArgs(gpu), '--ignore-gpu-blocklist',
            '--disable-dev-shm-usage', '--disable-background-networking', '--disable-crash-reporter', '--disable-breakpad',
            '--disable-crashpad-for-testing', '--disable-extensions', '--mute-audio', '--hide-scrollbars',
            '--force-color-profile=srgb', '--js-flags=--max-old-space-size=1024'],
    });
}

// Check the actual drawing tab before installing any scene scripts.
export async function drawingTab(browser) {
    const tab = await browser.newPage();
    const renderer = await tab.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        return name;
    });
    if (gpu) verify(renderer);
    metrics.renderer = renderer;
    return tab;
}

export function encoder({width, height, fps}, device = gpu, run = spawnSync) {
    const nv = ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '18', '-b:v', '0'];
    const cpu = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18'];
    const ok = device && run('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
        'color=size=' + width + 'x' + height + ':rate=' + fps, '-frames:v', '2', ...nv,
        '-pix_fmt', 'yuv420p', '-bf', '0', '-f', 'null', '-'], {timeout: 15000}).status === 0;
    const args = ok ? nv : cpu;
    metrics.encoder = args[1];
    return args;
}
