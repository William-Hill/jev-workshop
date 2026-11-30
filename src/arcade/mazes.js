// A second 19x19 layout for even Arcade levels. Same tile codes as MAZE in src/main.js.
// It is connected, has no dead ends, and keeps 4 power wings and the 5 blocker starts.
export const MAZE_B = [
  "###################",
  "#o.......#.......o#",
  "#.##.###.#.###.##.#",
  "#.................#",
  "#.##.#.#####.#.##.#",
  "#....#...#...#....#",
  "####.###...###.####",
  "#....#..A.B..#....#",
  "#.##.#.##.##.#.##.#",
  "#.##.#..C.D..#.##.#",
  "#....#.##.##.#....#",
  "####.#.......#.####",
  "#o...#.##E##.#...o#",
  "#.#......P......#.#",
  "#.#.###.#.#.###.#.#",
  "#.................#",
  "#.##.####.####.##.#",
  "#.................#",
  "###################",
];

// Odd levels use the classic maze (undefined = the default in buildBoard).
export const mazeFor = (level) => (level % 2 === 0 ? MAZE_B : undefined);
