// Telas da rodada 3: papel achado, lista de papéis, missões e os três enigmas.
import { DOCS, DOC_IDS, EPILOGUE } from '../game/story.js';
import { MISSIONS, MISSION_IDS, status, isDone } from '../game/missions.js';
import { makeBreakers, toggle, breakersSolved, makeCables, rotateTile, powered, openings, SIDE, CODE, REWARD } from '../game/puzzles.js';
import { PLACES } from '../world/places.js';
import { objective } from '../game/state.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const button = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

export function drawPaper(s, id) {
  const doc = id === 'fim' ? EPILOGUE : DOCS[id];
  $('paper-count').textContent = id === 'fim' ? 'Última folha' : `Papel ${DOC_IDS.indexOf(id) + 1} de ${DOC_IDS.length} · achados ${s.side.docs.length}`;
  $('paper-title').textContent = doc.title;
  $('paper-from').textContent = doc.from;
  $('paper-text').textContent = doc.text;
  $('paper').classList.toggle('hand', doc.hand);
  $('paper').querySelector('.sheet').scrollTop = 0;
}

export function drawPapers(s, onRead) {
  const all = s.side.docs.length === DOC_IDS.length;
  $('paper-total').textContent = `${s.side.docs.length}/${DOC_IDS.length}`;
  $('paper-list').replaceChildren(...DOC_IDS.map((id, i) => {
    const found = s.side.docs.includes(id);
    const b = button(`${String(i + 1).padStart(2, '0')} · ${found ? DOCS[id].title : 'não encontrado'}`, () => onRead(id), 'paper-item');
    b.disabled = !found; b.dataset.doc = id;
    return b;
  }), ...(all ? [button('15 · A décima quinta folha', () => onRead('fim'), 'paper-item')] : []));
}

export function drawMissions(s, pos, onTrack) {
  const card = (id, name, brief, extra, done, tracked, track) => {
    const div = el('div', `mission${done ? ' done' : ''}${tracked ? ' tracked' : ''}`);
    const info = el('div');
    info.append(el('b', '', name), el('span', '', brief), el('em', '', extra));
    div.append(info);
    if (!done) { const b = button(tracked ? 'Rastreando' : 'Rastrear', track, tracked ? 'held' : ''); b.dataset.track = id; div.append(b); }
    return div;
  };
  const main = objective({ ...s, track: null, waypoint: null }, pos).text;
  $('mission-list').replaceChildren(
    card('main', 'Missão principal', main, 'As cinco repetidoras e a Antena-Mãe', !!s.ending, !s.track, () => onTrack(null)),
    ...MISSION_IDS.map((id) => {
      const m = MISSIONS[id], st = status(s, id, pos);
      return card(id, m.name, m.brief, `${st.progress} · ${m.reward}`, isDone(s, id), s.track === id, () => onTrack(s.track === id ? null : id));
    }),
  );
}

const PATHS = [[20, 0], [40, 20], [20, 40], [0, 20]];
const tileSVG = (t) => `<svg viewBox="0 0 40 40">${openings(t).map((d) => `<path d="M20 20L${PATHS[d].join(' ')}"/>`).join('')}<circle cx="20" cy="20" r="5"/></svg>`;

