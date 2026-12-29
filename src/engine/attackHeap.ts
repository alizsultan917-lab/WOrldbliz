/**
 * Zero-dependency binary Min-Heap for Blitz / OpenFront-style priority-queue
 * territorial expansion waves. Uses parallel typed arrays for cache locality
 * and zero GC pressure even during massive continental wars.
 */
export class AttackMinHeap {
  private cells: Int32Array;
  private priorities: Float32Array;
  private depths: Uint16Array;
  public size = 0;

  constructor(initialCapacity = 256) {
    const cap = Math.max(32, initialCapacity);
    this.cells = new Int32Array(cap);
    this.priorities = new Float32Array(cap);
    this.depths = new Uint16Array(cap);
  }

  private grow(): void {
    const nextCap = this.cells.length * 2;
    const nc = new Int32Array(nextCap);
    const np = new Float32Array(nextCap);
    const nd = new Uint16Array(nextCap);
    nc.set(this.cells);
    np.set(this.priorities);
    nd.set(this.depths);
    this.cells = nc;
    this.priorities = np;
    this.depths = nd;
  }

  public push(cellIdx: number, priority: number, depth: number): void {
    if (this.size >= this.cells.length) this.grow();
    let i = this.size++;
    this.cells[i] = cellIdx;
    this.priorities[i] = priority;
    this.depths[i] = depth > 65535 ? 65535 : depth;

    // Sift up
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.priorities[parent] <= this.priorities[i]) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  public popInto(out: { cell: number; priority: number; depth: number }): boolean {
    if (this.size === 0) return false;
    out.cell = this.cells[0];
    out.priority = this.priorities[0];
    out.depth = this.depths[0];

    const last = --this.size;
    if (last > 0) {
      this.cells[0] = this.cells[last];
      this.priorities[0] = this.priorities[last];
      this.depths[0] = this.depths[last];
      this.siftDown(0);
    }
    return true;
  }

  private siftDown(i: number): void {
    const n = this.size;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < n && this.priorities[left] < this.priorities[smallest]) smallest = left;
      if (right < n && this.priorities[right] < this.priorities[smallest]) smallest = right;
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }

  private swap(a: number, b: number): void {
    const tc = this.cells[a];
    this.cells[a] = this.cells[b];
    this.cells[b] = tc;

    const tp = this.priorities[a];
    this.priorities[a] = this.priorities[b];
    this.priorities[b] = tp;

    const td = this.depths[a];
    this.depths[a] = this.depths[b];
    this.depths[b] = td;
  }

  public clear(): void {
    this.size = 0;
  }
}

/** Fast deterministic spatial hash returning [0, 1) for crisp organic pixel borders. */
export function waveCellNoise(x: number, y: number, waveId: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(waveId, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
