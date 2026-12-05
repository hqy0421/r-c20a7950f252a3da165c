// 区域纹理：在外轮廓（可带凹口）与一处挖空内排同向短凸线。
// 全部计算在文档毫米坐标系内完成，与观看缩放无关；画板和打印共用本模块。

const EPS = 1e-7;
const MIN_DASH = 4; // 最短可触摸短划，毫米
const CHECK_STEP = 0.5; // 细臂校查的扫描步距，毫米
const DASH_RADIUS = 0.5; // 短凸线宽 1 mm

const cap = (a, b, radius) => ({ a, b, radius });
const pt = (x, y) => ({ x, y });

// 扫描线（沿 u 轴、垂直坐标为 v）与一组环的交点。
// 顶点采用“下端包含、上端排除”，避免水平线和顶点被重复计数。
function crossings(rings, v) {
  const values = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % ring.length];
      if (p.y === q.y) continue;
      const lower = p.y < q.y ? p : q;
      const upper = p.y < q.y ? q : p;
      if (v + EPS >= lower.y && v < upper.y - EPS) {
        values.push(p.x + (v - p.y) * (q.x - p.x) / (q.y - p.y));
      }
    }
  }
  return values.sort((a, b) => a - b);
}

// 奇偶规则：交点两两配对为实体区间，挖空与凹口自动落空。
function materialIntervals(rings, v) {
  const hits = crossings(rings, v);
  const spans = [];
  for (let i = 0; i + 1 < hits.length; i += 2) spans.push([hits[i], hits[i + 1]]);
  return spans;
}

function loopSegments(loop) {
  return loop.map((p, i) => [p, loop[(i + 1) % loop.length]]);
}

// 返回扫描行 v 上一条边界边在 u 轴方向要求的中心线禁区 [blockLo, blockHi]。
// 中心线退距 = 边界半径 + 短划半径 + 用户留量（reach），从笔画实际外缘起算。
// 扫描行只在与该边的圆角胶囊真正相交时才得到禁区。
function edgeBlock(edge, v, basis, borderRadius, keep) {
  const [c, d] = edge;
  const cu = basis.ux * c.x + basis.uy * c.y;
  const cv = -basis.uy * c.x + basis.ux * c.y;
  const du = basis.ux * (d.x - c.x) + basis.uy * (d.y - c.y);
  const dv = -basis.uy * (d.x - c.x) + basis.ux * (d.y - c.y);
  const reach = borderRadius + DASH_RADIUS + keep;
  const vLo = Math.min(cv, cv + dv);
  const vHi = Math.max(cv, cv + dv);

  if (Math.abs(dv) < EPS) {
    // 平行于纹理的边：扫描线与线段平行，禁区为线段 u 跨度加两端圆角，始终有限。
    if (Math.abs(v - cv) >= reach - EPS) return null;
    const half = Math.sqrt(Math.max(0, reach * reach - (v - cv) * (v - cv)));
    const u1 = Math.min(cu, cu + du);
    const u2 = Math.max(cu, cu + du);
    return [u1 - half, u2 + half];
  }

  // 扫描行落在边的 v 投影之外：只有端部圆角可能相交，按最近端点给圆形禁区。
  if (v < vLo - EPS) {
    if (vLo - v >= reach - EPS) return null;
    const u = dv > 0 ? cu : cu + du;
    const half = Math.sqrt(Math.max(0, reach * reach - (vLo - v) * (vLo - v)));
    return [u - half, u + half];
  }
  if (v > vHi + EPS) {
    if (v - vHi >= reach - EPS) return null;
    const u = dv > 0 ? cu + du : cu;
    const half = Math.sqrt(Math.max(0, reach * reach - (v - vHi) * (v - vHi)));
    return [u - half, u + half];
  }

  // 扫描行穿过边的主干：求中心线交点并按纹理方向分量折算退距。
  const t = (v - cv) / dv;
  const hit = cu + t * du;
  const parallel = Math.abs(du) / Math.hypot(du, dv);
  const half = parallel < 0.2 ? reach : reach / parallel;
  return [hit - half, hit + half];
}

