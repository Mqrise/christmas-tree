// 交互输入：拖动环绕 + 轻触判定（位移小于阈值才算点击，避免旋转误触）
export class InputController {
  constructor(element, { onTap } = {}) {
    this.el = element;
    this.onTap = onTap || (() => {});
    this.theta = 0; // 用户水平偏移（弧度）
    this.phi = 0; // 用户俯仰偏移（弧度）
    this.targetTheta = 0;
    this.targetPhi = 0;
    this.dragging = false;
    this._pointerId = null;
    this._downX = 0;
    this._downY = 0;
    this._lastX = 0;
    this._lastY = 0;
    this._downTime = 0;
    this._moved = 0;
    this.enabled = true;

    element.addEventListener('pointerdown', this._onDown, { passive: true });
    element.addEventListener('pointermove', this._onMove, { passive: false });
    element.addEventListener('pointerup', this._onUp, { passive: true });
    element.addEventListener('pointercancel', this._onCancel, { passive: true });
  }

  _onDown = (e) => {
    if (!this.enabled) return;
    if (this._pointerId !== null) return;
    this._pointerId = e.pointerId;
    this.dragging = true;
    this._downX = this._lastX = e.clientX;
    this._downY = this._lastY = e.clientY;
    this._downTime = performance.now();
    this._moved = 0;
  };

  _onMove = (e) => {
    if (!this.dragging || e.pointerId !== this._pointerId) return;
    const dx = e.clientX - this._lastX;
    const dy = e.clientY - this._lastY;
    this._lastX = e.clientX;
    this._lastY = e.clientY;
    this._moved += Math.abs(dx) + Math.abs(dy);
    this.targetTheta -= dx * 0.0048;
    this.targetPhi -= dy * 0.0032;
    this.targetTheta = Math.max(-1.25, Math.min(1.25, this.targetTheta));
    this.targetPhi = Math.max(-0.35, Math.min(0.55, this.targetPhi));
    if (this._moved > 6) e.preventDefault();
  };

  _onUp = (e) => {
    if (e.pointerId !== this._pointerId) return;
    const dt = performance.now() - this._downTime;
    const isTap = this._moved < 10 && dt < 420;
    this.dragging = false;
    this._pointerId = null;
    if (isTap) this.onTap(e.clientX, e.clientY);
  };

  _onCancel = (e) => {
    if (e.pointerId !== this._pointerId) return;
    this.dragging = false;
    this._pointerId = null;
  };

  update(dt) {
    const k = 1 - Math.exp(-8 * dt);
    this.theta += (this.targetTheta - this.theta) * k;
    this.phi += (this.targetPhi - this.phi) * k;
  }

  reset() {
    this.targetTheta = 0;
    this.targetPhi = 0;
    this.theta = 0;
    this.phi = 0;
  }
}
