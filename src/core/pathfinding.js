
/**
 * Finds a path from start to end using Breadth-First Search.
 * Returns an array of coordinates [{x,y}, {x,y}, ...] representing the path (including start and end).
 * If no path is found, returns an empty array.
 *
 * @param {number} width - The width of the grid.
 * @param {number} height - The height of the grid.
 * @param {Function} isWalkable - Function(x, y) returning true if the tile is passable.
 * @param {Object} start - Starting coordinate {x, y}.
 * @param {Object} end - Target coordinate {x, y}.
 * @returns {Array} The path.
 */
export function findPath(width, height, isWalkable, start, end) {
  const total = width * height;
  const parent = new Int32Array(total).fill(-1);
  const startIdx = start.y * width + start.x;
  const endIdx = end.y * width + end.x;

  if (startIdx < 0 || startIdx >= total || endIdx < 0 || endIdx >= total) {
    return [];
  }

  // O(1) head-pointer BFS queue
  const queue = [startIdx];
  let head = 0;
  parent[startIdx] = startIdx;

  let found = false;
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];

  while (head < queue.length) {
    const currIdx = queue[head++];
    if (currIdx === endIdx) {
      found = true;
      break;
    }

    const cx = currIdx % width;
    const cy = (currIdx - cx) / width;

    for (let i = 0; i < 4; i++) {
      const nx = cx + dx[i];
      const ny = cy + dy[i];
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

      const nextIdx = ny * width + nx;
      if (parent[nextIdx] !== -1) continue;

      if (nextIdx === endIdx || isWalkable(nx, ny)) {
        parent[nextIdx] = currIdx;
        queue.push(nextIdx);
      }
    }
  }

  if (!found) return [];

  const path = [];
  let trace = endIdx;
  while (true) {
    const tx = trace % width;
    const ty = (trace - tx) / width;
    path.push({ x: tx, y: ty });
    if (trace === startIdx) break;
    trace = parent[trace];
  }
  return path.reverse();
}
