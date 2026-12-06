

export class F64 {
  data: Float64Array;
  n = 0;
  constructor(cap = 256) { this.data = new Float64Array(cap); }
  reserve(extra: number): void {
    const need = this.n + extra;
    if (need <= this.data.length) return;
    let cap = this.data.length || 16;
    while (cap < need) cap *= 2;
    const d = new Float64Array(cap);
    d.set(this.data.subarray(0, this.n));
    this.data = d;
  }
  push(v: number): void { if (this.n >= this.data.length) this.reserve(1); this.data[this.n++] = v; }
  push2(a: number, b: number): void {
    if (this.n + 2 > this.data.length) this.reserve(2);
    this.data[this.n] = a; this.data[this.n + 1] = b; this.n += 2;
  }
  clear(): void { this.n = 0; }
  snapshot(): Float64Array { return this.data.slice(0, this.n); }
  view(): Float64Array { return this.data.subarray(0, this.n); }
}
