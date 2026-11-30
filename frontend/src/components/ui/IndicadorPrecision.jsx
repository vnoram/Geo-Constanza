import "./IndicadorPrecision.css";

const NIVELES = [
  { max: 25, texto: "Buena", clase: "buena" },
  { max: 300, texto: "Aceptable", clase: "media" },
  { max: Infinity, texto: "Insuficiente", clase: "mala" },
];

/** Precisión de la lectura de GPS: solo informa, no decide si el marcaje es válido (eso lo hace el servidor). */
export function IndicadorPrecision({ metros = null, radio = null, buscando = false }) {
  const m = Number.isFinite(metros) ? Math.max(0, Math.round(metros)) : null;
  const nivel = m === null ? null : NIVELES.find(n => m <= n.max);
  const pos = m === null ? null : Math.min(1, Math.log10(Math.max(m, 1)) / 3) * 100;
  return (
    <div className={`gc-precision${nivel ? ` gc-precision--${nivel.clase}` : ""}`} role="status"
      aria-label={m === null ? "Precisión del GPS sin lectura" : `Precisión del GPS: más o menos ${m} metros, ${nivel.texto}`}>
      <div className="gc-precision__cabecera">
        <span>Precisión del GPS</span>
        {m === null
          ? <span className="gc-precision__valor gc-precision__valor--vacio">{buscando ? "Buscando ubicación…" : "Sin lectura"}</span>
          : <span className="gc-precision__valor">±{m} m <small>· {nivel.texto}</small></span>}
      </div>
      <div className="gc-precision__barra" aria-hidden="true">
        {pos !== null && <i style={{ left: `calc(${pos}% - 6px)` }} />}
      </div>
      <div className="gc-precision__escala" aria-hidden="true">
        <span>1 m</span>{radio ? <span>Geocerca {radio} m</span> : <span />}<span>300 m máx.</span>
      </div>
    </div>
  );
}
