'use strict';

// Длительности, мс. Ход бота/соперника = selectMs + moveMs (по умолчанию 1.2 с на ход и на каждое звено)
const TIMING = {
  selectMs: 450,     // выделенная шашка до начала движения
  moveMs: 400,       // скольжение шашки бота/соперника
  gapMs: 150,        // пауза между звеньями серии
  ownMoveMs: 400,    // скольжение вашей шашки
  fadeMs: 900,       // исчезновение снятой шашки
  botDelayMs: 450,   // пауза перед ходом бота
  hlMs: 250          // подсветка пути гаснет через это время после анимации
};
const RECONNECT_SEC = 60;   // ожидание переподключения, с

// Оформление, которое задаётся из скриптов: меняйте значения здесь
const STYLE = {
  focus: '#FFFFFF',           // рамка при обходе клавишей Tab
  focusWidth: '2px',
  pieceSize: 1.52,             // размер камня на доске
  pieceSelectedScale: 1.2,    // увеличение выбранной шашки
  liftMs: 100,                // подъём выбранной шашки, мс
  ghostGrow: 1.3,             // снятая шашка: увеличение перед исчезновением
  ghostShrink: 0.3,           // и размер в конце

  // Шестиугольник вокруг выбранной шашки
  selColor: '#FFFFFF', selWidth: 1,
  selBorder: 'none', selBorderWidth: 3.6,
  selSize: 0.6,

  // Курсор клавиатуры
  curColor: '#FFFFFF', curWidth: 1, curDash: '1 1',
  curBorder: 'none', curBorderWidth: 1.6,
  curSize: 0.6,

  // Точки возможных ходов: fill — заливка, stroke — кайма
  dot: {
    step: { fill: 'rgba(251,191,36,0.8)', stroke: '#fde68a' },
    own: { fill: 'rgba(45,212,191,0.75)', stroke: '#99f6e4' },
    capture: { fill: 'rgba(244,63,94,0.8)', stroke: '#fecdd3' }
  },
  dotRadius: 2.5, dotStrokeWidth: 0.5,

  // Подсветка при наведении мышью
  hoverFill: 'rgba(251,191,36,0.2)', hoverRadius: 5.5
};
