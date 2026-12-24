import React from 'react';
import { WheelSliceItem } from '../../data/curatedContent';
import { SpinWheelCanvas } from '../Canvas3D';

export interface ArcadeWheelStageProps {
  wheelSlices: WheelSliceItem[];
  wheelRot: number;
  wheelSpinning: boolean;
  wheelSlice: WheelSliceItem | null;
  wheelTwistNote: string;
  isArabic: boolean;
  onSpin: () => void;
}

export const ArcadeWheelStage: React.FC<ArcadeWheelStageProps> = ({
  wheelSlices,
  wheelRot,
  wheelSpinning,
  wheelSlice,
  wheelTwistNote,
  isArabic,
  onSpin,
}) => {
  return (
    <div className="stack-md stage-enter" style={{ alignItems: 'center' }} dir={isArabic ? 'rtl' : 'ltr'}>
      <SpinWheelCanvas slices={wheelSlices} rotationDeg={wheelRot} size={280} />
      <button
        type="button"
        className="btn btn-primary btn-lg"
        disabled={wheelSpinning}
        onClick={onSpin}
      >
        {wheelSpinning
          ? isArabic ? 'جارٍ التدوير...' : 'Spinning...'
          : isArabic ? '🎡 أدر العجلة!' : '🎡 Spin!'}
      </button>
      {wheelSlice ? (
        <div className="card card-soft-mint stack-xs stage-enter" style={{ width: '100%' }}>
          <div className="row-between">
            <strong className="card-title">{wheelSlice.title}</strong>
            <span className="badge-pill card-soft-amber">+{wheelSlice.bonusXp} XP</span>
          </div>
          <p className="small" style={{ margin: 0 }}>
            {wheelSlice.challengePrompt}
          </p>
          {wheelTwistNote ? (
            <span className="xs muted" style={{ fontWeight: 700 }}>
              🎲 {wheelTwistNote}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
