import { Config } from '@remotion/cli/config';

// ANGLE uses the real GPU through Direct3D, which is far faster for WebGL than software rendering.
Config.setChromiumOpenGlRenderer('angle');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setConcurrency(2);
Config.setDelayRenderTimeoutInMilliseconds(120000);
