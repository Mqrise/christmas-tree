// 阶段状态机：每个阶段声明 duration / next / enter / update / exit，可被手动跳转打断
export class Timeline {
  constructor() {
    this.states = new Map();
    this.current = null;
    this.currentName = '';
    this.t = 0;
    this.time = 0;
    this.ctx = null;
  }

  add(name, def) {
    this.states.set(name, def);
    return this;
  }

  go(name, ctx) {
    const next = this.states.get(name);
    if (!next) throw new Error(`未知阶段: ${name}`);
    const context = ctx || this.ctx || {};
    if (this.current && this.current.exit) this.current.exit(context);
    this.current = next;
    this.currentName = name;
    this.ctx = context;
    this.t = 0;
    if (next.enter) next.enter(context);
  }

  update(dt, ctx) {
    if (!this.current) return;
    const context = ctx || this.ctx || {};
    this.time += dt;
    this.t += dt;
    if (this.current.update) this.current.update(this.t, dt, context);
    const dur = this.current.duration;
    if (typeof dur === 'number' && this.t >= dur && this.current.next) {
      const nextName = typeof this.current.next === 'function' ? this.current.next(context) : this.current.next;
      this.go(nextName, context);
    }
  }
}