// 把候选段从边界笔画实际外缘回缩到退距 keep 之外；放不下最短短划时返回 null。
// 每条边给出 u 轴上的中心线禁区，统一裁到候选区间内：
// 触及左端的块压缩左端、触及右端的压缩右端、孤立内部块保留够长的一侧。
function trimToBoundary(lo, hi, v, basis, boundary, borderRadius, keep) {
  let left = lo;
  let right = hi;
  const finite = [];
  for (const edge of boundary) {
    const block = edgeBlock(edge, v, basis, borderRadius, keep);
    if (!block || block[1] <= lo + EPS || block[0] >= hi - EPS) continue;
    const blockLo = Math.max(block[0], lo);
    const blockHi = Math.min(block[1], hi);
    if (blockLo <= lo + EPS) left = Math.max(left, blockHi);
    else if (blockHi >= hi - EPS) right = Math.min(right, blockLo);
    else finite.push([blockLo, blockHi]);
    if (right - left < MIN_DASH - EPS) return null;
  }
  finite.sort((a, b) => a[0] - b[0]);

  // 合并相互接触或重叠的内部禁区。
  const merged = [];
  for (const [blockLo, blockHi] of finite) {
    const last = merged[merged.length - 1];
    if (last && blockLo <= last[1] + EPS) last[1] = Math.max(last[1], blockHi);
    else merged.push([blockLo, blockHi]);
  }
  for (const [blockLo, blockHi] of merged) {
    if (blockHi <= left + EPS || blockLo >= right - EPS) continue;
    if (blockLo <= left + EPS) {
      left = Math.max(left, blockHi);
    } else if (blockHi >= right - EPS) {
      right = Math.min(right, blockLo);
    } else {
      // 内部块切开可行域：保留够长的一侧，两侧都不够才判无解。
      const leftRoom = blockLo - left;
      const rightRoom = right - blockHi;
      if (leftRoom >= MIN_DASH - EPS) right = blockLo;
      else if (rightRoom >= MIN_DASH - EPS) left = blockHi;
      else return null;
    }
    if (right - left < MIN_DASH - EPS) return null;
  }
  return [left, right];
}

function basisFor(angleDeg) {
  const angle = angleDeg * Math.PI / 180;
  return { ux: Math.cos(angle), uy: Math.sin(angle) };
}

// 把各环投到 (u, v) 坐标系：u 沿纹理方向，v 垂直纹理方向。
function projectRings(rings, basis) {
  return rings.map(ring => ring.map(p => ({
    x: basis.ux * p.x + basis.uy * p.y,
    y: -basis.uy * p.x + basis.ux * p.y
  })));
}

function rangeOf(local) {
  let minV = Infinity;
  let maxV = -Infinity;
  for (const loop of local) {
    for (const p of loop) {
      minV = Math.min(minV, p.y);
      maxV = Math.max(maxV, p.y);
    }
  }
  return { minV, maxV };
}

function placeDashes(local, boundary, basis, borderRadius, required, preferred, spacing, step) {
  const { minV, maxV } = rangeOf(local);
  const ink = [];
  // 扫描行按制造补偿内移（不相交的硬约束）；用户留量在每行回缩时尽力满足。
  const firstRow = Math.ceil((minV + required - EPS) / step) * step;
  for (let v = firstRow; v <= maxV - required + EPS; v += step) {
    for (const [lo, hi] of materialIntervals(local, v)) {
      // 优先满足含用户留量的退距；区间太窄时退回只保证制造补偿，尽量保留纹理。
      let kept = trimToBoundary(lo, hi, v, basis, boundary, borderRadius, preferred);
      if (!kept) kept = trimToBoundary(lo, hi, v, basis, boundary, borderRadius, required);
      if (!kept) continue;
      // 每个实体区间从留量后的起点排短划；凹口或挖空改变区间时纹理自然跟着重排。
      const [left, right] = kept;
      for (let start = left; start <= right - MIN_DASH + EPS; start += spacing) {
        const dashHi = Math.min(start + MIN_DASH, right);
        if (dashHi - start >= MIN_DASH - EPS) {
          ink.push(cap(
            pt(basis.ux * start - basis.uy * v, basis.uy * start + basis.ux * v),
            pt(basis.ux * dashHi - basis.uy * v, basis.uy * dashHi + basis.ux * v),
            DASH_RADIUS
          ));
        }
      }
    }
  }
  return ink;
}

