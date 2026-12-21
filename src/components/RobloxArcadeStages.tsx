import React from 'react';
import { RobloxModeId, RobloxStageProps } from './arcade/roblox/robloxTypes';
import { RobloxObbyStage } from './arcade/roblox/RobloxObbyStage';
import { RobloxMm2Stage } from './arcade/roblox/RobloxMm2Stage';
import { RobloxDoorsStage } from './arcade/roblox/RobloxDoorsStage';

export type { RobloxModeId };

export const RobloxArcadeStage: React.FC<RobloxStageProps> = ({ mode, ...rest }) => {
  if (mode === 'ROBLOX_OBBY') {
    return <RobloxObbyStage {...rest} />;
  }
  if (mode === 'ROBLOX_MM2') {
    return <RobloxMm2Stage {...rest} />;
  }
  return <RobloxDoorsStage {...rest} />;
};
