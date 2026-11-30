import { useEffect, useMemo, useState } from "react";
import { T } from "../../theme/theme";
import { arcoAstrolabio, estadoRelojTurno, intervaloRelojTurno, puntoAstrolabio, puntoReloj } from "../../utils/relojTurno";
import "./RelojTurno.css";

const GRADUACIONES = Array.from({ length: 49 }, (_, i) => i);
const CUARTOS = [0.25, 0.5, 0.75];
const fmtHora = (min) => { const m = Math.round(min) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const ESTRELLAS = [[92, 104], [228, 104], [78, 218], [242, 218]];

function Esfera({ accion, children }) {
  if (!accion?.onClick) return <div className="gc-reloj-turno__esfera">{children}</div>;
  return (
    <button type="button" className="gc-reloj-turno__esfera gc-reloj-turno__marcable" onClick={accion.onClick}
      disabled={accion.cargando || accion.deshabilitado} aria-label={accion.aria} aria-busy={accion.cargando || undefined}>
      {children}
    </button>
  );
}

/** Reloj informativo aislado del estado, las peticiones y los botones del marcaje. */
export function RelojTurno({ turno, finalizado = false, accion = null }) {
  const [ahora, setAhora] = useState(() => new Date());
  const intervalo = useMemo(() => intervaloRelojTurno(turno), [turno]);
  useEffect(() => {
    let timer;
    const actualizar = () => {
      clearTimeout(timer);
      setAhora(new Date());
      timer = setTimeout(actualizar, 60000 - Date.now() % 60000);
    };
    timer = setTimeout(actualizar, 60000 - Date.now() % 60000);
    document.addEventListener("visibilitychange", actualizar);
    window.addEventListener("focus", actualizar);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", actualizar);
      window.removeEventListener("focus", actualizar);
    };
  }, []);

  const estado = estadoRelojTurno(intervalo, ahora, finalizado);
  if (!estado) return <div className="gc-reloj-turno__sin-horario">Horario no disponible</div>;
  const avance = estado.progreso + estado.progresoExceso;
  const punto = puntoAstrolabio(avance);
  const minutoActual = Number(estado.hora.split(":")[1]) || 0;
  const minMira = puntoReloj(minutoActual * 24, 86), minCola = puntoReloj(minutoActual * 24 + 720, 34);
  const mira = puntoAstrolabio(Math.min(avance, 1.5), 124);
  const cola = puntoReloj(1080 + 720 * Math.min(avance, 1.5) + 720, 48);
  const resumen = `Hora de Chile ${estado.hora}. Turno de ${turno.hora_inicio} a ${turno.hora_fin}${intervalo.finMin >= 1440 ? " del día siguiente" : ""}. ${estado.etiqueta}${estado.valor ? `: ${estado.valor}` : ""}.`;
  return (
    <div className="gc-reloj-turno" data-fase={estado.fase} data-cargando={accion?.cargando ? "" : undefined} style={{ "--gc-reloj-programado": T.focusText }}>
      <Esfera accion={accion}>
        <svg className="gc-reloj-turno__svg" viewBox="-42 -30 404 345" role="img" aria-label={resumen}>
          <g className="gc-reloj-turno__estructura" aria-hidden="true">
            <circle cx="160" cy="6" r="11" />
            <path d="M149 16L145 22V28M171 16L175 22V28" />
            <circle cx="160" cy="160" r="142" />
            <circle cx="160" cy="160" r="137" />
            {GRADUACIONES.map(i => {
              const mayor = i % 12 === 0 ? 2 : i % 4 === 0 ? 1 : 0;
              const a = puntoReloj(1080 + 720 * i / 48, 136 - mayor * 3);
              const b = puntoReloj(1080 + 720 * i / 48, 141);
              return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
            })}
          </g>
          <g className="gc-reloj-turno__rete" aria-hidden="true">
            <circle cx="160" cy="160" r="107" />
            <ellipse cx="160" cy="160" rx="88" ry="125" />
            <ellipse cx="160" cy="160" rx="125" ry="88" />
            <path d="M160 35V285M35 160H285" />
          </g>
          <g className="gc-reloj-turno__estrellas" aria-hidden="true">
            {ESTRELLAS.map(([x, y]) => <path key={`${x}-${y}`} d={`M${x} ${y - 4}L${x + 1} ${y - 1}L${x + 4} ${y}L${x + 1} ${y + 1}L${x} ${y + 4}L${x - 1} ${y + 1}L${x - 4} ${y}L${x - 1} ${y - 1}Z`} />)}
          </g>
          <g className="gc-reloj-turno__alidada gc-reloj-turno__aguja-larga" aria-hidden="true">
            <line x1={cola.x} y1={cola.y} x2={mira.x} y2={mira.y} />
          </g>
          <g className="gc-reloj-turno__minutero gc-reloj-turno__aguja-fina" aria-hidden="true">
            <line x1={minCola.x} y1={minCola.y} x2={minMira.x} y2={minMira.y} />
          </g>
          <g className="gc-reloj-turno__eje" aria-hidden="true"><circle cx="160" cy="160" r="7" /><circle cx="160" cy="160" r="3" /></g>
          <g className="gc-reloj-turno__medallon" aria-hidden="true">
            <circle cx="160" cy="246" r="34" />
            <circle cx="160" cy="246" r="29" />
            <text x="160" y="246" textAnchor="middle" dominantBaseline="central">{accion?.etiqueta || (finalizado ? "Fin" : "Turno")}</text>
            {accion?.subetiqueta && <text className="gc-reloj-turno__medallon-sub" x="160" y="262" textAnchor="middle">{accion.subetiqueta}</text>}
          </g>
          <path className="gc-reloj-turno__programado" d={arcoAstrolabio(0, 1)} />
          <path className="gc-reloj-turno__transcurrido" d={arcoAstrolabio(0, estado.progreso)} />
          {estado.excedido && <path className="gc-reloj-turno__exceso" d={arcoAstrolabio(1, 1 + estado.progresoExceso)} />}
          <g className="gc-reloj-turno__escala" aria-hidden="true">
            {CUARTOS.map(q => { const t = puntoAstrolabio(q, 116); return <text key={q} x={t.x} y={t.y} textAnchor="middle" dominantBaseline="central">{fmtHora(intervalo.inicioMin + (intervalo.finMin - intervalo.inicioMin) * q)}</text>; })}
          </g>
          <g className="gc-reloj-turno__extremos">
            <line x1="13" y1="160" x2="29" y2="160" /><line x1="291" y1="160" x2="307" y2="160" />
            <text x="9" y="160" textAnchor="end" dominantBaseline="central">{turno.hora_inicio}</text>
            <text x="311" y="160" dominantBaseline="central">{turno.hora_fin}</text>
          </g>
          <circle className="gc-reloj-turno__ahora" cx={punto.x} cy={punto.y} r="5" />
        </svg>
        <span className="gc-reloj-turno__centro" aria-hidden="true">
          <span>Hora de Chile</span><strong>{estado.hora}</strong>
        </span>
      </Esfera>
      <div className="gc-reloj-turno__contador" role="status">
        <span>{estado.etiqueta}</span>{estado.valor && <strong>{estado.valor}</strong>}
      </div>
      {accion?.nota && <div className="gc-reloj-turno__nota" role="status">{accion.nota}</div>}
      <div className="gc-reloj-turno__leyenda" aria-hidden="true">
        <span><i className="gc-reloj-turno__clave--programado" />Horario</span>
        <span><i className="gc-reloj-turno__clave--transcurrido" />Transcurrido</span>
        {estado.excedido && <span><i className="gc-reloj-turno__clave--exceso" />Excedido</span>}
      </div>
    </div>
  );
}
