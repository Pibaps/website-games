export class InputEngine {
  public mouse = {
    x: typeof window !== 'undefined' ? window.innerWidth / 2 : 400,
    y: typeof window !== 'undefined' ? window.innerHeight / 2 : 300,
    isDown: false,
    justPressed: false,
  };

  private keysDown = new Set<string>();
  private keysJustPressed = new Set<string>();
  private keyPressCallbacks: Array<(key: string) => void> = [];

  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor() {
    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseDown = this.onMouseDown.bind(this);
    this.boundMouseUp = this.onMouseUp.bind(this);
    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundKeyUp = this.onKeyUp.bind(this);

    window.addEventListener('mousemove', this.boundMouseMove, { passive: true });
    window.addEventListener('mousedown', this.boundMouseDown, true);
    window.addEventListener('mouseup', this.boundMouseUp, true);
    window.addEventListener('keydown', this.boundKeyDown, true);
    window.addEventListener('keyup', this.boundKeyUp, true);
  }

  public isKeyDown(key: string): boolean {
    if (!key) return false;
    return this.keysDown.has(key) || this.keysDown.has(key.toLowerCase());
  }

  public wasKeyJustPressed(key: string): boolean {
    if (!key) return false;
    return this.keysJustPressed.has(key) || this.keysJustPressed.has(key.toLowerCase());
  }

  public onKeyPress(callback: (key: string) => void): void {
    if (typeof callback === 'function') {
      this.keyPressCallbacks.push(callback);
    }
  }

  public endFrame(): void {
    this.mouse.justPressed = false;
    this.keysJustPressed.clear();
  }

  private isInternalUI(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('[data-webarcade-ui="true"]'));
  }

  private onMouseMove(e: MouseEvent): void {
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
  }

  private onMouseDown(e: MouseEvent): void {
    if (e.button !== 0) return;
    if (this.isInternalUI(e.target)) return;
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
    this.mouse.isDown = true;
    this.mouse.justPressed = true;
  }

  private onMouseUp(e: MouseEvent): void {
    if (e.button !== 0) return;
    this.mouse.isDown = false;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.isInternalUI(e.target)) return;
    const code = e.code;
    const key = e.key;
    const lowerKey = key.toLowerCase();

    if (!this.keysDown.has(code)) {
      this.keysJustPressed.add(code);
    }
    if (!this.keysDown.has(key)) {
      this.keysJustPressed.add(key);
      this.keysJustPressed.add(lowerKey);
    }

    this.keysDown.add(code);
    this.keysDown.add(key);
    this.keysDown.add(lowerKey);

    if (key === ' ') {
      if (!this.keysDown.has('Space')) this.keysJustPressed.add('Space');
      this.keysDown.add('Space');
    }

    for (const cb of this.keyPressCallbacks) {
      try {
        cb(key);
      } catch {
        // Ignore user script callback error
      }
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keysDown.delete(e.code);
    this.keysDown.delete(e.key);
    this.keysDown.delete(e.key.toLowerCase());
    if (e.key === ' ') {
      this.keysDown.delete('Space');
    }
  }

  public dispose(): void {
    window.removeEventListener('mousemove', this.boundMouseMove);
    window.removeEventListener('mousedown', this.boundMouseDown, true);
    window.removeEventListener('mouseup', this.boundMouseUp, true);
    window.removeEventListener('keydown', this.boundKeyDown, true);
    window.removeEventListener('keyup', this.boundKeyUp, true);
    this.keysDown.clear();
    this.keysJustPressed.clear();
    this.keyPressCallbacks = [];
  }
}
