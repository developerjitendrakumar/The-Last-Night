import type { NavNode, Vec3 } from '../core/types';

export class NavGraph {
  private readonly nodesById: Map<string, NavNode>;
  public readonly nodes: readonly NavNode[];

  constructor(nodes: readonly NavNode[]) {
    this.nodes = nodes;
    this.nodesById = new Map(nodes.map((n) => [n.id, n]));
  }

  getNode(id: string): NavNode | undefined {
    return this.nodesById.get(id);
  }

  findNearestNode(
    pos: Vec3,
    preferSameFloor = true,
    nodePenalty?: (node: NavNode) => number
  ): NavNode | null {
    let best: NavNode | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const dx = n.x - pos.x;
      const dy = n.y - pos.y;
      const dz = n.z - pos.z;
      const floorPenalty = preferSameFloor && Math.abs(dy) > 1.8 ? 1600 : dy * dy * 4;
      const extraPenalty = nodePenalty ? nodePenalty(n) : 0;
      const score = dx * dx + dz * dz + floorPenalty + extraPenalty;
      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }
    return best;
  }

  findPath(
    startId: string,
    goalId: string,
    edgeFilter?: (from: NavNode, to: NavNode) => boolean
  ): NavNode[] {
    const start = this.nodesById.get(startId);
    const goal = this.nodesById.get(goalId);
    if (!start || !goal) return [];
    if (startId === goalId) return [start];

    const openSet = new Set<string>([startId]);
    const cameFrom = new Map<string, string>();
    const gScore = new Map<string, number>([[startId, 0]]);
    const fScore = new Map<string, number>([[startId, this.heuristic(start, goal)]]);

    while (openSet.size > 0) {
      let currentId = '';
      let lowestF = Infinity;
      for (const id of openSet) {
        const f = fScore.get(id) ?? Infinity;
        if (f < lowestF) {
          lowestF = f;
          currentId = id;
        }
      }

      if (currentId === goalId) {
        return this.reconstructPath(cameFrom, currentId);
      }

      openSet.delete(currentId);
      const current = this.nodesById.get(currentId);
      if (!current) continue;

      const currentG = gScore.get(currentId) ?? Infinity;
      for (let i = 0; i < current.neighbors.length; i++) {
        const nbId = current.neighbors[i];
        const nb = this.nodesById.get(nbId);
        if (!nb) continue;
        if (edgeFilter && !edgeFilter(current, nb)) continue;

        const tentativeG = currentG + this.heuristic(current, nb);
        if (tentativeG < (gScore.get(nbId) ?? Infinity)) {
          cameFrom.set(nbId, currentId);
          gScore.set(nbId, tentativeG);
          fScore.set(nbId, tentativeG + this.heuristic(nb, goal));
          openSet.add(nbId);
        }
      }
    }

    return [];
  }

  findPathBetweenPositions(
    from: Vec3,
    to: Vec3,
    edgeFilter?: (from: NavNode, to: NavNode) => boolean,
    fromPenalty?: (node: NavNode) => number,
    toPenalty?: (node: NavNode) => number
  ): NavNode[] {
    const start = this.findNearestNode(from, true, fromPenalty);
    const goal = this.findNearestNode(to, true, toPenalty);
    if (!start || !goal) return [];
    return this.findPath(start.id, goal.id, edgeFilter);
  }

  /**
   * Finds the closest reachable NavNode to `target` using BFS over currently passable edges.
   * Useful when a noise occurs behind a locked door so the Keeper still walks right up to the door.
   */
  findNearestReachableNode(
    from: Vec3,
    target: Vec3,
    edgeFilter?: (from: NavNode, to: NavNode) => boolean
  ): NavNode | null {
    const start = this.findNearestNode(from);
    if (!start) return null;

    const visited = new Set<string>([start.id]);
    const queue: NavNode[] = [start];
    let best: NavNode = start;
    let bestScore = Infinity;

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const dx = cur.x - target.x;
      const dy = (cur.y - target.y) * 2.2;
      const dz = cur.z - target.z;
      const score = dx * dx + dy * dy + dz * dz;
      if (score < bestScore) {
        bestScore = score;
        best = cur;
      }

      for (let i = 0; i < cur.neighbors.length; i++) {
        const nbId = cur.neighbors[i];
        if (visited.has(nbId)) continue;
        const nb = this.nodesById.get(nbId);
        if (!nb) continue;
        if (edgeFilter && !edgeFilter(cur, nb)) continue;
        visited.add(nbId);
        queue.push(nb);
      }
    }

    return best;
  }

  getNodesInRoom(roomId: string): NavNode[] {
    return this.nodes.filter((n) => n.roomId === roomId);
  }

  getAdjacentRoomNodes(anchorNodeId: string, edgeFilter?: (from: NavNode, to: NavNode) => boolean): NavNode[] {
    const anchor = this.nodesById.get(anchorNodeId);
    if (!anchor) return [];
    const results: NavNode[] = [];
    for (let i = 0; i < anchor.neighbors.length; i++) {
      const nb = this.nodesById.get(anchor.neighbors[i]);
      if (!nb) continue;
      if (edgeFilter && !edgeFilter(anchor, nb)) continue;
      if (Math.abs(nb.y - anchor.y) < 1.5) {
        results.push(nb);
      }
    }
    return results;
  }

  getPatrolRoute(): NavNode[] {
    return this.nodes.filter((n) => n.isPatrolPoint);
  }

  private heuristic(a: NavNode, b: NavNode): number {
    const dx = a.x - b.x;
    const dy = (a.y - b.y) * 1.4;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  private reconstructPath(cameFrom: Map<string, string>, currentId: string): NavNode[] {
    const path: NavNode[] = [];
    let cur: string | undefined = currentId;
    while (cur) {
      const node = this.nodesById.get(cur);
      if (node) path.push(node);
      cur = cameFrom.get(cur);
    }
    path.reverse();
    return path;
  }
}
