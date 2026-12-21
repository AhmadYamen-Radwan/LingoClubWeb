import React from 'react';
import {
  evaluateVaultGuess,
  hasArabicChars,
  resolveTextDirection,
  VaultCellState,
} from '../../utils/gameLogic';

export interface ArcadeVaultStageProps {
  vaultWord: string;
  vaultClue: string;
  vaultArabicHint: string;
  vaultGuesses: string[];
  vaultInput: string;
  vaultHintUsed: boolean;
  rowsCount: number;
  padLetters: string[];
  isArabicMode: boolean;
  isArabic: boolean;
  onRevealNextLetter: () => void;
  onAppendLetter: (ch: string, maxLen: number) => void;
  onDeleteLetter: () => void;
  onSubmit: () => void;
}

export const ArcadeVaultStage: React.FC<ArcadeVaultStageProps> = ({
  vaultWord,
  vaultClue,
  vaultArabicHint,
  vaultGuesses,
  vaultInput,
  vaultHintUsed,
  rowsCount,
  padLetters,
  isArabicMode,
  isArabic,
  onRevealNextLetter,
  onAppendLetter,
  onDeleteLetter,
  onSubmit,
}) => {
  const targetChars = Array.from(vaultWord);
  const charStatusMap = new Map<string, VaultCellState>();

  vaultGuesses.forEach((guess) => {
    const states = evaluateVaultGuess(vaultWord, guess, isArabicMode);
    Array.from(guess).forEach((ch, idx) => {
      const st = states[idx];
      const prev = charStatusMap.get(ch);
      if (st === 'exact' || !prev || (st === 'present' && prev === 'absent')) {
        charStatusMap.set(ch, st);
      }
    });
  });

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="row-between">
        <span className="badge-pill card-soft-primary">
          {isArabic
            ? `المحاولات: ${vaultGuesses.length}/${rowsCount}`
            : `Attempts: ${vaultGuesses.length}/${rowsCount}`}
        </span>
        <button
          type="button"
          className="chip"
          disabled={vaultHintUsed}
          onClick={onRevealNextLetter}
        >
          {isArabic ? '💡 كشف الحرف التالي' : '💡 Reveal Next Letter'}
        </button>
      </div>

      <div className="card card-soft-amber bilingual-pair">
        <span className="xs muted">{isArabic ? 'دليل الشفرة' : 'CIPHER CLUE'}</span>
        <div className="bilingual-split">
          <strong
            dir={resolveTextDirection(vaultClue)}
            className={hasArabicChars(vaultClue) ? 'arabic-text' : 'ltr-text'}
          >
            {vaultClue}
          </strong>
          {vaultArabicHint ? (
            <strong dir="rtl" className="arabic-text">
              {vaultArabicHint}
            </strong>
          ) : null}
        </div>
      </div>

      <div className="stack-xs" style={{ alignItems: 'center' }} dir={isArabicMode ? 'rtl' : 'ltr'}>
        {Array.from({ length: rowsCount }, (_, rIdx) => {
          const gStr = vaultGuesses[rIdx];
          const isCurrent = rIdx === vaultGuesses.length;
          const evalStates = gStr ? evaluateVaultGuess(vaultWord, gStr, isArabicMode) : [];
          const displayChars = gStr
            ? Array.from(gStr)
            : isCurrent
            ? Array.from(vaultInput)
            : [];

          return (
            <div
              key={rIdx}
              className="vault-row"
              style={{ gridTemplateColumns: `repeat(${targetChars.length}, minmax(0, 1fr))` }}
            >
              {targetChars.map((_, cIdx) => {
                const st = evalStates[cIdx];
                const cls =
                  st === 'exact'
                    ? 'hit'
                    : st === 'present'
                    ? 'present'
                    : st === 'absent'
                    ? 'miss'
                    : displayChars[cIdx]
                    ? 'filled'
                    : '';
                return (
                  <div key={cIdx} className={`vault-cell ${cls}`}>
                    {displayChars[cIdx] || ''}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="alpha-pad" dir={isArabicMode ? 'rtl' : 'ltr'}>
        {padLetters.map((ch) => {
          const st = charStatusMap.get(ch);
          const cls = st === 'exact' ? 'hit' : st === 'present' ? 'present' : st === 'absent' ? 'miss' : '';
          return (
            <button
              key={ch}
              type="button"
              className={`alpha-key ${cls}`}
              onClick={() => onAppendLetter(ch, targetChars.length)}
            >
              {ch}
            </button>
          );
        })}
      </div>

      <div className="row-between">
        <button type="button" className="btn btn-outline" onClick={onDeleteLetter}>
          {isArabic ? '⌫ مسح' : '⌫ Delete'}
        </button>
        <button type="button" className="btn btn-primary" onClick={onSubmit}>
          {isArabic ? 'فتح الخزنة ←' : 'Unlock Vault →'}
        </button>
      </div>
    </div>
  );
};
