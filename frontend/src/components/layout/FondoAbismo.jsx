const PLANCTON = [
  [3, 12, 32, -9], [9, 45, 36, -24], [15, 81, 34, -17], [22, 23, 39, -31],
  [31, 92, 33, -6], [39, 10, 37, -28], [47, 73, 35, -19], [56, 35, 40, -35],
  [64, 89, 32, -13], [73, 16, 38, -30], [82, 65, 34, -21], [91, 32, 36, -4],
  [96, 84, 39, -27], [5, 95, 35, -15], [88, 94, 33, -22], [97, 8, 37, -33],
];

/** Decoración sin interacción ni actualizaciones por frame. */
export function FondoAbismo({ variante = "app" }) {
  return (
    <div className={`gc-abismo gc-abismo--${variante}`} aria-hidden="true">
      <div className="gc-abismo__luz" />
      <div className="gc-abismo__niebla" />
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
