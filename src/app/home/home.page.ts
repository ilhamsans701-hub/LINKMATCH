import { Component, OnInit, OnDestroy, ElementRef, ViewChild, AfterViewInit, ChangeDetectorRef } from '@angular/core';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Card {
  row: number;
  col: number;
  icon: string;
  isMatched: boolean;
  isSelected: boolean;
}

interface LevelConfig {
  rows: number;
  cols: number;
  time: number;
  peeks: number;
  label: string;
}

interface PathLine {
  points: { x: number; y: number }[];
  color: string;
}

// ── Constants ──────────────────────────────────────────────────────────────────

const LEVEL_CONFIGS: LevelConfig[] = [
  { rows: 2, cols: 2, time: 45,  peeks: 5, label: '2 × 2'  },
  { rows: 3, cols: 4, time: 60,  peeks: 5, label: '3 × 4'  },
  { rows: 4, cols: 4, time: 80,  peeks: 5, label: '4 × 4'  },
  { rows: 4, cols: 6, time: 100, peeks: 5, label: '4 × 6'  },
  { rows: 6, cols: 6, time: 120, peeks: 5, label: '6 × 6'  },
];

// ALL_ICONS removed, will generate random numbers dynamically

const MATCH_COLORS = [
  '#ef4444','#f97316','#eab308','#22c55e',
  '#3b82f6','#8b5cf6','#ec4899','#14b8a6',
  '#f59e0b','#6366f1','#10b981','#0ea5e9',
  '#e11d48','#d97706','#16a34a','#7c3aed',
  '#db2777','#0891b2','#65a30d','#dc2626',
];

