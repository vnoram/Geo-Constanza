import { useEffect, useMemo, useState } from "react";
import { T } from "../../theme/theme";
import { arcoAstrolabio, estadoRelojTurno, intervaloRelojTurno, puntoAstrolabio, puntoReloj } from "../../utils/relojTurno";
import "./RelojTurno.css";

const GRADUACIONES = Array.from({ length: 72 }, (_, i) => i);
const ESTRELLAS = [[82, 104], [210, 72], [78, 202], [236, 202], [92, 252], [208, 252]];

/** Reloj informativo aislado del estado, las peticiones y los botones del marcaje. */
export function RelojTurno({ turno, finalizado = false }) {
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
  const resumen = `Hora de Chile ${estado.hora}. Turno de ${turno.hora_inicio} a ${turno.hora_fin}${intervalo.finMin >= 1440 ? " del día siguiente" : ""}. ${estado.etiqueta}${estado.valor ? `: ${estado.valor}` : ""}.`;
  return (
    <div className="gc-reloj-turno" data-fase={estado.fase} style={{ "--gc-reloj-programado": T.focusText }}>
      <div className="gc-reloj-turno__esfera">
        <svg className="gc-reloj-turno__svg" viewBox="-42 -40 404 400" role="img" aria-label={resumen}>
          <g className="gc-reloj-turno__estructura" aria-hidden="true">
            <circle cx="160" cy="6" r="11" />
            <path d="M149 16L145 22V28M171 16L175 22V28" />
            <circle cx="160" cy="160" r="142" />
            <circle cx="160" cy="160" r="137" />
            {GRADUACIONES.map(i => {
              const a = puntoReloj(i * 20, i % 6 === 0 ? 133 : 136);
              const b = puntoReloj(i * 20, 140);
              return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
            })}
          </g>
          <g className="gc-reloj-turno__rete" aria-hidden="true">
            <circle cx="166" cy="151" r="107" />
            <ellipse cx="160" cy="160" rx="88" ry="125" transform="rotate(-27 160 160)" />
            <path d="M49 161C59 58 215 45 264 134M65 225C123 292 269 206 255 111M83 83C63 213 202 292 240 217M51 194C134 254 243 236 265 153" />
          </g>
          <g className="gc-reloj-turno__estrellas" aria-hidden="true">
            {ESTRELLAS.map(([x, y]) => <path key={`${x}-${y}`} d={`M${x} ${y - 4}L${x + 1} ${y - 1}L${x + 4} ${y}L${x + 1} ${y + 1}L${x} ${y + 4}L${x - 1} ${y + 1}L${x - 4} ${y}L${x - 1} ${y - 1}Z`} />)}
          </g>
          <g className="gc-reloj-turno__alidada" aria-hidden="true">
            <path d="M83 217L234 162Q240 160 241 164Q242 168 236 170L87 225Q80 227 79 223Q78 219 83 217Z" />
            <circle cx="160" cy="193" r="7" /><circle cx="160" cy="193" r="3" />
          </g>
          <path className="gc-reloj-turno__programado" d={arcoAstrolabio(0, 1)} />
          <path className="gc-reloj-turno__transcurrido" d={arcoAstrolabio(0, estado.progreso)} />
          {estado.excedido && <path className="gc-reloj-turno__exceso" d={arcoAstrolabio(1, 1 + estado.progresoExceso)} />}
          <g className="gc-reloj-turno__extremos">
            <line x1="13" y1="160" x2="29" y2="160" /><line x1="291" y1="160" x2="307" y2="160" />
            <text x="9" y="160" textAnchor="end" dominantBaseline="central">{turno.hora_inicio}</text>
            <text x="311" y="160" dominantBaseline="central">{turno.hora_fin}</text>
          </g>
          <circle className="gc-reloj-turno__ahora" cx={punto.x} cy={punto.y} r="5" />
        </svg>
        <div className="gc-reloj-turno__centro" aria-hidden="true">
          <span>Hora de Chile</span><strong>{estado.hora}</strong>
        </div>
      </div>
      <div className="gc-reloj-turno__contador" role="status">
        <span>{estado.etiqueta}</span>{estado.valor && <strong>{estado.valor}</strong>}
      </div>
      <div className="gc-reloj-turno__leyenda" aria-hidden="true">
        <span><i className="gc-reloj-turno__clave--programado" />Horario</span>
        <span><i className="gc-reloj-turno__clave--transcurrido" />Transcurrido</span>
        {estado.excedido && <span><i className="gc-reloj-turno__clave--exceso" />Excedido</span>}
      </div>
    </div>
  );
}
