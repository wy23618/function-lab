/** On x > 0, z = log(x) changes the equation to z exp(-z) = a. */
export function logLinearRoots(a: number): number[] {
  const critical = 1 / Math.E;
  if (a > critical) return [];
  if (a === critical) return [Math.E];
  if (a === 0) return [1];
  function bisect(lo: number, hi: number, f: (z: number) => number) {
    const sign = Math.sign(f(lo));
    for (let i = 0; i < 96; i++) {
      const mid = lo + (hi - lo) / 2;
      if (mid === lo || mid === hi) break;
      const value = f(mid);
      if (value === 0) return mid;
      if (Math.sign(value) === sign) lo = mid;
      else hi = mid;
    }
    return lo + (hi - lo) / 2;
  }
  if (a < 0) {
    const logMagnitude = Math.log(-a);
    return [Math.exp(bisect(-1024, 0, (z) => Math.log(-z) - z - logMagnitude))];
  }
  const relative = (a - critical) / critical;
  const target = relative > -0.5 ? -Math.log1p(relative) : -Math.log(a) - 1;
  const residual = (z: number) => {
    const h = z - 1;
    // Near tangency avoid subtracting two nearly equal O(h) values.
    if (Math.abs(h) < 1e-3) {
      return (
        h * h * (1 / 2 + h * (-1 / 3 + h * (1 / 4 + h * (-1 / 5 + h / 6)))) -
        target
      );
    }
    return z - 1 - Math.log(z) - target;
  };
  const left = a < 1e-20 ? Math.log(a) : NaN;
  const first = Number.isFinite(left)
    ? Math.exp(
        Math.exp(bisect(left - 1, left + 1, (t) => t - Math.exp(t) - left)),
      )
    : Math.exp(bisect(0, 1, residual));
  return [first, Math.exp(bisect(1, 1024, residual))];
}
