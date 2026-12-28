import type * as THREE from 'three';

export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';

/** Written by the fire system once per frame, read by everyone. */
export interface FireState {
  /** Mean 1.0, breathing roughly 0.75–1.25. Multiplies every fire-driven light. */
  intensity: number;
  /** Linear-space tint, mean luminance ~1. */
  color: THREE.Color;
  /** World position of the apparent light centre; wanders by a few cm. */
  position: THREE.Vector3;
  /** User control 0..1.5: how big the fire is stoked. Default 1. */
  stoke: number;
}

export interface Ctx {
  renderer: THREE.WebGLRenderer;
  roomScene: THREE.Scene;
  overlayScene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  fire: FireState;
  /** PMREM environment captured from the lit room; null until the room is ready. */
  envMap: THREE.Texture | null;
  quality: QualityTier;
  reducedMotion: boolean;
  /** Seconds since start; clamped dt lives in update(). */
  time: number;
  viewport: { width: number; height: number; dpr: number };
}

export interface System {
  update(dt: number): void;
  setQuality?(q: QualityTier): void;
  resize?(): void;
  dispose(): void;
}

/* ---------- room ---------- */
export interface Room extends System {
  /** Resolves when GLB + lightmaps are decoded, uploaded and added to roomScene. */
  ready: Promise<void>;
  /** 0..1 loading progress. */
  onProgress(cb: (p: number) => void): void;
  /** World positions of lit candle wicks and lamp flame (consumed by fire/ambience). */
  candleWicks: THREE.Vector3[];
  /** World position of the tea surface, for steam. */
  teaPosition: THREE.Vector3;
}

/* ---------- fire ---------- */
export interface Fire extends System {
  ready: Promise<void>;
  /** Adds small flames at these wicks (safe to call after room is ready). */
  setCandles(wicks: THREE.Vector3[]): void;
  /** Call once the camera is final for the frame. Doing this inside the main pass would make tile-based GPUs store and reload the whole MSAA target. */
  prepass(): void;
  /** Burst of sparks + brief flare, e.g. when the user clicks the fire. */
  poke(): void;
  /** Object used for raycast hit testing of the hearth. */
  hitTarget: THREE.Object3D;
}

/* ---------- library ---------- */
export type BookKind = 'pdf' | 'text';

export interface BookRecord {
  id: string;
  kind: BookKind;
  title: string;
  author: string;
  pageCount: number;
  /** Page width / height. */
  aspect: number;
  addedAt: number;
  lastOpenedAt: number | null;
  /** Last viewed page index (0 = cover). */
  lastPage: number;
  /** ~1024px-tall front cover image (page 0, or a generated cover). */
  cover: Blob;
  /** Binding cloth/leather colour derived from the cover, sRGB hex. */
  accent: string;
  /** Legible foil/ink colour for lettering on `accent`, sRGB hex. */
  ink: string;
  /** Bookmarked page indices. */
  bookmarks: number[];
  starter?: boolean;
}

export interface TocEntry { title: string; page: number; depth: number; }

/** Page 0 is ALWAYS the front cover image. Pages 1..pageCount-1 are interior: odd = right-hand (recto), even = left-hand (verso). */
export interface BookSource {
  record: BookRecord;
  pageCount: number;
  aspect: number;
  /** Renders on white; the reader multiplies it onto paper. Cancels via signal (reject with AbortError). */
  renderPage(index: number, pxHeight: number, signal?: AbortSignal): Promise<ImageBitmap>;
  toc(): Promise<TocEntry[]>;
  /** Plain text of a page, for search; '' if none. */
  pageText(index: number): Promise<string>;
  dispose(): void;
}

export interface ImportProgress { stage: 'reading' | 'cover' | 'saving' | 'done'; ratio: number; fileName: string; }

export interface Library {
  init(): Promise<void>;
  list(): BookRecord[];
  /** False when storage is unavailable and books live only for this session. */
  persistent: boolean;
  importFile(file: File, onProgress?: (p: ImportProgress) => void): Promise<BookRecord>;
  open(id: string): Promise<BookSource>;
  update(id: string, patch: Partial<Pick<BookRecord, 'title' | 'author' | 'lastPage' | 'lastOpenedAt' | 'bookmarks'>>): Promise<void>;
  remove(id: string): Promise<void>;
  onChange(cb: (books: BookRecord[]) => void): () => void;
}

/* ---------- physical book dimensions, shared by shelf + reader so the hand-off is seamless ---------- */
export interface BookDims { width: number; height: number; thickness: number; }

/** World pose of a closed book. Local axes: origin = book centre, +Z = out of the front cover, +Y = up, spine on −X. */
export interface BookPose { position: THREE.Vector3; quaternion: THREE.Quaternion; dims: BookDims; }

/* ---------- shelf ---------- */
export interface Shelf extends System {
  setBooks(books: BookRecord[]): Promise<void>;
  /** NDC pointer; returns hovered book id or null and animates the hover state. */
  pointer(ndc: THREE.Vector2 | null): string | null;
  /** Keyboard focus. */
  focusBook(id: string | null): void;
  /** Id currently hovered/focused. */
  active: string | null;
  /** Hides the shelf copy and returns its current pose, for the reader to take over. */
  take(id: string): BookPose | null;
  /** Pose the reader should fly back to (slot), without showing the shelf copy. */
  slotPose(id: string): BookPose | null;
  /** Shows the shelf copy again after the reader finished flying it back. */
  put(id: string): void;
  /** Newly imported book drops/slides in with a flourish. */
  celebrate(id: string): void;
  /** Projects the top-centre of a book to CSS px, for DOM labels. */
  labelAnchor(id: string): { x: number; y: number } | null;
}

