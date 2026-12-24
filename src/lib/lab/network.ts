import { closestOnSegment, haversine, lerp, type LngLat } from "../geo/coords";

/** Two lines that pass this close to each other are taken as connected: a kerb, a platform, a crossing. */
const JOIN_M = 12;

type Edge = { to: number; metres: number };
export type Snap = { a: number; b: number; f: number; point: LngLat; distance: number };

/** A path along the network, as a line and its length. */
export type Path = { line: LngLat[]; metres: number };

/**
 * The streets, paths and rails of a corridor as a graph. Vertices that lie on the same spot become one node, so lines meet
 * where they share a crossing.
 */
export class Network {
  private nodes: LngLat[] = [];
  private edges: Edge[][] = [];
  private segments: [number, number][] = [];

  constructor(lines: readonly (readonly LngLat[])[]) {
    const byPlace = new Map<string, number>();
    const node = (p: LngLat) => {
      const key = `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
      const known = byPlace.get(key);
      if (known !== undefined) return known;
      byPlace.set(key, this.nodes.length);
      this.nodes.push(p);
      this.edges.push([]);
      return this.nodes.length - 1;
    };
    const seen = new Set<string>();
    const connect = (a: number, b: number, segment: boolean) => {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (a === b || seen.has(key)) return;
      seen.add(key);
      const metres = haversine(this.nodes[a]!, this.nodes[b]!);
      this.edges[a]!.push({ to: b, metres });
      this.edges[b]!.push({ to: a, metres });
      if (segment) this.segments.push([a, b]);
    };
    const members = lines.map((line) => line.map(node));
    for (const line of members) for (let i = 1; i < line.length; i++) connect(line[i - 1]!, line[i]!, true);

    // Join lines that nearly touch. A coarse grid keeps this from comparing every pair.
    const cell = (p: LngLat) => [Math.floor(p[0] * 5000), Math.floor(p[1] * 5000)] as const;
    const grid = new Map<string, number[]>();
    this.nodes.forEach((p, i) => {
      const key = cell(p).join();
      grid.set(key, [...(grid.get(key) ?? []), i]);
    });
    this.nodes.forEach((p, i) => {
      const [x, y] = cell(p);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (const j of grid.get(`${x + dx},${y + dy}`) ?? []) if (j > i && haversine(p, this.nodes[j]!) <= JOIN_M) connect(i, j, false);
    });
  }

  get size() {
    return { nodes: this.nodes.length, segments: this.segments.length };
  }

  /** The closest place on the network, or null when it is further than `within` metres. */
  snap(p: LngLat, within: number): Snap | null {
    let best: Snap | null = null;
    // Degrees that are surely further than the limit, to skip most segments without trigonometry.
    const margin = within / 70_000;
    for (const [a, b] of this.segments) {
      const [pa, pb] = [this.nodes[a]!, this.nodes[b]!];
      if (Math.min(pa[0], pb[0]) - margin > p[0] || Math.max(pa[0], pb[0]) + margin < p[0] || Math.min(pa[1], pb[1]) - margin > p[1] || Math.max(pa[1], pb[1]) + margin < p[1]) continue;
      const { f, distance } = closestOnSegment(p, pa, pb);
      if (distance <= within && (!best || distance < best.distance)) best = { a, b, f, point: lerp(pa, pb, f), distance };
    }
    return best;
  }

  /** Shortest path between two snapped places (Dijkstra), or null when there is none within `limit` metres. */
  path(from: Snap, to: Snap, limit = Infinity): Path | null {
    const direct = haversine(from.point, to.point);
    if (direct > limit) return null;
    const sameSegment = (from.a === to.a && from.b === to.b) || (from.a === to.b && from.b === to.a);
    if (sameSegment) return { line: [from.point, to.point], metres: direct };

    const best = new Map<number, number>();
    const previous = new Map<number, number>();
    const done = new Set<number>();
    const heap = new Heap();
    const reach = (node: number, metres: number, via: number) => {
      if (metres > limit || metres >= (best.get(node) ?? Infinity)) return;
      best.set(node, metres);
      previous.set(node, via);
      heap.push(node, metres);
    };
    for (const end of [from.a, from.b]) reach(end, haversine(from.point, this.nodes[end]!), -1);
    const exits = new Map([to.a, to.b].map((end) => [end, haversine(this.nodes[end]!, to.point)]));
    let [total, last] = [Infinity, -1];
    for (let top = heap.pop(); top; top = heap.pop()) {
      const [node, metres] = top;
      if (metres >= total) break;
      if (done.has(node)) continue;
      done.add(node);
      const exit = exits.get(node);
      if (exit !== undefined && metres + exit < total) [total, last] = [metres + exit, node];
      for (const edge of this.edges[node]!) if (!done.has(edge.to)) reach(edge.to, metres + edge.metres, node);
    }
    if (last < 0 || total > limit) return null;
    const line: LngLat[] = [to.point];
    for (let node = last; node >= 0; node = previous.get(node)!) line.push(this.nodes[node]!);
    line.push(from.point);
    return { line: line.reverse(), metres: total };
  }
}

/** A binary heap of nodes by distance. */
class Heap {
  private items: [number, number][] = [];

  push(node: number, metres: number) {
    const items = this.items;
    items.push([node, metres]);
    for (let i = items.length - 1; i > 0; ) {
      const parent = (i - 1) >> 1;
      if (items[parent]![1] <= items[i]![1]) break;
      [items[parent], items[i]] = [items[i]!, items[parent]!];
      i = parent;
    }
  }

  pop(): [number, number] | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (!top || !last || items.length === 0) return top;
    items[0] = last;
    for (let i = 0; ; ) {
      const [left, right] = [2 * i + 1, 2 * i + 2];
      let least = i;
      if (left < items.length && items[left]![1] < items[least]![1]) least = left;
      if (right < items.length && items[right]![1] < items[least]![1]) least = right;
      if (least === i) return top;
      [items[least], items[i]] = [items[i]!, items[least]!];
      i = least;
    }
  }
}
