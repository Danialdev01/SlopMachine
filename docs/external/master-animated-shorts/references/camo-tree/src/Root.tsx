import React from 'react';
import { Composition } from 'remotion';
import { Video } from './Video';
import { FPS, DURATION } from './cues';
export const Root: React.FC = () => (
  <Composition id="CamoTree" component={Video} durationInFrames={Math.round(DURATION * FPS)} fps={FPS} width={1080} height={1920} />
);
