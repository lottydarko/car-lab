export type BuildingStyle =
  | 'commercial_brick'
  | 'commercial_ochre'
  | 'commercial_mint'
  | 'commercial_burgundy'
  | 'commercial_cream'
  | 'commercial_slate'
  | 'brick_apt_red'
  | 'brick_apt_terracotta'
  | 'brick_apt_dark'
  | 'panelka_grey'
  | 'panelka_sand'
  | 'panelka_teal'
  | 'panelka_rose'
  | 'panelka_cobalt'
  | 'military_bunker'
  | 'prison_block'
  | 'industrial_warehouse'
  | 'dock_shed'
  | 'industrial_concrete';

export interface Vec2 {
  x: number;
  z: number;
}

export interface RoadDef {
  kind: string;
  width: number;
  points: Vec2[];
}

export interface BusStopDef {
  x: number;
  z: number;
  rotY: number;
  cyrillic: string;
  routes: string;
  name: string;
}

export interface CollisionWorld {
  addBox: (x: number, z: number, w: number, d: number, rotY?: number) => void;
  resolveCircle: (
    x: number,
    z: number,
    radius: number
  ) => { hit: boolean; x: number; z: number; nx: number; nz: number };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ROADS: RoadDef[] = [];
export const BUS_STOPS: BusStopDef[] = [];
export const SIGNALIZED_INTERSECTIONS: Vec2[] = [];

export function getTerrainHeight(_x: number, _z: number): number {
  return 0;
}

export function isNearAnyRoad(_x: number, _z: number, _margin: number): boolean {
  return false;
}

export function signedLandDistance(_x: number, _z: number): number {
  return 100;
}

export function w2m(v: number): number {
  return v / 0.72;
}
