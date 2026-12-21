import React from 'react';

export interface MemoryTileItem {
  uid: string;
  pairId: number;
  text: string;
  kind: 'en' | 'ar';
}

export interface ArcadeMemoryStageProps {
  memTiles: MemoryTileItem[];
  memMatched: number[];
  memFlipped: number[];
  memMoves: number;
  score: number;
  isArabic: boolean;
  onTileClick: (idx: number) => void;
}

export const ArcadeMemoryStage: React.FC<ArcadeMemoryStageProps> = ({
  memTiles,
  memMatched,
  memFlipped,
  memMoves,
  score,
  isArabic,
  onTileClick,
}) => {
  return (
    <div className="stack-md">
      <div className="row-between">
        <span className="badge-pill card-soft-primary">
          {isArabic ? `الأزواج: ${memMatched.length}/6` : `Pairs: ${memMatched.length}/6`}
        </span>
        <span className="mono small" style={{ fontWeight: 800 }}>
          {isArabic
            ? `الحركات: ${memMoves} · النقاط: ${score}`
            : `Moves: ${memMoves} · Score: ${score}`}
        </span>
      </div>
      <div className="memory-grid">
        {memTiles.map((tile, idx) => {
          const isMatched = memMatched.includes(tile.pairId);
          const isOpen = isMatched || memFlipped.includes(idx);
          return (
            <button
              key={tile.uid}
              type="button"
              className="memory-tile-scene"
              style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
              onClick={() => onTileClick(idx)}
            >
              <div className={`memory-tile ${isOpen ? 'flipped' : ''}`}>
                <div className="memory-face memory-back">?</div>
                <div
                  dir={tile.kind === 'ar' ? 'rtl' : 'ltr'}
                  className={`memory-face memory-front ${tile.kind === 'ar' ? 'ar arabic-text' : 'ltr-text'} ${
                    isMatched ? 'matched' : ''
                  }`}
                >
                  {tile.text}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
