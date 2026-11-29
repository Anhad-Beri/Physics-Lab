declare module 'poly-decomp' {
  type Point = [number, number];
  type Polygon = Point[];
  const decomp: {
    decomp(poly: Polygon): Polygon[];
    quickDecomp(poly: Polygon): Polygon[];
    isSimple(poly: Polygon): boolean;
    makeCCW(poly: Polygon): boolean;
    removeCollinearPoints(poly: Polygon, precision?: number): number;
    removeDuplicatePoints(poly: Polygon, precision?: number): void;
  };
  export default decomp;
}
