export type VirtualKeyboardLayout = 'letters' | 'numbers' | 'hardcode' | 'war' | 'nick';

export interface VirtualKeyboardCallbacks {
  onChar: (ch: string) => void;
  onBackspace: () => void;
  onSpace: () => void;
  onEnter: () => void;
  onToggleSplit?: (split: boolean) => void;
}

interface KeyDef {
  label: string;
  code: string;
  action: 'char' | 'backspace' | 'space' | 'enter';
  wide?: 'sm' | 'md' | 'lg' | 'xl';
  splitSide?: 'left' | 'right';
}

const ROW_NUMS: KeyDef[] = [
  { label: '1', code: '1', action: 'char', splitSide: 'left' },
  { label: '2', code: '2', action: 'char', splitSide: 'left' },
  { label: '3', code: '3', action: 'char', splitSide: 'left' },
  { label: '4', code: '4', action: 'char', splitSide: 'left' },
  { label: '5', code: '5', action: 'char', splitSide: 'left' },
  { label: '6', code: '6', action: 'char', splitSide: 'right' },
  { label: '7', code: '7', action: 'char', splitSide: 'right' },
  { label: '8', code: '8', action: 'char', splitSide: 'right' },
  { label: '9', code: '9', action: 'char', splitSide: 'right' },
  { label: '0', code: '0', action: 'char', splitSide: 'right' },
];

const ROW_QWERTY_1: KeyDef[] = [
  { label: 'Q', code: 'q', action: 'char', splitSide: 'left' },
  { label: 'W', code: 'w', action: 'char', splitSide: 'left' },
  { label: 'E', code: 'e', action: 'char', splitSide: 'left' },
  { label: 'R', code: 'r', action: 'char', splitSide: 'left' },
  { label: 'T', code: 't', action: 'char', splitSide: 'left' },
  { label: 'Y', code: 'y', action: 'char', splitSide: 'right' },
  { label: 'U', code: 'u', action: 'char', splitSide: 'right' },
  { label: 'I', code: 'i', action: 'char', splitSide: 'right' },
  { label: 'O', code: 'o', action: 'char', splitSide: 'right' },
  { label: 'P', code: 'p', action: 'char', splitSide: 'right' },
];

const ROW_QWERTY_2: KeyDef[] = [
  { label: 'A', code: 'a', action: 'char', splitSide: 'left' },
  { label: 'S', code: 's', action: 'char', splitSide: 'left' },
  { label: 'D', code: 'd', action: 'char', splitSide: 'left' },
  { label: 'F', code: 'f', action: 'char', splitSide: 'left' },
  { label: 'G', code: 'g', action: 'char', splitSide: 'left' },
  { label: 'H', code: 'h', action: 'char', splitSide: 'right' },
  { label: 'J', code: 'j', action: 'char', splitSide: 'right' },
  { label: 'K', code: 'k', action: 'char', splitSide: 'right' },
  { label: 'L', code: 'l', action: 'char', splitSide: 'right' },
];

const ROW_QWERTY_3: KeyDef[] = [
  { label: 'Z', code: 'z', action: 'char', splitSide: 'left' },
  { label: 'X', code: 'x', action: 'char', splitSide: 'left' },
  { label: 'C', code: 'c', action: 'char', splitSide: 'left' },
  { label: 'V', code: 'v', action: 'char', splitSide: 'left' },
  { label: 'B', code: 'b', action: 'char', splitSide: 'right' },
  { label: 'N', code: 'n', action: 'char', splitSide: 'right' },
  { label: 'M', code: 'm', action: 'char', splitSide: 'right' },
];

export class VirtualKeyboard {
  private container: HTMLElement;
  private callbacks: VirtualKeyboardCallbacks;
  private currentLayout: VirtualKeyboardLayout = 'letters';
  private splitEnabled = false;
  private visible = false;
  private keyElements = new Map<string, HTMLButtonElement>();
  private flashTimers = new Map<string, number>();

