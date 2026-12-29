import React from 'react';
import {
  Arrow as KonvaArrow,
  Circle as KonvaCircle,
  Ellipse as KonvaEllipse,
  Group as KonvaGroup,
  Image as KonvaImage,
  Layer,
  Line,
  Rect as KonvaRect,
  Text as KonvaText,
} from 'react-konva';
import type { BoardPage, BoardStroke, LaserPointerState } from '../../types/tutor';
import { BOARD_VIRTUAL_HEIGHT, BOARD_VIRTUAL_WIDTH } from '../../utils/tutorChamber';

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

export function renderStrokeShape(s: BoardStroke, keyPrefix = ''): React.ReactNode {
  const opacity = s.tool === 'highlighter' ? 0.34 : 1;
  const key = `${keyPrefix}${s.id}`;

  if (s.tool === 'text' && s.text && s.points.length >= 2) {
    const isRtlText = ARABIC_CHAR_RE.test(s.text);
    const maxWidth = Math.max(180, BOARD_VIRTUAL_WIDTH - s.points[0] - 24);
    return (
      <KonvaText
        key={key}
        x={s.points[0]}
        y={s.points[1]}
        text={s.text}
        align={isRtlText ? 'right' : 'left'}
        fontSize={Math.max(18, Math.min(48, Math.round(s.width * 5.2)))}
        fontFamily="system-ui, -apple-system, sans-serif"
        fontStyle="600"
        fill={s.color}
        width={maxWidth}
        wrap="word"
        listening={false}
      />
    );
  }

  if (s.tool === 'line' && s.points.length >= 4) {
    return (
      <Line
        key={key}
        points={s.points.slice(0, 4)}
        stroke={s.color}
        strokeWidth={s.width}
        lineCap="round"
        listening={false}
      />
    );
  }

  if (s.tool === 'arrow' && s.points.length >= 4) {
    return (
      <KonvaArrow
        key={key}
        points={s.points.slice(0, 4)}
        stroke={s.color}
        fill={s.color}
        strokeWidth={s.width}
        pointerLength={Math.max(12, s.width * 3.2)}
        pointerWidth={Math.max(10, s.width * 2.8)}
        lineCap="round"
        lineJoin="round"
        listening={false}
      />
    );
  }

  if (s.tool === 'rect' && s.points.length >= 4) {
    const [x1, y1, x2, y2] = s.points;
    return (
      <KonvaRect
        key={key}
        x={Math.min(x1, x2)}
        y={Math.min(y1, y2)}
        width={Math.max(2, Math.abs(x2 - x1))}
        height={Math.max(2, Math.abs(y2 - y1))}
        stroke={s.color}
        strokeWidth={s.width}
        cornerRadius={6}
        listening={false}
      />
    );
  }

  if (s.tool === 'ellipse' && s.points.length >= 4) {
    const [x1, y1, x2, y2] = s.points;
    return (
      <KonvaEllipse
        key={key}
        x={(x1 + x2) / 2}
        y={(y1 + y2) / 2}
        radiusX={Math.max(2, Math.abs(x2 - x1) / 2)}
        radiusY={Math.max(2, Math.abs(y2 - y1) / 2)}
        stroke={s.color}
        strokeWidth={s.width}
        listening={false}
      />
    );
  }

  return (
    <Line
      key={key}
      points={s.points}
      stroke={s.tool === 'eraser' ? '#FFFFFF' : s.color}
      strokeWidth={s.width}
      opacity={opacity}
      tension={0.4}
      lineCap="round"
      lineJoin="round"
      globalCompositeOperation={s.tool === 'eraser' ? 'destination-out' : 'source-over'}
      listening={false}
    />
  );
}

