import React, { useMemo, useRef, useState } from 'react';
import { DIFFICULTY_CONFIG } from '../../../utils/constants';
import { shuffleWithRng } from '../../../utils/randomization';
import { useSound } from '../../../hooks/useSound';
import { computeArcadeMiniGamePoints } from '../../../utils/activityRewards';
import { Mm2MapCase, RobloxStageProps, useRobloxCanvasLoop } from './robloxTypes';

const MM2_CASES: Mm2MapCase[] = [
  {
    id: 'mm2_milbase',
    mapName: 'MilBase Vault Sector',
    caseLocation: 'Military Base · Underground Bunker B',
    caseTime: 'Round Timer · 02:15 Remaining',
    incidentBrief: 'The Sheriff badge dropped near the laser hangar while gold coins scattered across the catwalk.',
    missionObjective: 'Grab floating coins, inspect all 3 blocky suspects, and eliminate the hidden Murderer.',
    suspects: [
      { id: 'r1', codename: 'BloxRunner_99', avatarColor: '#3B82F6', roleHint: 'Innocent · Coin Hunter', alibi: 'Was collecting coins by the helicopter helipad.', clueFound: 'Inventory holds only coins and a Flashlight.', isMurderer: false },
      { id: 'r2', codename: 'CrimsonNoob_X', avatarColor: '#EF4444', roleHint: 'Suspicious · Vent Crawler', alibi: 'Claims they were AFK near Spawn Stairs.', clueFound: 'Fresh scratches on metal vent grille & hidden Prism Knife!', isMurderer: true },
      { id: 'r3', codename: 'CobaltGuard', avatarColor: '#10B981', roleHint: 'Witness · Bunker Lookout', alibi: 'Was watching the upper security monitor.', clueFound: 'Spotted a red cape ducking into Air Vent #2.', isMurderer: false },
    ],
  },
  {
    id: 'mm2_mansion',
    mapName: 'Mansion2 Grand Hall',
    caseLocation: 'Haunted Mansion · Second-Floor Library',
    caseTime: 'Round Timer · 01:45 Remaining',
    incidentBrief: 'Chandelier flickered above the fireplace; one player switched avatars inside the secret bookshelf passage.',
    missionObjective: 'Uncover who holds the disguised Chroma blade before the round clock runs out.',
    suspects: [
      { id: 'm1', codename: 'PixelChef_AR', avatarColor: '#F59E0B', roleHint: 'Innocent · Kitchen Zone', alibi: 'Was jumping on dining tables with 2 witnesses.', clueFound: 'Zero eliminations logged near Library.', isMurderer: false },
      { id: 'm2', codename: 'ShadowBacon', avatarColor: '#8B5CF6', roleHint: 'Suspicious · Secret Passage', alibi: 'Swears they never entered the Library balcony.', clueFound: 'Left muddy stud footprints behind the rotating bookcase!', isMurderer: true },
      { id: 'm3', codename: 'EmeraldHero', avatarColor: '#14B8A6', roleHint: 'Deputy · Hallway Scout', alibi: 'Was picking up dropped Gun Token in the foyer.', clueFound: 'Gun barrel is clean and unused.', isMurderer: false },
    ],
  },
  {
    id: 'mm2_biolab',
    mapName: 'BioLab Containment',
    caseLocation: 'BioLab Reactor · Acid Vats Deck',
    caseTime: 'Round Timer · 01:30 Remaining',
    incidentBrief: 'Containment siren tripped; someone sliced the main power conduit behind Reactor Core 3.',
    missionObjective: 'Verify suspect logs on the lab floor and pinpoint the Saboteur Murderer.',
    suspects: [
      { id: 'b1', codename: 'NeonKnight7', avatarColor: '#6366F1', roleHint: 'Saboteur Suspect', alibi: 'Claims they stayed inside Observation Glass.', clueFound: 'Security cam caught NeonKnight7 holding a Darkbringer blade by Core 3!', isMurderer: true },
      { id: 'b2', codename: 'SkyBuilder', avatarColor: '#0EA5E9', roleHint: 'Innocent · Hazmat Room', alibi: 'Was collecting coins near the locker stairs.', clueFound: 'Locker door jammed from the outside — trapped innocent.', isMurderer: false },
      { id: 'b3', codename: 'DesertFox_K', avatarColor: '#22C55E', roleHint: 'Witness · Elevator Pad', alibi: 'Waited at the top lift with 4 coins.', clueFound: 'No weapons detected on avatar scan.', isMurderer: false },
    ],
  },
  {
    id: 'mm2_bank2',
    mapName: 'Bank2 Lobby & Vault',
    caseLocation: 'Metro Bank2 · Teller Mezzanine',
    caseTime: 'Round Timer · 02:00 Remaining',
    incidentBrief: 'Vault alarm rang while three blocky players dashed across the marble lobby.',
    missionObjective: 'Trace the keycard override clue and fire the Sheriff shot at the real culprit.',
    suspects: [
      { id: 'k1', codename: 'MintySkater', avatarColor: '#06B6D4', roleHint: 'Innocent · Street Side', alibi: 'Was dancing on the sidewalk boombox.', clueFound: 'Always visible through glass entrance windows.', isMurderer: false },
      { id: 'k2', codename: 'GoldDigger_Z', avatarColor: '#EAB308', roleHint: 'Innocent · Upper Balcony', alibi: 'Grabbed vault coins after the door opened.', clueFound: 'Empty weapon slot confirmed.', isMurderer: false },
      { id: 'k3', codename: 'PhantomStud', avatarColor: '#EC4899', roleHint: 'Suspicious · Back Vault', alibi: 'Claimed the vault door opened itself.', clueFound: 'Held a silenced Corrupt Knife inside the dark safe corner!', isMurderer: true },
    ],
  },
];

