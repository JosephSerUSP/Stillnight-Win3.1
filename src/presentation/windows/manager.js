
export class WindowLayer {
  constructor() {
    this.element = document.createElement("div");
    this.element.id = "window-layer";
  }
  addChild(window) {
    this.element.appendChild(window.overlay);
    this.element.appendChild(window.element);
  }
  removeChild(window) {
    if (!window) return;
    window.overlay?.remove();
    window.element?.remove();
  }
  appendTo(parent) {
    parent.appendChild(this.element);
  }
}

/**
 * @class WindowManager
 */
export class WindowManager {
  constructor() {
    this.stack = [];
    this._previousFocus = null;
  }
  push(window) {
    if (this.stack.length === 0 && typeof document !== 'undefined') {
      this._previousFocus = document.activeElement;
    }
    const index = this.stack.indexOf(window);
    if (index > -1) {
      this.stack.splice(index, 1);
    }
    this.stack.push(window);
    window.open();
    this.updateState();
    this._focusTopWindow();
  }
  pop() {
    if (this.stack.length === 0) return null;
    const window = this.stack.pop();
    window.close();
    this.updateState();
    if (this.stack.length === 0) {
      if (this._previousFocus && typeof this._previousFocus.focus === 'function' && this._previousFocus.isConnected) {
        this._previousFocus.focus();
      }
      this._previousFocus = null;
    } else {
      this._focusTopWindow();
    }
    return window;
  }
  close(window) {
    const index = this.stack.indexOf(window);
    if (index === -1) return;
    if (index === this.stack.length - 1) {
      this.pop();
    } else {
      this.stack.splice(index, 1);
      window.close();
      this.updateState();
    }
  }
  _getFocusable(win) {
    if (!win?.element) return [];
    const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(win.element.querySelectorAll(selector)).filter(el => el.offsetParent !== null);
  }
  _focusTopWindow() {
    if (this.stack.length === 0 || typeof document === 'undefined') return;
    const top = this.stack[this.stack.length - 1];
    if (top.element.contains(document.activeElement)) return;
    const focusable = this._getFocusable(top);
    if (focusable.length > 0) focusable[0].focus();
  }
  handleInput(e) {
      if (this.stack.length === 0) return false;
      const topWindow = this.stack[this.stack.length - 1];
      if (e.key === "Escape") {
          topWindow.onEscape();
          return true;
      }
      if (e.key === "Tab") {
          const focusable = this._getFocusable(topWindow);
          if (focusable.length === 0) return true;
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          const active = typeof document !== 'undefined' ? document.activeElement : null;
          if (e.shiftKey) {
              if (!topWindow.element.contains(active) || active === first) {
                  last.focus();
                  return true;
              }
          } else {
              if (!topWindow.element.contains(active) || active === last) {
                  first.focus();
                  return true;
              }
          }
          return false;
      }
      if (typeof topWindow.onKeyDown === 'function' && topWindow.onKeyDown(e)) {
          return true;
      }
      return false;
  }
  updateState() {
    this.stack.forEach((win, index) => {
      const isTop = index === this.stack.length - 1;
      win.element.style.zIndex = 10 + index * 10;
      win.overlay.style.zIndex = 10 + index * 10;
      if (isTop) {
        win.overlay.classList.remove("window--dimmed");
        win.element.classList.remove("window--dimmed");
      } else {
        win.overlay.classList.add("window--dimmed");
        win.element.classList.add("window--dimmed");
      }
    });
  }
}