/* ---------- reader ---------- */
export interface ReaderState {
  /** 'closed' = nothing shown. */
  phase: 'closed' | 'flying-in' | 'opening' | 'reading' | 'closing' | 'flying-out';
  /** Visible interior pages; null for endpaper/none. */
  left: number | null;
  right: number | null;
  pageCount: number;
  zoom: number;
  /** 0..1 — how much the room should be blurred/dimmed. */
  focus: number;
}

export interface Reader extends System {
  open(source: BookSource, from: BookPose, startPage?: number): Promise<void>;
  /** Closes the book and flies it to `to`; resolves when it can be swapped for the shelf copy. */
  close(to: BookPose): Promise<void>;
  next(): void;
  prev(): void;
  /** Riffles several pages when far. */
  goTo(page: number): void;
  setZoom(z: number, ndc?: THREE.Vector2): void;
  /** Returns false when the page was already at that end and did not scroll. */
  pan(dxPx: number, dyPx: number): boolean;
  /**
   * Moves an enlarged page with the bare cursor. The remaining page is spread over the remaining distance to the window
   * edge, so every edge stays reachable and nothing jumps after a zoom, a page turn or a keyboard scroll.
   */
  glide(from: THREE.Vector2, to: THREE.Vector2): void;
  /** One page at a time, scaled up for comfortable reading; remembered for the next book. */
  setLargeText(on: boolean): void;
  /** Pointer events in NDC; return true when the reader consumed it (e.g. dragging a page corner). */
  pointerDown(ndc: THREE.Vector2): boolean;
  pointerMove(ndc: THREE.Vector2): boolean;
  pointerUp(ndc: THREE.Vector2): boolean;
  /** The gesture turned into something else (pinch, system swipe): let go without turning. */
  pointerCancel(): void;
  /** Suggested CSS cursor for the current pointer position. */
  cursor: string;
  setBookmarks(pages: number[]): void;
  /** Paper tone 0 = bright white, 1 = warm candlelit sepia. */
  setPaperWarmth(v: number): void;
  state: Readonly<ReaderState>;
  onState(cb: (s: ReaderState) => void): () => void;
  /** 'lift' when a page starts to move, 'turn' when it lands, 'open' / 'close' / 'slide'. */
  onSound(cb: (e: 'lift' | 'turn' | 'open' | 'close' | 'slide', strength: number) => void): () => void;
}

/* ---------- ambience ---------- */
export interface Ambience extends System {
  /** Call once room.ready. */
  attach(room: Room): void;
}

export interface AudioSystem {
  /** Must be called from a user gesture. */
  unlock(): Promise<void>;
  setVolume(channel: 'master' | 'fire' | 'wind' | 'music', v: number): void;
  setMuted(m: boolean): void;
  /** Called per frame with fire state for crackle correlation. */
  update(dt: number, fire: FireState, focus: number): void;
  play(e: 'lift' | 'turn' | 'open' | 'close' | 'slide' | 'poke' | 'hover' | 'thud', strength?: number): void;
  dispose(): void;
}

/* ---------- post ---------- */
export interface Pipeline {
  /** `capped`: the app is deliberately running below the display rate, so frame pacing says nothing about GPU speed. */
  render(dt: number, capped?: boolean): void;
  resize(): void;
  setQuality(q: QualityTier): void;
  /** 0 = room sharp; 1 = reading: room blurred + gently dimmed, overlay sharp. */
  setFocus(v: number): void;
  /** 0..1 fade from black (loading reveal). */
  setReveal(v: number): void;
  stats: { fps: number };
  dispose(): void;
}

/* ---------- ui ---------- */
export type ViewName = 'home' | 'shelf' | 'reading';

export interface Settings {
  muted: boolean;
  volume: number;
  fire: number;
  wind: number;
  music: number;
  stoke: number;
  paperWarmth: number;
  largeText: boolean;
  /** Reading with nothing on screen but the button that brings the controls back. */
  hideControls: boolean;
  quality: QualityTier | 'auto';
  reducedMotion: boolean;
}

export interface UIActions {
  enter(): void;
  goto(view: 'home' | 'shelf'): void;
  importFiles(files: File[]): void;
  openBook(id: string): void;
  closeBook(): void;
  removeBook(id: string): void;
  renameBook(id: string, title: string, author: string): void;
  next(): void;
  prev(): void;
  /** Scrolls an enlarged page by most of a screen, or turns when there is nothing left to scroll. */
  advance(direction: 1 | -1): void;
  goToPage(page: number): void;
  setZoom(z: number): void;
  toggleBookmark(page: number): void;
  search(query: string): Promise<{ page: number; snippet: string }[]>;
  hoverBook(id: string | null): void;
  setting<K extends keyof Settings>(key: K, value: Settings[K]): void;
}

export interface UI {
  setLoading(progress: number, label?: string): void;
  /** Loading finished; UI shows the "enter" affordance (needed for audio unlock). */
  setReady(): void;
  setView(v: ViewName): void;
  setBooks(books: BookRecord[], persistent: boolean): void;
  /** Label floating by a hovered shelf book. */
  /** `half`: half the book's width on screen, so the label can step aside when there is no room above. */
  setHover(book: BookRecord | null, anchor: { x: number; y: number; half?: number } | null): void;
  setReader(state: ReaderState, book: BookRecord | null): void;
  setToc(toc: TocEntry[]): void;
  setSettings(s: Settings): void;
  setImport(p: ImportProgress | null): void;
  toast(message: string, kind?: 'info' | 'error'): void;
  /** True while pointer is over a UI panel or a dialog/input has focus (app ignores 3D input). */
  capturing: boolean;
  dispose(): void;
}
