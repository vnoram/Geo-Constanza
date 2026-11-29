const PLANCTON = [
  [3, 8, 32, -9], [7, 14, 36, -24], [11, 5, 34, -17], [4, 23, 39, -31],
  [87, 81, 33, -6], [94, 90, 37, -28], [97, 71, 35, -19], [82, 95, 40, -35],
  [25, 17, 32, -13], [51, 9, 38, -30], [70, 62, 34, -21], [34, 85, 36, -4],
  [2, 16, 39, -27], [9, 27, 35, -15], [15, 11, 33, -22], [5, 35, 37, -33],
  [13, 22, 32, -12], [18, 6, 36, -26], [1, 44, 34, -8], [8, 4, 39, -20],
  [89, 92, 33, -11], [96, 83, 37, -32], [91, 72, 35, -16], [85, 88, 40, -25],
  [98, 97, 32, -14], [79, 80, 38, -29], [93, 59, 34, -7], [88, 99, 36, -23],
  [19, 66, 39, -18], [42, 34, 35, -5], [65, 12, 33, -27], [74, 91, 37, -10],
  [57, 77, 32, -22], [31, 48, 36, -31], [8, 89, 34, -15], [96, 30, 39, -34],
];

/** Decoración sin interacción ni actualizaciones por frame. */
export function FondoAbismo({ variante = "app" }) {
  return (
    <div className={`gc-abismo gc-abismo--${variante}`} aria-hidden="true">
      <div className="gc-abismo__luz" />
      <div className="gc-abismo__niebla" />
      <div className="gc-abismo__textura" />
      <div className="gc-abismo__vineta" />
      <div className="gc-abismo__plancton">
        {PLANCTON.map(([x, y, duracion, demora], i) => (
          <span key={i} className="gc-abismo__punto" style={{
            "--gc-abismo-x": `${x}%`, "--gc-abismo-y": `${y}%`,
            "--gc-abismo-duracion": `${duracion}s`, "--gc-abismo-demora": `${demora}s`,
          }} />
        ))}
      </div>
    </div>
  );
}