  constructor(container: HTMLElement, callbacks: VirtualKeyboardCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.render();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.container.classList.toggle('hidden', !visible);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setSplit(split: boolean): void {
    if (this.splitEnabled === split) return;
    this.splitEnabled = split;
    this.container.classList.toggle('vk-split', split);
    this.render();
  }

  public setLayout(layout: VirtualKeyboardLayout): void {
    if (this.currentLayout === layout && this.keyElements.size > 0) return;
    this.currentLayout = layout;
    this.render();
  }

  public flashKey(code: string, kind: 'hit' | 'miss'): void {
    const btn = this.keyElements.get(code.toLowerCase());
    if (!btn) return;
    const prev = this.flashTimers.get(code.toLowerCase());
    if (prev !== undefined) {
      window.clearTimeout(prev);
    }
    btn.classList.remove('vk-hit', 'vk-miss');
    // Force reflow so rapid consecutive hits replay cleanly
    void btn.offsetWidth;
    btn.classList.add(kind === 'hit' ? 'vk-hit' : 'vk-miss');
    const timer = window.setTimeout(() => {
      btn.classList.remove('vk-hit', 'vk-miss');
      this.flashTimers.delete(code.toLowerCase());
    }, 220);
    this.flashTimers.set(code.toLowerCase(), timer);
  }

  private buildRows(): KeyDef[][] {
    switch (this.currentLayout) {
      case 'numbers':
        return [ROW_NUMS.slice(0, 5), ROW_NUMS.slice(5, 10)];
      case 'letters':
        return [ROW_QWERTY_1, ROW_QWERTY_2, ROW_QWERTY_3];
      case 'hardcode':
        return [ROW_NUMS, ROW_QWERTY_1, ROW_QWERTY_2, ROW_QWERTY_3];
      case 'war':
        return [
          ROW_NUMS,
          ROW_QWERTY_1,
          ROW_QWERTY_2,
          [
            ...ROW_QWERTY_3,
            { label: '⌫', code: 'backspace', action: 'backspace', wide: 'md', splitSide: 'right' },
          ],
          [
            { label: 'SPACE', code: ' ', action: 'space', wide: 'xl', splitSide: 'left' },
            { label: 'ATTACK ↵', code: 'enter', action: 'enter', wide: 'lg', splitSide: 'right' },
          ],
        ];
      case 'nick':
        return [
          ROW_NUMS,
          ROW_QWERTY_1,
          ROW_QWERTY_2,
          [
            ...ROW_QWERTY_3,
            { label: '⌫', code: 'backspace', action: 'backspace', wide: 'md', splitSide: 'right' },
          ],
          [
            { label: 'SAVE SCORE ↵', code: 'enter', action: 'enter', wide: 'xl', splitSide: 'right' },
          ],
        ];
    }
  }

  private render(): void {
    this.keyElements.clear();
    this.container.innerHTML = '';
    this.container.dataset.layout = this.currentLayout;
    this.container.classList.toggle('vk-split', this.splitEnabled);

    const toolbar = document.createElement('div');
    toolbar.className = 'vk-toolbar';

    const hint = document.createElement('span');
    hint.className = 'vk-hint';
    if (this.currentLayout === 'numbers') {
      hint.textContent = 'MODE: NUMBERS · TAP NUMBER TO MOVE';
    } else if (this.currentLayout === 'hardcode') {
      hint.textContent = 'MODE: HARDCORE · LETTERS + NUMBERS';
    } else if (this.currentLayout === 'war') {
      hint.textContent = 'WAR ROOM · TYPE SNAKE WORDS & PRESS ATTACK';
    } else if (this.currentLayout === 'nick') {
      hint.textContent = 'ENTER UP TO 8-CHAR NICKNAME & TAP SAVE';
    } else {
      hint.textContent = 'MODE: LETTERS · TAP ADJACENT TILE KEY';
    }

    const splitBtn = document.createElement('button');
    splitBtn.type = 'button';
    splitBtn.className = 'vk-tool-btn' + (this.splitEnabled ? ' active' : '');
    splitBtn.textContent = this.splitEnabled ? 'SPLIT: ON' : 'SPLIT: OFF';
    splitBtn.title = 'Toggle ergonomic split-thumb keyboard for 10" landscape tablets';
    splitBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.splitEnabled = !this.splitEnabled;
      this.callbacks.onToggleSplit?.(this.splitEnabled);
      this.render();
    });

    toolbar.appendChild(hint);
    toolbar.appendChild(splitBtn);
    this.container.appendChild(toolbar);

    const rowsWrap = document.createElement('div');
    rowsWrap.className = 'vk-rows';

    const rows = this.buildRows();
    for (const row of rows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'vk-row';

      let insertedSplitGap = false;
      for (const def of row) {
        if (this.splitEnabled && !insertedSplitGap && def.splitSide === 'right' && row.some((k) => k.splitSide === 'left')) {
          const gap = document.createElement('div');
          gap.className = 'vk-split-gap';
          rowEl.appendChild(gap);
          insertedSplitGap = true;
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vk-key';
        if (def.wide) btn.classList.add(`vk-wide-${def.wide}`);
        if (def.action === 'enter') btn.classList.add('vk-key-enter');
        if (def.action === 'backspace') btn.classList.add('vk-key-back');
        if (def.action === 'space') btn.classList.add('vk-key-space');
        if (this.currentLayout === 'numbers') btn.classList.add('vk-key-numpad');
        btn.dataset.code = def.code;
        if (def.code === '0') {
          btn.classList.add('vk-key-zero');
          const zeroSpan = document.createElement('span');
          zeroSpan.className = 'slashed-zero';
          zeroSpan.textContent = def.label;
          btn.appendChild(zeroSpan);
        } else {
          btn.textContent = def.label;
        }
        btn.setAttribute('aria-label', def.label);

        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          btn.classList.add('vk-pressed');
          if (def.action === 'char') {
            this.callbacks.onChar(def.code);
          } else if (def.action === 'backspace') {
            this.callbacks.onBackspace();
          } else if (def.action === 'space') {
            this.callbacks.onSpace();
          } else if (def.action === 'enter') {
            this.callbacks.onEnter();
          }
        });

        const release = () => btn.classList.remove('vk-pressed');
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
        btn.addEventListener('pointerleave', release);

        this.keyElements.set(def.code, btn);
        rowEl.appendChild(btn);
      }
      rowsWrap.appendChild(rowEl);
    }

    this.container.appendChild(rowsWrap);
  }
}
