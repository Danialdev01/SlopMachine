import React from 'react';
import { Composition } from 'remotion';
import { Lab } from './Lab';
export const Root: React.FC = () => (
  <Composition id="EnvLab" component={Lab} durationInFrames={1} fps={30} width={1080} height={1920} defaultProps={{ shot: 'grass' as const }} />
);