export const WhiteboardBackgroundLayer: React.FC<{
  bgImageEl: HTMLImageElement | null;
  activeImageRect: { x: number; y: number; width: number; height: number } | null;
  activePage: BoardPage | null;
}> = ({ bgImageEl, activeImageRect, activePage }) => {
  const card = activePage?.lessonCard;
  const cardAlign = card && ARABIC_CHAR_RE.test(card.title) ? 'right' : 'left';
  const bodyAlign = card?.body && ARABIC_CHAR_RE.test(card.body) ? 'right' : cardAlign;

  return (
    <Layer listening={false}>
      <KonvaRect x={0} y={0} width={BOARD_VIRTUAL_WIDTH} height={BOARD_VIRTUAL_HEIGHT} fill="#FFFFFF" />
      {bgImageEl && activeImageRect ? (
        <KonvaImage
          image={bgImageEl}
          x={activeImageRect.x}
          y={activeImageRect.y}
          width={activeImageRect.width}
          height={activeImageRect.height}
        />
      ) : null}
      {!bgImageEl && card ? (
        <KonvaGroup x={70} y={56}>
          <KonvaRect
            width={BOARD_VIRTUAL_WIDTH - 140}
            height={BOARD_VIRTUAL_HEIGHT - 112}
            fill="#F8F7FF"
            stroke="#C7BEFB"
            strokeWidth={3}
            cornerRadius={22}
          />
          <KonvaRect
            x={0}
            y={0}
            width={BOARD_VIRTUAL_WIDTH - 140}
            height={14}
            fill="#563AE4"
            cornerRadius={[22, 22, 0, 0]}
          />
          <KonvaText
            x={48}
            y={44}
            width={BOARD_VIRTUAL_WIDTH - 236}
            text={card.title}
            align={cardAlign}
            fontSize={38}
            fontStyle="bold"
            fontFamily="system-ui, -apple-system, sans-serif"
            fill="#1E1B4B"
            wrap="word"
          />
          {card.subtitle ? (
            <KonvaText
              x={48}
              y={104}
              width={BOARD_VIRTUAL_WIDTH - 236}
              text={card.subtitle}
              align={ARABIC_CHAR_RE.test(card.subtitle) ? 'right' : cardAlign}
              fontSize={22}
              fontFamily="system-ui, -apple-system, sans-serif"
              fill="#563AE4"
              wrap="word"
            />
          ) : null}
          {card.body ? (
            <KonvaText
              x={48}
              y={card.subtitle ? 156 : 114}
              width={BOARD_VIRTUAL_WIDTH - 236}
              height={BOARD_VIRTUAL_HEIGHT - 300}
              text={card.body}
              align={bodyAlign}
              fontSize={24}
              lineHeight={1.45}
              fontFamily="system-ui, -apple-system, sans-serif"
              fill="#334155"
              wrap="word"
            />
          ) : null}
        </KonvaGroup>
      ) : null}
    </Layer>
  );
};

export const WhiteboardLaserLayer: React.FC<{
  localLaser: { x: number; y: number } | null;
  visibleRemoteLasers: LaserPointerState[];
}> = ({ localLaser, visibleRemoteLasers }) => (
  <Layer listening={false}>
    {localLaser ? (
      <KonvaGroup x={localLaser.x} y={localLaser.y}>
        <KonvaCircle radius={20} fill="rgba(255,90,95,0.22)" />
        <KonvaCircle radius={8} fill="#FF5A5F" stroke="#FFFFFF" strokeWidth={2} />
      </KonvaGroup>
    ) : null}
    {visibleRemoteLasers.map((laser) => (
      <KonvaGroup key={laser.uid} x={laser.x} y={laser.y}>
        <KonvaCircle radius={22} fill="rgba(255,90,95,0.24)" />
        <KonvaCircle radius={8} fill={laser.color || '#FF5A5F'} stroke="#FFFFFF" strokeWidth={2} />
        <KonvaText
          x={14}
          y={-12}
          text={laser.authorName}
          fontSize={16}
          fontStyle="bold"
          fontFamily="system-ui, -apple-system, sans-serif"
          fill="#B91C1C"
        />
      </KonvaGroup>
    ))}
  </Layer>
);
