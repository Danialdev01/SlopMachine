import {test} from 'node:test';
import assert from 'node:assert/strict';
import {graphicsArgs, verify, encoder} from '../src/graphics.mjs';

test('GPU mode requires NVIDIA and never requests software GL', () => {
    assert.match(graphicsArgs().join(' '), /swiftshader/);
    for (const gpu of ['L4', 'T4']) {
        assert.doesNotMatch(graphicsArgs(gpu).join(' '), /swiftshader/);
        verify('ANGLE (NVIDIA, NVIDIA ' + gpu + ', Vulkan)');
    }
    for (const name of [null, 'ANGLE (Google SwiftShader)', 'NVIDIA llvmpipe', 'Mesa Intel'])
        assert.throws(() => verify(name), /Expected NVIDIA/);
    assert.throws(() => graphicsArgs('cpu'));
});

test('NVENC requires a working encode at production resolution', () => {
    const size = {width: 1080, height: 1920, fps: 30};
    assert.equal(encoder(size, 'L4', (file, args) => {
        assert.equal(file, 'ffmpeg');
        assert.ok(args.includes('color=size=1080x1920:rate=30'));
        assert.ok(args.includes('h264_nvenc'));
        return {status: 0};
    })[1], 'h264_nvenc');
    for (const status of [1, null]) assert.equal(encoder(size, 'T4', () => ({status}))[1], 'libx264');
    assert.equal(encoder(size, null, assert.fail)[1], 'libx264');
});