// 制造补偿：两段笔画不相交所需的中心线退距（半径之和），与用户留量无关。
function manufacturingKeep(area) {
  return area.width / 2 + DASH_RADIUS;
}

export function areaInk(area) {
  const rings = [area.points, ...(area.hole ? [area.hole] : [])];
  const borderRadius = area.width / 2;
  const basis = basisFor(area.angle);
  const local = projectRings(rings, basis);
  const boundary = rings.flatMap(loopSegments);
  const required = manufacturingKeep(area);
  return placeDashes(local, boundary, basis, borderRadius,
    required, required + area.inset, area.spacing, area.spacing);
}

export function areaBoundaryInk(area) {
  const radius = area.width / 2;
  const rings = [area.points, ...(area.hole ? [area.hole] : [])];
  return rings.flatMap(loop => loopSegments(loop).map(([a, b]) => cap(a, b, radius)));
}

// 细臂校查：用密网格逐区间判断，只要求制造补偿（不含用户留量）；
// 这里仍放不进最短短划的臂才是物理上排不进纹理的细臂。
// 返回每个细臂簇的纸面坐标与可容纳宽度，供画板定位。
// 细臂只由垂直于纹理方向的“侧壁”决定；平行于纹理的端边圆角只是区域尽头，
// 任何区域在端部圆角处都放不进整根短划，不能据此报细臂。
function sideWalls(rings, basis) {
  return rings.flatMap(loopSegments).filter(([c, d]) => {
    const dv = -basis.uy * (d.x - c.x) + basis.ux * (d.y - c.y);
    return Math.abs(dv) >= 0.2 - EPS;
  });
}

export function thinArms(area) {
  const rings = [area.points, ...(area.hole ? [area.hole] : [])];
  const borderRadius = area.width / 2;
  const basis = basisFor(area.angle);
  const local = projectRings(rings, basis);
  const boundary = sideWalls(rings, basis);
  const { minV, maxV } = rangeOf(local);
  const required = manufacturingKeep(area);

  const samples = [];
  const fineFirst = Math.ceil((minV + required - EPS) / CHECK_STEP) * CHECK_STEP;
  for (let v = fineFirst; v <= maxV - required + EPS; v += CHECK_STEP) {
    for (const [lo, hi] of materialIntervals(local, v)) {
      if (trimToBoundary(lo, hi, v, basis, boundary, borderRadius, required)) continue;
      const midU = (lo + hi) / 2;
      samples.push({
        u: midU, v,
        x: basis.ux * midU - basis.uy * v,
        y: basis.uy * midU + basis.ux * v,
        width: Math.max(0, hi - lo)
      });
    }
  }
  if (!samples.length) return [];

  const clusters = [];
  for (const sample of samples) {
    const neighbour = clusters.find(group => group.some(other =>
      Math.hypot(other.u - sample.u, other.v - sample.v) <= area.spacing + EPS));
    if (neighbour) neighbour.push(sample);
    else clusters.push([sample]);
  }
  return clusters.map(group => {
    const narrowest = group.reduce((best, item) => item.width < best.width ? item : best);
    return { x: narrowest.x, y: narrowest.y, width: narrowest.width, samples: group.length };
  });
}
