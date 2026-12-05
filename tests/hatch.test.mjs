import assert from "node:assert/strict";
import test from "node:test";
import { waterCycle } from "../fixtures/water-cycle.mjs";
import { areaBoundaryInk, areaInk, thinArms } from "../src/geometry/hatch.mjs";
import { buildScene } from "../src/geometry/scene.mjs";
import { validate } from "../src/model/document.mjs";
import { clearance, inspectPage } from "../src/preflight/check.mjs";
import { exportSheet, svgPage } from "../src/output/svg.mjs";

const DASH_RADIUS = 0.5;
const MIN_DASH = 4;

// 与示例同构的带凹口（左侧 10 mm 缺口）+ 挖空区域。
const notchedArea = (overrides = {}) => ({
  id: "patch", kind: "area", name: "纹理区域", width: 1.2, angle: 0, spacing: 5, inset: 1,
  points: [
    { x: 40, y: 40 }, { x: 78, y: 40 }, { x: 78, y: 80 }, { x: 40, y: 80 },
    { x: 40, y: 62 }, { x: 50, y: 62 }, { x: 50, y: 52 }, { x: 40, y: 52 }
  ],
  hole: [
    { x: 60, y: 70 }, { x: 66, y: 70 }, { x: 66, y: 76 }, { x: 60, y: 76 }
  ],
  ...overrides
});

function pageWith(area) {
  return {
    version: 1, title: "纹理校查", paper: { width: 148, height: 180, margin: 8 },
    rules: { gap: 3 },
    objects: [area],
    legend: []
  };
}

function minClearance(ink, boundary) {
  let worst = Infinity;
  for (const dash of ink) for (const stroke of boundary) {
    worst = Math.min(worst, clearance(dash, stroke));
  }
  return worst;
}

test("短凸线同向排列，且每根不短于可触摸的 4 毫米", () => {
  const area = notchedArea();
  const ink = areaInk(area);
  assert.ok(ink.length > 0);
  for (const dash of ink) {
    assert.equal(dash.radius, DASH_RADIUS);
    assert.equal(dash.a.y, dash.b.y); // angle=0 时全部水平同向
    assert.ok(Math.hypot(dash.b.x - dash.a.x, dash.b.y - dash.a.y) >= MIN_DASH - 1e-7);
  }
});

test("凹口与挖空内不留任何凸痕", () => {
  const area = notchedArea();
  const ink = areaInk(area);
  for (const dash of ink) {
    const y = dash.a.y;
    const lo = Math.min(dash.a.x, dash.b.x) + DASH_RADIUS;
    const hi = Math.max(dash.a.x, dash.b.x) - DASH_RADIUS;
    // 挖空矩形 [60,66]×[70,76]：短划外缘不得进入。
    if (y > 70 - 1e-9 && y < 76 + 1e-9) {
      assert.ok(hi <= 60 + 1e-9 || lo >= 66 - 1e-9, "短划进入挖空");
    }
    // 凹口矩形 [40,50]×[52,62]：凹口是空的，凸痕只能出现在 x≥50 一侧。
    if (y > 52 - 1e-9 && y < 62 + 1e-9) {
      assert.ok(lo >= 50 - 1e-9, "短划进入凹口");
    }
  }
});

test("边缘留量从笔画实际外缘起算：净间隙至少为用户留量", () => {
  const area = notchedArea();
  // 外缘起算的净间隙 = 中心线净距，clearance 已扣除两侧半径。
  const worst = minClearance(areaInk(area), areaBoundaryInk(area));
  assert.ok(worst >= area.inset - 1e-7, "实际外缘净距 " + worst + " 小于留量 " + area.inset);

  // 留量为 0 时允许外缘相切（净距 0），但绝不相交。
  const flush = minClearance(areaInk({ ...area, inset: 0 }), areaBoundaryInk(area));
  assert.ok(flush >= -1e-7);
});

test("凹口位置变化时纹理自动跟随，仍然避开新凹口", () => {
  const moved = notchedArea({
    points: [
      { x: 40, y: 40 }, { x: 78, y: 40 }, { x: 78, y: 80 }, { x: 40, y: 80 },
      { x: 40, y: 70 }, { x: 54, y: 70 }, { x: 54, y: 60 }, { x: 40, y: 60 }
    ]
  });
  const ink = areaInk(moved);
  assert.ok(ink.length > 0);
  for (const dash of ink) {
    const y = dash.a.y;
    const lo = Math.min(dash.a.x, dash.b.x) + DASH_RADIUS;
    if (y > 60 - 1e-9 && y < 70 + 1e-9) assert.ok(lo >= 54 - 1e-9, "纹理没有跟随新凹口");
  }
  assert.equal(thinArms(moved).length, 0);
});