export function createPuzzles(audio, onSolve) {
  const boards = new Map(); // o que o jogador já mexeu fica guardado enquanto o jogo estiver aberto
  let place = null;
  const board = $('puzzle-board'), statusLine = $('puzzle-status');

  function finish() {
    const reward = onSolve(place);
    statusLine.textContent = `ABERTO · +${reward} sucatas`;
    board.classList.add('solved');
    board.append(button('Voltar', () => $('puzzle-close').click(), 'primary'));
  }

  const kinds = {
    breakers: {
      title: 'Quadro de disjuntores',
      help: 'Ligue os nove. Cada disjuntor inverte também os vizinhos de cima, de baixo e dos lados.',
      make: (seed) => ({ cells: makeBreakers(seed) }),
      draw(b) {
        const grid = el('div', 'breakers');
        b.cells.forEach((on, i) => {
          const sw = button('', () => { b.cells = toggle(b.cells, i); audio.click(); this.draw(b); if (breakersSolved(b.cells)) finish(); }, `breaker${on ? ' on' : ''}`);
          sw.dataset.i = i; sw.setAttribute('aria-label', `Disjuntor ${i + 1} ${on ? 'ligado' : 'desligado'}`);
          sw.append(el('i'), el('span', '', on ? 'LIG' : 'DESL'));
          grid.append(sw);
        });
        board.replaceChildren(grid);
        statusLine.textContent = `${b.cells.filter(Boolean).length}/9 ligados`;
      },
    },
    code: {
      title: 'Cofre de H.D.',
      help: 'Riscado na tampa: "a senha é a hora em que tudo calou". Alguém anotou essa hora nos papéis.',
      make: () => ({ digits: [0, 0, 0, 0] }),
      draw(b) {
        const row = el('div', 'dials');
        b.digits.forEach((d, i) => {
          const dial = el('div', 'dial'), out = el('output', '', String(d));
          const turn = (k) => () => { b.digits[i] = (b.digits[i] + k + 10) % 10; out.textContent = b.digits[i]; audio.click(); };
          const up = button('▲', turn(1)), down = button('▼', turn(-1));
          up.dataset.up = i; down.dataset.down = i;
          dial.append(up, out, down); row.append(dial);
          if (i === 1) row.append(el('span', 'colon', ':'));
        });
        const openBtn = button('Abrir', () => {
          if (b.digits.join('') === CODE) return finish();
          audio.warn(); statusLine.textContent = 'SENHA ERRADA';
          row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
        }, 'primary');
        openBtn.id = 'safe-open';
        board.replaceChildren(row, openBtn);
        statusLine.textContent = `Dentro: ${REWARD.code} sucatas`;
      },
    },
    cables: {
      title: 'Religar o circuito',
      help: 'Toque nos trechos para girar. Leve a corrente da fonte, à esquerda, até o cofre, à direita.',
      make: (seed) => ({ grid: makeCables(seed) }),
      draw(b) {
        const { lit, solved } = powered(b.grid);
        const wrap = el('div', 'cables');
        const port = (row, side, label) => { const p = el('span', `port ${side}${side === 'out' && solved ? ' on' : ''}${side === 'in' ? ' on' : ''}`, label); p.style.gridRow = row + 1; return p; };
        wrap.append(port(b.grid.from, 'in', 'FONTE'), port(b.grid.to, 'out', 'COFRE'));
        b.grid.tiles.forEach((t, i) => {
          const c = button('', () => { rotateTile(b.grid, i); audio.click(); this.draw(b); if (powered(b.grid).solved) finish(); }, `tile${lit.has(i) ? ' lit' : ''}`);
          c.innerHTML = tileSVG(t); c.dataset.i = i; c.setAttribute('aria-label', `Girar trecho ${i + 1}`);
          c.style.gridRow = ((i / SIDE) | 0) + 1; c.style.gridColumn = (i % SIDE) + 2;
          wrap.append(c);
        });
        board.replaceChildren(wrap);
        statusLine.textContent = solved ? 'CIRCUITO FECHADO' : `${lit.size} trechos com corrente`;
      },
    },
  };

  return {
    get board() { return boards.get(place); },
    open(id, seed) {
      place = id;
      const kind = PLACES[id].puzzle, k = kinds[kind];
      if (!boards.has(id)) boards.set(id, k.make(seed + id.length * 77));
      $('puzzle-name').textContent = k.title;
      $('puzzle-help').textContent = k.help;
      board.classList.remove('solved');
      $('puzzle').dataset.kind = kind;
      k.draw(boards.get(id));
    },
    reset() { boards.clear(); },
  };
}
