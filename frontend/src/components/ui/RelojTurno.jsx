import { useEffect, useMemo, useState } from "react";
import { T } from "../../theme/theme";
import { arcoReloj, estadoRelojTurno, intervaloRelojTurno, minutosHora, puntoReloj } from "../../utils/relojTurno";
import "./RelojTurno.css";

const HORAS = Array.from({ length: 24 }, (_, hora) => hora);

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
  const actualMin = minutosHora(estado.hora);
  const interior = puntoReloj(actualMin, 87), exterior = puntoReloj(actualMin, 126);
  const punto = puntoReloj(actualMin, 116);
  const resumen = `Hora de Chile ${estado.hora}. Turno de ${turno.hora_inicio} a ${turno.hora_fin}${intervalo.finMin >= 1440 ? " del día siguiente" : ""}. ${estado.etiqueta}${estado.valor ? `: ${estado.valor}` : ""}.`;
  return (
    <div className="gc-reloj-turno" data-fase={estado.fase} style={{ "--gc-reloj-programado": T.focusText }}>
      <div className="gc-reloj-turno__esfera">
        <svg className="gc-reloj-turno__svg" viewBox="0 0 320 320" role="img" aria-label={resumen}>
          <circle className="gc-reloj-turno__pista" cx="160" cy="160" r="116" />
          <path className="gc-reloj-turno__programado" d={arcoReloj(intervalo.inicioMin, intervalo.finMin)} />
          <path className="gc-reloj-turno__transcurrido" d={arcoReloj(intervalo.inicioMin, estado.avanceMin)} />
          {estado.excedido && <path className="gc-reloj-turno__exceso" d={arcoReloj(intervalo.finMin, intervalo.finMin + estado.excesoMin)} />}
          {HORAS.map(hora => {
            const principal = hora % 6 === 0;
            const a = puntoReloj(hora * 60, principal ? 135 : 138), b = puntoReloj(hora * 60, 143);
            const texto = puntoReloj(hora * 60, 153);
            return (
              <g key={hora} className={principal ? "gc-reloj-turno__hora" : "gc-reloj-turno__marca"}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                {principal && <text x={texto.x} y={texto.y} textAnchor="middle" dominantBaseline="central">{String(hora).padStart(2, "0")}</text>}
              </g>
            );
          })}
          <line className="gc-reloj-turno__indicador" x1={interior.x} y1={interior.y} x2={exterior.x} y2={exterior.y} />
          <circle className="gc-reloj-turno__ahora" cx={punto.x} cy={punto.y} r="6" />
        </svg>
        <div className="gc-reloj-turno__centro" aria-hidden="true">
          <span>Hora de Chile</span><strong>{estado.hora}</strong><span>24 horas</span>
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