// ── Component ──────────────────────────────────────────────────────────────────

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false,
})
export class HomePage implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('canvas', { static: false }) canvas!: ElementRef<HTMLCanvasElement>;
  private ctx!: CanvasRenderingContext2D;
  private timerInterval: any;
  private flashTimeout: any;
  private colorIndex = 0;

  // ── State ──────────────────────────────────────────────────────────────────

  /** 'home' | 'select' | 'preview' | 'playing' | 'levelComplete' | 'gameOver' */
  phase: 'home' | 'select' | 'preview' | 'playing' | 'levelComplete' | 'gameOver' = 'home';

  level = 1;
  score = 0;
  timeLeft = 60;
  peeksLeft = 2;

  grid: Card[][] = [];        // [row][col]
  isPeeking = false;
  selected: Card | null = null;
  flashCards: Card[] = [];    // wrong-match flash

  permanentLines: PathLine[] = [];

  previewCountdown = 10;
  private previewTimer: any;

  // Progression
  maxUnlockedLevel = 1;
  isGameFinished = false;

  // Stats for Scoring
  attempts = 0;
  correctMatches = 0;
  combo = 0;
  timeBonus = 0;
  accuracy = 100;

  levelConfigs = LEVEL_CONFIGS;

  get cfg(): LevelConfig { return LEVEL_CONFIGS[this.level - 1]; }
  get rows(): number { return this.cfg.rows; }
  get cols(): number { return this.cfg.cols; }

  // flat array for *ngFor
  get cards(): Card[] {
    return this.grid.reduce((acc: Card[], row) => acc.concat(row), []);
  }

  constructor(private cdr: ChangeDetectorRef) {}

  ngOnInit() {
    this.loadProgress();
  }

  loadProgress() {
    const saved = localStorage.getItem('onet_progress');
    if (saved) {
      const data = JSON.parse(saved);
      this.maxUnlockedLevel = data.maxUnlockedLevel || 1;
      this.isGameFinished = data.isGameFinished || false;
    }
  }

  saveProgress() {
    localStorage.setItem('onet_progress', JSON.stringify({
      maxUnlockedLevel: this.maxUnlockedLevel,
      isGameFinished: this.isGameFinished
    }));
  }

  ngAfterViewInit() {
    // canvas init after select screen is gone; called once game starts
  }

  ngOnDestroy() {
    this.stopTimer();
  }

  // ── Level Select ───────────────────────────────────────────────────────────

  selectLevel(n: number) {
    if (!this.isLevelUnlocked(n)) return;
    this.level = n;
    this.score = 0;
    this.startLevel();
  }

  isLevelUnlocked(n: number): boolean {
    if (this.isGameFinished) return true;
    return n <= this.maxUnlockedLevel;
  }

  showSelect() {
    this.phase = 'select';
  }

  showHome() {
    this.phase = 'home';
  }

  startCurrentLevel() {
    this.level = this.maxUnlockedLevel;
    if (this.level > 5) this.level = 1;
    this.startLevel();
  }

  // ── Level Lifecycle ────────────────────────────────────────────────────────

  startLevel() {
    this.stopTimer();
    this.selected = null;
    this.permanentLines = [];
    this.flashCards = [];
    this.colorIndex = 0;

    // Reset stats
    this.attempts = 0;
    this.correctMatches = 0;
    this.combo = 0;
    this.timeBonus = 0;
    this.accuracy = 100;

    const { rows, cols, time, peeks } = this.cfg;
    const totalCards = rows * cols;

    // totalCards must be even; adjust if necessary
    const pairCount = Math.floor(totalCards / 2);
    
    // Generate unique random numbers between 0-99
    const numberPool: number[] = [];
    while (numberPool.length < pairCount) {
      const num = Math.floor(Math.random() * 100);
      if (!numberPool.includes(num)) {
        numberPool.push(num);
      }
    }
    const icons = numberPool.map(n => n.toString());

    // build flat list: each icon twice
    let flat: string[] = [];
    icons.forEach(ic => { flat.push(ic); flat.push(ic); });

    // pad to fill grid if odd total
    if (flat.length < totalCards) flat.push(flat[0]);
    flat = this.shuffle(flat);

    // build grid
    this.grid = [];
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      const row: Card[] = [];
      for (let c = 0; c < cols; c++) {
        row.push({ row: r, col: c, icon: flat[idx++], isMatched: false, isSelected: false });
      }
      this.grid.push(row);
    }

    this.timeLeft = time;
    this.peeksLeft = peeks;
    this.phase = 'preview';
    this.previewCountdown = 10;

    // start preview countdown
    this.previewTimer = setInterval(() => {
      this.previewCountdown--;
      if (this.previewCountdown <= 0) {
        clearInterval(this.previewTimer);
        this.hideAllCards();
        this.phase = 'playing';
        this.initCanvas();
        this.startTimer();
      }
      this.cdr.detectChanges();
    }, 1000);
  }

  hideAllCards() {
    // cards are always "hidden" by CSS; phase change handles visual
  }

  // ── Canvas ─────────────────────────────────────────────────────────────────

  initCanvas() {
    setTimeout(() => {
      if (!this.canvas) return;
      const el = this.canvas.nativeElement;
      el.width = window.innerWidth;
      el.height = window.innerHeight;
      this.ctx = el.getContext('2d')!;
      this.drawLines();
    }, 100);
  }

  drawLines() {
    if (!this.ctx) return;
    const el = this.canvas.nativeElement;
    this.ctx.clearRect(0, 0, el.width, el.height);

    this.permanentLines.forEach(pl => {
      this.ctx.beginPath();
      this.ctx.strokeStyle = pl.color;
      this.ctx.lineWidth = 5;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.setLineDash([]);
      pl.points.forEach((pt, i) => {
        if (i === 0) this.ctx.moveTo(pt.x, pt.y);
        else this.ctx.lineTo(pt.x, pt.y);
      });
      this.ctx.stroke();
    });
  }

  // ── Timer ──────────────────────────────────────────────────────────────────

  startTimer() {
    this.timerInterval = setInterval(() => {
      if (this.timeLeft > 0 && this.phase === 'playing') {
        this.timeLeft--;
        this.cdr.detectChanges();
      } else if (this.timeLeft <= 0 && this.phase === 'playing') {
        this.stopTimer();
        this.phase = 'gameOver';
        this.cdr.detectChanges();
      }
    }, 1000);
  }

  stopTimer() {
    if (this.timerInterval) { clearInterval(this.timerInterval); this.timerInterval = null; }
    if (this.previewTimer) { clearInterval(this.previewTimer); this.previewTimer = null; }
  }

  // ── Card Tap ───────────────────────────────────────────────────────────────

  onCardTap(card: Card) {
    if (this.phase !== 'playing') return;
    if (card.isMatched) return;

    // deselect same card
    if (this.selected && this.selected.row === card.row && this.selected.col === card.col) {
      this.selected.isSelected = false;
      this.selected = null;
      return;
    }

    if (!this.selected) {
      // first selection
      card.isSelected = true;
      this.selected = card;
      return;
    }

    // second selection
    if (card.icon === this.selected.icon) {
      // Try to find path
      const path = this.findPath(this.selected, card);
      if (path) {
        this.handleMatch(this.selected, card, path);
      } else {
        // same icon but no valid path — flash wrong
        this.combo = 0;
        this.attempts++;
        this.updateAccuracy();
        this.flashWrong([this.selected, card]);
      }
    } else {
      // different icon
      this.combo = 0;
      this.attempts++;
      this.updateAccuracy();
      this.flashWrong([this.selected, card]);
    }

    this.selected.isSelected = false;
    this.selected = null;
  }

  flashWrong(cards: Card[]) {
    cards.forEach(c => c.isSelected = true);
    setTimeout(() => {
      cards.forEach(c => c.isSelected = false);
      this.cdr.detectChanges();
    }, 400);
  }

  // ── Match ──────────────────────────────────────────────────────────────────

  handleMatch(c1: Card, c2: Card, pathPoints: { row: number; col: number }[]) {
    c1.isMatched = true;
    c2.isMatched = true;
    c1.isSelected = false;
    c2.isSelected = false;

    this.correctMatches++;
    this.attempts++;
    this.combo++;
    this.updateAccuracy();

    // Score: Base(100) + Combo Bonus + Accuracy Bonus
    const comboBonus = this.combo * 20;
    this.score += 100 + comboBonus;

    const color = MATCH_COLORS[this.colorIndex % MATCH_COLORS.length];
    this.colorIndex++;

    // Reduce to corner waypoints then convert to screen coords
    const waypoints = this.extractWaypoints(pathPoints);
    const screenPath = waypoints.map(p => this.gridToScreen(p.row, p.col));
    const newLine = { points: screenPath, color };
    this.permanentLines.push(newLine);
    this.drawLines();

    this.cdr.detectChanges();

    // Remove the line after a short delay
    setTimeout(() => {
      this.permanentLines = this.permanentLines.filter(pl => pl !== newLine);
      this.drawLines();
      this.cdr.detectChanges();
    }, 500);

    if (this.cards.every(c => c.isMatched)) {
      this.stopTimer();
      this.handleLevelWin();
      setTimeout(() => {
        this.phase = 'levelComplete';
        this.cdr.detectChanges();
      }, 600);
    }
  }

  handleLevelWin() {
    // Final Time Bonus: TimeLeft * 50
    this.timeBonus = this.timeLeft * 50;
    
    // Add accuracy multiplier to final score
    const accuracyMultiplier = this.accuracy / 100;
    this.score = Math.floor((this.score + this.timeBonus) * accuracyMultiplier);

    if (this.level === 5) {
      this.isGameFinished = true;
    } else {
      if (this.level === this.maxUnlockedLevel) {
        this.maxUnlockedLevel++;
      }
    }
    this.saveProgress();
  }

  updateAccuracy() {
    if (this.attempts === 0) {
      this.accuracy = 100;
    } else {
      this.accuracy = Math.floor((this.correctMatches / this.attempts) * 100);
    }
  }

  gridToScreen(row: number, col: number): { x: number; y: number } {
    const MARGIN = 14; // px outside grid edge for border cells
    // For real grid cells use the DOM element directly
    if (row >= 0 && row < this.rows && col >= 0 && col < this.cols) {
      const el = document.querySelector(`.card-item[data-r="${row}"][data-c="${col}"]`);
      if (!el) return { x: 0, y: 0 };
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    // For border cells: extrapolate from nearest real card
    const refRow = Math.max(0, Math.min(row, this.rows - 1));
    const refCol = Math.max(0, Math.min(col, this.cols - 1));
    const el = document.querySelector(`.card-item[data-r="${refRow}"][data-c="${refCol}"]`);
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    let x = r.left + r.width / 2;
    let y = r.top + r.height / 2;
    if (row < 0)          y = r.top    - MARGIN;
    if (row >= this.rows) y = r.bottom  + MARGIN;
    if (col < 0)          x = r.left   - MARGIN;
    if (col >= this.cols) x = r.right   + MARGIN;
    return { x, y };
  }

  // Reduce full BFS path to just start + corners + end for clean line drawing
  extractWaypoints(path: { row: number; col: number }[]): { row: number; col: number }[] {
    if (path.length <= 2) return path;
    const pts = [path[0]];
    for (let i = 1; i < path.length - 1; i++) {
      const drPrev = path[i].row - path[i - 1].row;
      const dcPrev = path[i].col - path[i - 1].col;
      const drNext = path[i + 1].row - path[i].row;
      const dcNext = path[i + 1].col - path[i].col;
      if (drPrev !== drNext || dcPrev !== dcNext) {
        pts.push(path[i]); // direction change = corner waypoint
      }
    }
    pts.push(path[path.length - 1]);
    return pts;
  }

  // ── ONET Pathfinding ───────────────────────────────────────────────────────
  // A valid connection has at most 2 bends and travels through empty (or matched) cells.
  // The grid is extended with a virtual 1-cell border of "empty" cells on all sides
  // to allow paths around the edge.

  findPath(c1: Card, c2: Card): { row: number; col: number }[] | null {
    // Extended grid: real cells are at [1..rows][1..cols]; border at 0 and rows+1/cols+1
    const R = this.rows + 2;
    const C = this.cols + 2;
    const r1 = c1.row + 1, col1 = c1.col + 1;
    const r2 = c2.row + 1, col2 = c2.col + 1;

    // isEmpty: a cell is passable if it's in border OR the real card is matched/same as endpoints
    const isEmpty = (r: number, c: number): boolean => {
      if (r <= 0 || r >= R - 1 || c <= 0 || c >= C - 1) return true; // border
      const card = this.grid[r - 1][c - 1];
      if (card.isMatched) return true;
      // endpoints are "passable" only as start/end
      if ((r === r1 && c === col1) || (r === r2 && c === col2)) return true;
      return false;
    };

    // BFS with state = (row, col, direction, bends)
    // direction: 0=none, 1=up, 2=down, 3=left, 4=right
    type State = { r: number; c: number; dir: number; bends: number; path: { row: number; col: number }[] };
    const visited = new Map<string, number>(); // key -> min bends seen

    const queue: State[] = [{ r: r1, c: col1, dir: 0, bends: 0, path: [{ row: r1 - 1, col: col1 - 1 }] }];

    const dirs = [
      { dr: -1, dc: 0, d: 1 }, // up
      { dr: 1, dc: 0, d: 2 },  // down
      { dr: 0, dc: -1, d: 3 }, // left
      { dr: 0, dc: 1, d: 4 },  // right
    ];

    while (queue.length) {
      const { r, c, dir, bends, path } = queue.shift()!;

      if (r === r2 && c === col2) {
        return path; // found!
      }

      for (const { dr, dc, d } of dirs) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= R || nc < 0 || nc >= C) continue;
        if (!isEmpty(nr, nc) && !(nr === r2 && nc === col2)) continue;

        const newBends = bends + (dir !== 0 && dir !== d ? 1 : 0);
        if (newBends > 3) continue;

        const key = `${nr},${nc},${d},${newBends}`;
        const prevBends = visited.get(key);
        if (prevBends !== undefined && prevBends <= newBends) continue;
        visited.set(key, newBends);

        queue.push({
          r: nr, c: nc, dir: d, bends: newBends,
          path: [...path, { row: nr - 1, col: nc - 1 }]
        });
      }
    }

    return null;
  }

  // ── Peek ──────────────────────────────────────────────────────────────────

  peek() {
    if (this.peeksLeft <= 0 || this.phase !== 'playing' || this.isPeeking) return;
    this.peeksLeft--;
    this.isPeeking = true;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.isPeeking = false;
      this.cdr.detectChanges();
    }, 1500);
  }

  // ── Navigation ─────────────────────────────────────────────────────────────

  nextLevel() {
    if (this.level < 5) {
      this.level++;
      this.startLevel();
    } else {
      this.phase = 'select';
    }
  }

  retry() {
    this.startLevel();
  }

  backToSelect() {
    this.stopTimer();
    this.phase = 'select';
    this.score = 0;
    this.level = 1;
  }

  // ── Utils ──────────────────────────────────────────────────────────────────

  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  trackCard(_: number, card: Card) {
    return `${card.row}-${card.col}`;
  }
}
