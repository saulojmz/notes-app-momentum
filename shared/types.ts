export type PinStatus = 'ready' | 'pending' | 'failed';

export interface Board {
  id: string;
  name: string;
  /** Folder name inside the library, derived from the name. */
  folder: string;
  createdAt: string;
  updatedAt: string;
}

export interface Pin {
  id: string;
  boardId: string;
  /** Path relative to the library root, null until the image is saved. */
  file: string | null;
  /** Relative path of a JPEG thumbnail, when one could be made. */
  thumb: string | null;
  width: number;
  height: number;
  title: string;
  sourceUrl: string | null;
  sourceDomain: string | null;
  addedAt: string;
  status: PinStatus;
  error?: string;
  hash?: string;
  bytes?: number;
  mime?: string;
}

export interface LibraryIndex {
  version: 1;
  boards: Board[];
  pins: Pin[];
}

export interface Settings {
  libraryPath: string;
  /** Whether the global screenshot shortcut is registered. Default on. */
  captureHotkey?: boolean;
  /** Board the last screenshot went to, used when no board is open. */
  captureBoardId?: string;
}

export interface CaptureSettings {
  enabled: boolean;
  accelerator: string;
  /** False when another app holds the shortcut. */
  registered: boolean;
}

export interface LibraryState {
  settings: Settings;
  boards: Board[];
  pins: Pin[];
}

/** Everything an import route produces: one of these per image. */
export type IngestInput =
  | { kind: 'url'; url: string; sourceUrl?: string; title?: string }
  | { kind: 'path'; path: string }
  | { kind: 'bytes'; data: Uint8Array; mime: string; name?: string; sourceUrl?: string; title?: string };

export interface IngestRequest {
  boardId: string;
  items: IngestInput[];
}

export interface IngestSummary {
  queued: number;
  duplicates: number;
}

/** The JSON the bookmarklet puts on the clipboard. */
export interface ClipboardPayload {
  stash: 1;
  source: string;
  title: string;
  items: { url: string; sourceUrl?: string; title?: string }[];
}

export type MenuAction = 'new-board' | 'import' | 'search';

export interface UpdateStatus {
  state: 'idle' | 'unavailable' | 'checking' | 'up-to-date' | 'downloading' | 'ready' | 'error';
  /** Version running now. */
  current: string;
  /** Version being downloaded or ready to install. */
  version?: string;
  percent?: number;
  reason?: string;
  checkedAt?: number;
}

export type LibraryEvent =
  | { type: 'pin'; pin: Pin }
  | { type: 'pin-removed'; id: string }
  | { type: 'boards'; boards: Board[] }
  | { type: 'reload' }
  | { type: 'notice'; text: string }
  | { type: 'open-board'; id: string };

export interface StashApi {
  platform: string;
  getState: () => Promise<LibraryState>;
  onEvent: (cb: (e: LibraryEvent) => void) => () => void;
  onMenu: (cb: (action: MenuAction) => void) => () => void;
  onUpdate: (cb: (status: UpdateStatus) => void) => () => void;
  updateStatus: () => Promise<UpdateStatus>;
  checkForUpdates: () => Promise<UpdateStatus>;
  installUpdate: () => Promise<void>;

  createBoard: (name: string) => Promise<Board>;
  renameBoard: (id: string, name: string) => Promise<Board>;
  deleteBoard: (id: string) => Promise<void>;

  ingest: (req: IngestRequest) => Promise<IngestSummary>;
  retryPins: (ids: string[]) => Promise<void>;
  deletePins: (ids: string[]) => Promise<void>;
  restorePins: (ids: string[]) => Promise<Pin[]>;
  movePins: (ids: string[], boardId: string) => Promise<void>;
  updatePin: (id: string, patch: Partial<Pick<Pin, 'title' | 'width' | 'height'>>) => Promise<void>;

  pickFolder: () => Promise<string | null>;
  pickImages: () => Promise<string[]>;
  revealPath: (relativePath: string) => Promise<void>;
  revealLibrary: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  readClipboardText: () => Promise<string>;
  copyImage: (id: string) => Promise<boolean>;
  copyText: (text: string) => Promise<void>;
  chooseLibrary: () => Promise<Settings | null>;
  setActiveBoard: (id: string | null) => void;
  captureSettings: () => Promise<CaptureSettings>;
  setCaptureEnabled: (enabled: boolean) => Promise<CaptureSettings>;
  captureNow: () => Promise<void>;
}