export const RobloxMm2Stage: React.FC<Omit<RobloxStageProps, 'mode'>> = ({
  difficulty,
  isArabic = false,
  onTaskRecord,
  onFinish,
  sfx,
  toast,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const { play: playGameSound } = useSound();
  const diffCfg = DIFFICULTY_CONFIG[difficulty];

  const [mm2Deck] = useState<Mm2MapCase[]>(() =>
    shuffleWithRng(MM2_CASES).map((c) => ({
      ...c,
      suspects: shuffleWithRng(c.suspects),
    }))
  );
  const [mm2CaseIdx, setMm2CaseIdx] = useState(0);
  const [mm2Coins, setMm2Coins] = useState(0);
  const [mm2ScannedIds, setMm2ScannedIds] = useState<string[]>([]);
  const [mm2AccusedId, setMm2AccusedId] = useState<string | null>(null);
  const [grabbedCoinIds, setGrabbedCoinIds] = useState<string[]>([]);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [attempts, setAttempts] = useState(0);

  const curMm2 = mm2Deck[mm2CaseIdx % mm2Deck.length];
  const coinPositions = useMemo(() => {
    const hash = (slot: number) => {
      const seed = (mm2CaseIdx + 1) * 97 + slot * 31;
      return ((Math.sin(seed) * 10000) % 1 + 1) % 1;
    };
    return [
      { id: 'c1', nx: 0.18 + hash(1) * 0.12, ny: 0.25 + hash(2) * 0.15 },
      { id: 'c2', nx: 0.44 + hash(3) * 0.14, ny: 0.22 + hash(4) * 0.16 },
      { id: 'c3', nx: 0.72 + hash(5) * 0.14, ny: 0.34 + hash(6) * 0.16 },
      { id: 'c4', nx: 0.28 + hash(7) * 0.16, ny: 0.62 + hash(8) * 0.18 },
      { id: 'c5', nx: 0.62 + hash(9) * 0.18, ny: 0.62 + hash(10) * 0.18 },
    ];
  }, [mm2CaseIdx]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const grabbedCoinsRef = useRef<string[]>([]);
  grabbedCoinsRef.current = grabbedCoinIds;
  const caseRef = useRef(curMm2);
  caseRef.current = curMm2;

  useRobloxCanvasLoop(
    canvasRef,
    boxRef,
    (ctx, w, h, now) => {
      ctx.fillStyle = '#18181B';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.roundRect(14, 14, w - 28, h - 28, 14);
      ctx.fill();

      coinPositions.forEach((cp, idx) => {
        if (grabbedCoinsRef.current.includes(cp.id)) return;
        const cx = cp.nx * w;
        const cy = cp.ny * h + Math.sin(now * 0.005 + idx) * 4;
        ctx.fillStyle = '#FBBF24';
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FEF3C7';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#78350F';
        ctx.font = '900 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', cx, cy + 0.5);
      });

      const activeCase = caseRef.current;
      activeCase.suspects.forEach((sus, idx) => {
        const sx = w * (0.24 + idx * 0.26) + Math.sin(now * 0.0018 + idx * 2.1) * 18;
        const sy = h * 0.52 + Math.cos(now * 0.0022 + idx * 1.7) * 16;
        ctx.fillStyle = sus.avatarColor;
        ctx.beginPath();
        ctx.roundRect(sx - 12, sy - 10, 24, 24, 5);
        ctx.fill();
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.roundRect(sx - 7, sy - 22, 14, 12, 3);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sus.codename, sx, sy + 26);
      });
    },
    [coinPositions]
  );

  const handleCanvasTap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    const hit = coinPositions.find(
      (cp) => !grabbedCoinIds.includes(cp.id) && Math.hypot(nx - cp.nx, ny - cp.ny) < 0.09
    );
    if (hit) {
      const coinPts = computeArcadeMiniGamePoints('BONUS', diffCfg.xpMultiplier);
      sfx.playPop();
      setGrabbedCoinIds((prev) => [...prev, hit.id]);
      setMm2Coins((c) => c + 1);
      setScore((s) => s + coinPts);
      onTaskRecord(true, coinPts, streak, `Grabbed MM2 Coin (+${coinPts} pts)`);
    }
  };

  const coinBonusLabel = computeArcadeMiniGamePoints('BONUS', diffCfg.xpMultiplier);

  return (
    <div
      className={`stack-md ${isArabic ? 'arabic-text' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="roblox-mm2-stage"
    >
      <div className="row-between row-wrap">
        <span className="badge-pill card-soft-secondary">
          {tr(`Round ${mm2CaseIdx + 1}/${mm2Deck.length}`, `الجولة ${mm2CaseIdx + 1}/${mm2Deck.length}`)} · 🗺️ <bdi dir="ltr">{curMm2.mapName}</bdi>
        </span>
        <span className="badge-pill card-soft-amber mono tabular-nums">
          🪙 {tr(`Coins: ${mm2Coins}`, `العملات: ${mm2Coins}`)}
        </span>
        <span className="mono small tabular-nums" dir="ltr" style={{ fontWeight: 800 }}>
          {score} {tr('pts', 'نقطة')}
        </span>
      </div>

      <div className="scenario-briefing-card stack-xs">
        <div className="row-between row-wrap">
          <strong className="small">
            🗺️ <bdi dir="ltr">{curMm2.mapName}</bdi> — {tr('Case Scenario Briefing', 'ملخص القضية')}
          </strong>
          <span className="badge-pill card-soft-primary" dir="ltr">{curMm2.caseTime}</span>
        </div>
        <div className="xs muted">
          📍 {tr('Location:', 'الموقع:')} <bdi dir="ltr">{curMm2.caseLocation}</bdi>
        </div>
        <div className="small" dir="ltr">{curMm2.incidentBrief}</div>
        <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
          🎯 {tr('Objective:', 'الهدف:')} <bdi dir="ltr">{curMm2.missionObjective}</bdi>
        </div>
      </div>

      <div className="stack-xs">
        <span className="xs muted">
          {tr(
            `Tap floating gold $ coins on the map for +${coinBonusLabel} bonus pts, then scan suspects below!`,
            `انقر على العملات الذهبية العائمة لكسب +${coinBonusLabel} نقطة إضافية، ثم افحص المشتبه بهم!`
          )}
        </span>
        <div ref={boxRef} className="arcade-canvas-box" style={{ height: 236, cursor: 'pointer' }}>
          <canvas ref={canvasRef} onClick={handleCanvasTap} />
        </div>
      </div>

      <div className="stack-sm">
        {curMm2.suspects.map((sus) => {
          const scanned = mm2ScannedIds.includes(sus.id);
          const chosen = mm2AccusedId === sus.id;
          return (
            <div
              key={sus.id}
              className={`card stack-xs ${
                mm2AccusedId
                  ? sus.isMurderer
                    ? 'card-soft-mint'
                    : chosen
                    ? 'card-soft-secondary'
                    : ''
                  : ''
              }`}
            >
              <div className="row-between row-wrap">
                <div className="row" style={{ gap: 10 }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 6,
                      background: sus.avatarColor,
                      border: '2px solid rgba(255,255,255,0.5)',
                    }}
                  />
                  <div>
                    <strong className="small">{sus.codename}</strong>
                    <div className="xs muted">{sus.roleHint}</div>
                  </div>
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      sfx.playClick();
                      if (!scanned) setMm2ScannedIds((p) => [...p, sus.id]);
                    }}
                  >
                    {scanned ? tr('Scanned', 'تم الفحص') : tr('🔍 Scan Clues', '🔍 فحص الأدلة')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={Boolean(mm2AccusedId)}
                    onClick={() => {
                      setMm2AccusedId(sus.id);
                      const nextAttempts = attempts + 1;
                      setAttempts(nextAttempts);
                      if (sus.isMurderer) {
                        playGameSound('answer-correct');
                        const nextStreak = streak + 1;
                        const nextBest = Math.max(bestStreak, nextStreak);
                        const pts = computeArcadeMiniGamePoints('CASE_SOLVE', diffCfg.xpMultiplier, { streak: nextStreak });
                        setStreak(nextStreak);
                        setBestStreak(nextBest);
                        setCorrectCount((c) => c + 1);
                        setScore((sc) => sc + pts);
                        onTaskRecord(true, pts, nextStreak, `Sheriff caught ${sus.codename}!`);
                        toast(
                          tr(
                            `Sheriff Victory! ${sus.codename} was the Murderer!`,
                            `انتصار الشريف! كان ${sus.codename} هو الجاني!`
                          ),
                          'info'
                        );
                      } else {
                        playGameSound('answer-wrong');
                        setStreak(0);
                        onTaskRecord(false, 0, 0, `Missed Sheriff shot on ${curMm2.mapName}`);
                        toast(
                          tr(
                            `Oops! ${sus.codename} was Innocent!`,
                            `عذراً! كان ${sus.codename} بريئاً!`
                          ),
                          'error'
                        );
                      }
                    }}
                  >
                    {tr('🔫 Sheriff Shoot', '🔫 اتهام الجاني')}
                  </button>
                </div>
              </div>
              <div className="xs muted">
                {tr('Alibi:', 'الحجة:')} <bdi dir="ltr">{sus.alibi}</bdi>
              </div>
              {scanned ? (
                <div className="xs" style={{ fontWeight: 800, color: 'var(--secondary)' }}>
                  {tr('Lab Clue:', 'دليل المختبر:')} <bdi dir="ltr">{sus.clueFound}</bdi>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {mm2AccusedId ? (
        <div className="row-between row-wrap">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() =>
              onFinish('Roblox Murder Mystery 2', score, Math.round((correctCount / Math.max(1, attempts)) * 100), attempts, bestStreak)
            }
          >
            {tr('Finish Match', 'إنهاء المباراة')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (mm2CaseIdx + 1 >= mm2Deck.length) {
                onFinish('Roblox Murder Mystery 2', score, Math.round((correctCount / Math.max(1, attempts)) * 100), mm2Deck.length, bestStreak);
              } else {
                setMm2CaseIdx((i) => i + 1);
                setMm2ScannedIds([]);
                setMm2AccusedId(null);
                setGrabbedCoinIds([]);
              }
            }}
          >
            {tr('Next MM2 Map →', 'الخريطة التالية ←')}
          </button>
        </div>
      ) : null}
    </div>
  );
};
