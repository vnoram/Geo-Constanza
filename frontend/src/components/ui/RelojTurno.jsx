import { useEffect, useMemo, useState } from "react";
import { T } from "../../theme/theme";
import { arcoAstrolabio, estadoRelojTurno, intervaloRelojTurno, puntoAstrolabio, puntoReloj } from "../../utils/relojTurno";
import "./RelojTurno.css";

const GRADUACIONES = Array.from({ length: 49 }, (_, i) => i);
const CUARTOS = [0.25, 0.5, 0.75];
const fmtHora = (min) => { const m = Math.round(min) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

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
  const punto = puntoAstrolabio(avance, 148);
  const minutoActual = Number(estado.hora.split(":")[1]) || 0;
  const anguloMin = minutoActual * 6;
  const anguloLarga = (1080 + 720 * Math.min(avance, 1.5)) / 4;
  const R = 148; // pista de avance, por fuera del cuerpo
  const resumen = `Hora de Chile ${estado.hora}. Turno de ${turno.hora_inicio} a ${turno.hora_fin}${intervalo.finMin >= 1440 ? " del día siguiente" : ""}. ${estado.etiqueta}${estado.valor ? `: ${estado.valor}` : ""}.`;
  return (
    <div className="gc-reloj-turno" data-fase={estado.fase} data-cargando={accion?.cargando ? "" : undefined} style={{ "--gc-reloj-programado": T.focusText }}>
      <Esfera accion={accion}>
        <svg className="gc-reloj-turno__svg" viewBox="-44 -26 408 342" role="img" aria-label={resumen}>
          <defs>
            <clipPath id="gc-astro-ventanas"><circle cx="160" cy="160" r="106" /></clipPath>
          </defs>
          <g className="gc-reloj-turno__asa" aria-hidden="true">
            <circle cx="160" cy="-2" r="14" />
            <path d="M150 9L146 22H174L170 9Z" />
          </g>
          <circle className="gc-reloj-turno__cuerpo" cx="160" cy="160" r="140" aria-hidden="true" />
          <circle className="gc-reloj-turno__banda" cx="160" cy="160" r="129" aria-hidden="true" />
          <circle className="gc-reloj-turno__disco" cx="160" cy="160" r="118" aria-hidden="true" />
          <g className="gc-reloj-turno__ventanas" clipPath="url(#gc-astro-ventanas)" aria-hidden="true">
            <rect x="54" y="54" width="98" height="98" rx="26" />
            <rect x="168" y="54" width="98" height="98" rx="26" />
            <rect x="54" y="168" width="98" height="80" rx="26" />
            <rect x="168" y="168" width="98" height="80" rx="26" />
          </g>
          <g className="gc-reloj-turno__graduacion" aria-hidden="true">
            {GRADUACIONES.map(i => {
              const mayor = i % 12 === 0 ? 2 : i % 4 === 0 ? 1 : 0;
              const a = puntoReloj(1080 + 720 * i / 48, 139 - 4 - mayor * 4);
              const b = puntoReloj(1080 + 720 * i / 48, 139);
              return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
            })}
          </g>
          <g className="gc-reloj-turno__escala" aria-hidden="true">
            {CUARTOS.map(q => { const t = puntoAstrolabio(q, 122); return <text key={q} x={t.x} y={t.y} textAnchor="middle" dominantBaseline="central">{fmtHora(intervalo.inicioMin + (intervalo.finMin - intervalo.inicioMin) * q)}</text>; })}
          </g>
          <path className="gc-reloj-turno__programado" d={arcoAstrolabio(0, 1, R)} />
          <path className="gc-reloj-turno__transcurrido" d={arcoAstrolabio(0, estado.progreso, R)} />
          {estado.excedido && <path className="gc-reloj-turno__exceso" d={arcoAstrolabio(1, 1 + estado.progresoExceso, R)} />}
          <g className="gc-reloj-turno__extremos">
            <line x1="-4" y1="160" x2="12" y2="160" /><line x1="308" y1="160" x2="324" y2="160" />
            <text x="-8" y="160" textAnchor="end" dominantBaseline="central">{turno.hora_inicio}</text>
            <text x="328" y="160" dominantBaseline="central">{turno.hora_fin}</text>
          </g>
          <circle className="gc-reloj-turno__ahora" cx={punto.x} cy={punto.y} r="6" />
          <g className="gc-reloj-turno__medallon" aria-hidden="true">
            <circle cx="160" cy="246" r="35" />
            <circle cx="160" cy="246" r="30" />
            <text x="160" y="244" textAnchor="middle" dominantBaseline="central">{accion?.etiqueta || (finalizado ? "Fin" : "Turno")}</text>
            {accion?.subetiqueta && <text className="gc-reloj-turno__medallon-sub" x="160" y="261" textAnchor="middle">{accion.subetiqueta}</text>}
          </g>
          <g className="gc-reloj-turno__aguja-fina" aria-hidden="true">
            <g transform={`rotate(${anguloMin} 160 160)`} className="gc-reloj-turno__minutero"><line x1="160" y1="190" x2="160" y2="78" /></g>
          </g>
          <g className="gc-reloj-turno__aguja-larga" aria-hidden="true">
            <g transform={`rotate(${anguloLarga} 160 160)`} className="gc-reloj-turno__alidada">
              <path d="M153 212V58L160 30L167 58V212Z" />
              <path className="gc-reloj-turno__alidada-surco" d="M160 46V196" />
              <rect x="150" y="76" width="20" height="7" rx="2" /><rect x="150" y="124" width="20" height="7" rx="2" />
            </g>
          </g>
          <g className="gc-reloj-turno__eje" aria-hidden="true"><circle cx="160" cy="160" r="15" /><circle cx="160" cy="160" r="9" /><circle cx="160" cy="160" r="3.5" /></g>
        </svg>
      </Esfera>
      <div className="gc-reloj-turno__hora"><strong>{estado.hora}</strong><span>Hora de Chile</span></div>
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
