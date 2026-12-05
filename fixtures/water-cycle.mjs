export function waterCycle() {
  return {
    version: 1,
    title: "水循环示意",
    paper: { width: 148, height: 180, margin: 8 },
    rules: { gap: 3 },
    objects: [
      { id: "lake", kind: "symbol", name: "蓄水区", shape: "ring", x: 37, y: 111, size: 16 },
      { id: "cloud", kind: "symbol", name: "凝结区", shape: "triangle", x: 98, y: 42, size: 17 },
      { id: "vapour", kind: "line", name: "上升通路", width: 1.4, pattern: "solid", points: [
        { x: 38, y: 93 }, { x: 38, y: 43 }, { x: 81, y: 43 }
      ] },
      { id: "rain", kind: "line", name: "回落通路", width: 1.4, pattern: "dashed", points: [
        { x: 98, y: 58 }, { x: 98, y: 108 }, { x: 52, y: 108 }
      ] },
      { id: "lake-label", kind: "braille", name: "蓄水标记", x: 25, y: 125, cells: [3, 25, 11] },
      { id: "cloud-label", kind: "braille", name: "凝结标记", x: 89, y: 21, cells: [9, 19, 26] },
      {
        id: "ground", kind: "area", name: "坡面分区", width: 1.2, angle: 0, spacing: 5, inset: 1,
        points: [
          { x: 110, y: 120 }, { x: 138, y: 120 }, { x: 138, y: 160 },
          { x: 110, y: 160 }, { x: 110, y: 146 }, { x: 120, y: 146 },
          { x: 120, y: 134 }, { x: 110, y: 134 }
        ],
        hole: [
          { x: 124, y: 150 }, { x: 128, y: 150 }, { x: 128, y: 156 }, { x: 124, y: 156 }
        ]
      }
    ],
    legend: [
      { shape: "ring", label: "蓄水区", cells: [3, 25, 11] },
      { shape: "triangle", label: "凝结区", cells: [9, 19, 26] }
    ]
  };
}
