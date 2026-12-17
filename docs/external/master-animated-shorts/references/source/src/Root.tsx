import React from 'react';
import { Composition } from 'remotion';
import { Video } from './Video';
import { FPS, DURATION } from './cues';
// 1080x1920 at 30 fps: change these here if brand.json asks for another format
export const Root: React.FC = () => (
  <Composition id="Film" component={Video} durationInFrames={Math.round(DURATION * FPS)} fps={FPS} width={1080} height={1920} />
);