test("细臂物理上排不进短划时给出纸面坐标定位，正常区域不报错", () => {
  const thin = notchedArea({
    points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 20 }, { x: 0, y: 20 }],
    hole: null
  });
  assert.equal(areaInk(thin).length, 0);
  const arms = thinArms(thin);
  assert.equal(arms.length, 1);
  assert.ok(arms[0].x >= 0 && arms[0].x <= 4 && arms[0].y >= 0 && arms[0].y <= 20);

  // 宽到能容纳短划（侧壁各退 1.1 mm 后余 6.6 mm）的区域不报细臂。
  const wide = notchedArea({
    points: [{ x: 0, y: 0 }, { x: 8.8, y: 0 }, { x: 8.8, y: 20 }, { x: 0, y: 20 }],
    hole: null
  });
  assert.ok(areaInk(wide).length > 0);
  assert.equal(thinArms(wide).length, 0);

  // 校查问题带定位点，供画板高亮。
  const issues = inspectPage(pageWith(thin), buildScene(pageWith(thin)));
  const arm = issues.find(issue => issue.code === "thin-arm");
  assert.ok(arm);
  assert.deepEqual(arm.point, { x: arms[0].x, y: arms[0].y });
  assert.match(arm.message, /细臂/);
});

test("纹理方向旋转后排同向短划且同样满足边缘留量", () => {
  const area = notchedArea();
  const rotated = areaInk({ ...area, angle: 90 });
  assert.ok(rotated.length > 0);
  for (const dash of rotated) {
    assert.equal(dash.a.x, dash.b.x); // 90° 时全部竖直同向
    assert.ok(Math.abs(dash.b.y - dash.a.y) >= MIN_DASH - 1e-7);
  }
  const worst = minClearance(rotated, areaBoundaryInk(area));
  assert.ok(worst >= area.inset - 1e-7);
});

test("纹理在文档毫米坐标中确定生成：画板与打印输出同一片纹理", () => {
  const doc = pageWith(notchedArea());
  const sceneA = buildScene(doc);
  const sceneB = buildScene(structuredClone(doc));
  assert.deepEqual(sceneA.groups[0].ink, sceneB.groups[0].ink);

  // 画板与打印走同一个 buildScene；提取两种 SVG 中全部线段坐标逐一比对。
  const linesOf = svg => Array.from(svg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g))
    .map(match => match.slice(1).join(","));
  const board = svgPage(doc.title, sceneA, {
    editor: true, points: inspectPage(doc, sceneA).filter(i => i.point).map(i => i.point)
  });
  const print = exportSheet(doc);
  const printedLines = linesOf(print);
  for (const line of printedLines) assert.ok(linesOf(board).includes(line));
  // 画板多出的线段只是透明的拖曳把手，凸痕本体一一对应，数量不减少。
  assert.ok(linesOf(board).length >= printedLines.length);
});

test("区域轮廓与挖空的数据校验", () => {
  const base = pageWith(notchedArea());
  assert.doesNotThrow(() => validate(base));

  const selfCrossing = structuredClone(base);
  selfCrossing.objects[0].points = [
    { x: 0, y: 0 }, { x: 20, y: 20 }, { x: 20, y: 0 }, { x: 0, y: 20 }
  ];
  assert.throws(() => validate(selfCrossing), /折点无效/);

  const holeOutside = structuredClone(base);
  holeOutside.objects[0].hole = [
    { x: 100, y: 100 }, { x: 106, y: 100 }, { x: 106, y: 106 }, { x: 100, y: 106 }
  ];
  assert.throws(() => validate(holeOutside), /挖空/);

  const badParams = structuredClone(base);
  badParams.objects[0].spacing = 30;
  assert.throws(() => validate(badParams));
});

test("示例文档的纹理区域通过完整印前流程且无细臂误报", () => {
  const doc = waterCycle();
  const area = doc.objects.find(object => object.kind === "area");
  assert.deepEqual(thinArms(area), []);
  const scene = buildScene(doc);
  assert.equal(inspectPage(doc, scene).filter(issue => issue.code === "thin-arm").length, 0);
  assert.doesNotThrow(() => exportSheet(doc));
});
