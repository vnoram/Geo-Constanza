import { useEffect, useMemo, useState } from "react";
import { T } from "../../theme/theme";
import { arcoAstrolabio, estadoRelojTurno, intervaloRelojTurno, minutosAnticipo, progresoHora, puntoAstrolabio, puntoReloj } from "../../utils/relojTurno";
import "./RelojTurno.css";

const GRADUACIONES = Array.from({ length: 37 }, (_, i) => i); // 0°→90°→0°, una marca cada 5°
const grados = (k) => (k <= 18 ? k : 36 - k) * 5;
const ETIQUETAS = GRADUACIONES.filter(k => grados(k) >= 10 && grados(k) % 10 === 0);
// Perfil de la alidada (mitad): [distancia al eje, semiancho]. Ancha en el cubo, afinada y con escalones hacia la punta.
const PERFIL = [[0, 10], [16, 8], [34, 5.5], [52, 5], [60, 8.5], [66, 5], [74, 5], [82, 10], [90, 4.5], [98, 4], [104, 8], [110, 3.5], [124, 2.5], [138, 0]];
const DESFASE = 8; // las dos flechas son paralelas pero no están en la misma línea
const brazo = (perfil) => {
  const pts = [
    ...perfil.map(([d, w]) => [160 + DESFASE + w, 160 - d]),
    ...[...perfil].reverse().map(([d, w]) => [160 + DESFASE - w, 160 - d]).slice(1),
  ];
  return `M${pts.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
};
const BRAZO = brazo([[-12, 10], ...PERFIL]);
// El brazo inferior termina antes de la cúpula para no tapar la palabra grabada.
const BRAZO_CORTO = brazo([[-12, 10], [0, 10], [16, 8], [34, 5.5], [52, 5], [60, 8], [68, 4], [78, 0]]);
const PINULA = "M-21 -2L-18 -6.5L-12 -3.5H12L18 -6.5L21 -2V2L18 6.5L12 3.5H-12L-18 6.5L-21 2Z";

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
export function RelojTurno({ turno, finalizado = false, accion = null, marcaje = null, leyenda = true }) {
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
  // Aguja pequeña: recorre el atraso mientras no se marca y se queda en la hora de marca.
  const entradaP = progresoHora(intervalo, marcaje?.hora_entrada);
  const marcado = entradaP !== null;
  const seguimiento = marcado ? entradaP : Math.min(estado.progreso, 1);
  const atrasado = marcado ? (marcaje.minutos_retraso > 0 || marcaje.estado === "tardio") : estado.progreso > 0 && !finalizado;
  const anguloMin = (1080 + 720 * seguimiento) / 4;
  const anticipo = minutosAnticipo(intervalo, marcaje?.hora_entrada);
  const salidaP = progresoHora(intervalo, marcaje?.hora_salida);
  const marca = (p) => (1080 + 720 * Math.min(p, 1)) / 4;
  const anguloLarga = (1080 + 720 * Math.min(avance, 1.5)) / 4;
  const R = 148; // pista de avance, por fuera del cuerpo
  const resumen = `Hora de Chile ${estado.hora}. Turno de ${turno.hora_inicio} a ${turno.hora_fin}${intervalo.finMin >= 1440 ? " del día siguiente" : ""}. ${estado.etiqueta}${estado.valor ? `: ${estado.valor}` : ""}.`;
  return (
    <div className="gc-reloj-turno" data-fase={estado.fase} data-cargando={accion?.cargando ? "" : undefined} style={{ "--gc-reloj-programado": T.focusText }}>
      <Esfera accion={accion}>
        <svg className="gc-reloj-turno__svg" viewBox="-72 -26 464 342" role="img" aria-label={resumen}>
          <defs>
            <clipPath id="gc-astro-cuerpo"><circle cx="160" cy="160" r="139" /></clipPath>
            <linearGradient id="gc-astro-metal" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#B9B08A" /><stop offset=".45" stopColor="#8F896A" /><stop offset="1" stopColor="#686A52" />
            </linearGradient>
          </defs>
          <g className="gc-reloj-turno__trono" aria-hidden="true">
            <circle cx="160" cy="-4" r="14" />
            <path d="M160 6L170 12L174 24H146L150 12Z" />
            <path d="M139 26Q160 16 181 26L176 34H144Z" />
          </g>
          <g className="gc-reloj-turno__limbo" aria-hidden="true">
            <circle className="gc-reloj-turno__limbo-aro" cx="160" cy="160" r="126" />
            <circle className="gc-reloj-turno__limbo-filo" cx="160" cy="160" r="140" />
            <circle className="gc-reloj-turno__limbo-filo" cx="160" cy="160" r="112" />
          </g>
          <g className="gc-reloj-turno__calado" aria-hidden="true">
            <rect x="152" y="48" width="16" height="224" />
            <rect x="48" y="152" width="224" height="16" />
            <path className="gc-reloj-turno__contrapeso" clipPath="url(#gc-astro-cuerpo)" d="M80 272A80 80 0 0 1 240 272V310H80Z" />
            <path className="gc-reloj-turno__contrapeso-filo" clipPath="url(#gc-astro-cuerpo)" d="M90 290V272A70 70 0 0 1 230 272V290" />
          </g>
          <g className="gc-reloj-turno__medallon" aria-hidden="true">
            <circle cx="160" cy="254" r="33" />
            <circle cx="160" cy="254" r="28" />
            <text className="gc-reloj-turno__grabado-luz" x="160.5" y={(accion?.subetiqueta ? 251 : 254) + 0.8} textAnchor="middle" dominantBaseline="central">{accion?.etiqueta || (finalizado ? "Fin" : "Turno")}</text>
            <text x="160" y={accion?.subetiqueta ? 251 : 254} textAnchor="middle" dominantBaseline="central">{accion?.etiqueta || (finalizado ? "Fin" : "Turno")}</text>
            {accion?.subetiqueta && <text className="gc-reloj-turno__medallon-sub" x="160" y="265" textAnchor="middle">{accion.subetiqueta}</text>}
          </g>
          <g className="gc-reloj-turno__graduacion" aria-hidden="true">
            {GRADUACIONES.map(i => {
              const g = grados(i), mayor = g % 30 === 0 ? 2 : g % 10 === 0 ? 1 : 0;
              const a = puntoReloj(1080 + 720 * i / 36, 139 - 4 - mayor * 3);
              const b = puntoReloj(1080 + 720 * i / 36, 139);
              return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
            })}
          </g>
          <g className="gc-reloj-turno__escala" aria-hidden="true">
            {ETIQUETAS.map(k => { const t = puntoAstrolabio(k / 36, 121); return <text key={k} x={t.x} y={t.y} textAnchor="middle" dominantBaseline="central" transform={`rotate(${(1080 + 720 * k / 36) / 4 % 360} ${t.x} ${t.y})`}>{grados(k)}</text>; })}
          </g>
          <path className="gc-reloj-turno__programado" d={arcoAstrolabio(0, 1, R)} />
          {seguimiento > 0 && <path className={`gc-reloj-turno__seguimiento gc-reloj-turno__seguimiento--${atrasado ? "atraso" : "puntual"}`} d={arcoAstrolabio(0, seguimiento, R)} />}
          {anticipo > 0 && <path className="gc-reloj-turno__anticipo" d={arcoAstrolabio(-anticipo / (intervalo.finMin - intervalo.inicioMin), 0, R)} />}
          {estado.excedido && <path className="gc-reloj-turno__exceso" d={arcoAstrolabio(1, 1 + estado.progresoExceso, R)} />}
          {marcado && <g className={`gc-reloj-turno__marca gc-reloj-turno__marca--${atrasado ? "atraso" : "puntual"}`} transform={`rotate(${marca(entradaP)} 160 160)`} aria-hidden="true"><path d="M160 8L153 -4H167Z" /></g>}
          {salidaP !== null && <g className="gc-reloj-turno__marca gc-reloj-turno__marca--salida" transform={`rotate(${marca(salidaP)} 160 160)`} aria-hidden="true"><path d="M160 8L153 -4H167Z" /></g>}
          <g className="gc-reloj-turno__extremos">
            <line x1="-4" y1="160" x2="12" y2="160" /><line x1="308" y1="160" x2="324" y2="160" />
            <text x="-8" y="160" textAnchor="end" dominantBaseline="central">{turno.hora_inicio}</text>
            <text x="328" y="160" dominantBaseline="central">{turno.hora_fin}</text>
          </g>
          <circle className="gc-reloj-turno__ahora" cx={punto.x} cy={punto.y} r="6" />
          <g className="gc-reloj-turno__aguja-larga" aria-hidden="true">
            <g transform={`rotate(${anguloLarga} 160 160)`} className="gc-reloj-turno__alidada">
              {[0, 180].map(giro => (
                <g key={giro} transform={`rotate(${giro} 160 160)`}>
                  <path d={giro ? BRAZO_CORTO : BRAZO} />
                  <path className="gc-reloj-turno__alidada-surco" d={`M${160 + DESFASE} 150V${giro ? 90 : 32}`} />
                  <g className="gc-reloj-turno__pinula" transform={`translate(${160 + DESFASE} 104)`}>
                    <path d={PINULA} />
                    <circle cx="0" cy="0" r="1.8" />
                  </g>
                </g>
              ))}
            </g>
          </g>
          <g className="gc-reloj-turno__aguja-fina" aria-hidden="true">
            <g transform={`rotate(${anguloMin} 160 160)`} className="gc-reloj-turno__minutero"><line x1="160" y1="184" x2="160" y2="84" /><circle cx="160" cy="84" r="3.2" /></g>
          </g>
          <g className="gc-reloj-turno__eje" aria-hidden="true"><circle cx="160" cy="160" r="15" /><circle cx="160" cy="160" r="9" /><circle cx="160" cy="160" r="3.5" /></g>
        </svg>
      </Esfera>
      <div className="gc-reloj-turno__hora"><strong>{estado.hora}</strong><span>Hora de Chile</span></div>
      <div className="gc-reloj-turno__contador" role="status">
        <span>{estado.etiqueta}</span>{estado.valor && <strong>{estado.valor}</strong>}
      </div>
      {accion?.nota && <div className="gc-reloj-turno__nota" role="status">{accion.nota}</div>}
      {leyenda && <div className="gc-reloj-turno__leyenda" aria-hidden="true">
        <span><i className="gc-reloj-turno__clave--programado" />Horario</span>
        {(marcado || seguimiento > 0) && <span><i className={atrasado ? "gc-reloj-turno__clave--atraso" : "gc-reloj-turno__clave--puntual"} />{atrasado ? "Atraso" : "Entrada a tiempo"}</span>}
        {salidaP !== null && <span><i className="gc-reloj-turno__clave--salida" />Salida</span>}
        {anticipo > 0 && <span><i className="gc-reloj-turno__clave--anticipo" />Entrada anticipada · {anticipo} min</span>}
        {estado.excedido && <span><i className="gc-reloj-turno__clave--exceso" />Excedido</span>}
      </div>}
    </div>
  );
}
