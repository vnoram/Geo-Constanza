import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { T } from "../../theme/theme";
import { Icon } from "./Icon";
import { API_URL as API_BASE } from "../../config/api";
import { ESTADO_TURNO, COLOR_URGENCIA, horaChile } from "../../utils/fichaInstalacion";

const fechaCorta = (iso) => new Date(iso).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
const ESTADO_NOVEDAD = { abierta: "Abierta", en_atencion: "En atención", escalada: "Escalada" };

// Instalación seleccionada en el mapa: pide GET /instalaciones/:id/resumen una vez y muestra dos tarjetas
// separadas, la ficha (datos, turnos de hoy, supervisión) y las novedades abiertas, que son un acceso directo:
// al pulsar una se llama `onAbrirNovedad(id)`; `onAbrirNovedad(null)` solo lleva a la pantalla de novedades.
// Sin `onAbrirNovedad` la lista se muestra sin enlaces.
export function PanelInstalacion({ inst, color, token, onCerrar, onAbrirNovedad }) {
  const [estado, setEstado] = useState({ id: null, data: null, error: false });

  useEffect(() => {
    let vigente = true;
    fetch(`${API_BASE}/instalaciones/${encodeURIComponent(inst.id)}/resumen`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(({ data }) => { if (vigente) setEstado({ id: inst.id, data, error: false }); })
      .catch(() => { if (vigente) setEstado({ id: inst.id, data: null, error: true }); });
    return () => { vigente = false; };
  }, [inst.id, token]);

  // El resultado vale solo para la instalación que lo pidió; al cambiar de instalación vuelve a "cargando".
  const listo = estado.id === inst.id;
  const data = listo ? estado.data : null;
  // Si la pantalla trae un hueco propio (columna de gráficos), las novedades se muestran allí; si no, bajo la ficha.
  const slot = document.getElementById("slot-novedades-instalacion");
  const novedades = (d) => <NovedadesInstalacion nov={d.novedades_abiertas} onAbrir={onAbrirNovedad} />;

  return (
    <div className="ficha-pila">
      <FichaInstalacion inst={inst} color={color} data={data} cargando={!listo} error={listo && estado.error} onCerrar={onCerrar} />
      {data && (slot ? createPortal(novedades(data), slot) : novedades(data))}
    </div>
  );
}

function FichaInstalacion({ inst, color, data, cargando, error, onCerrar }) {
  const lugar = [inst.direccion, inst.comuna].filter(Boolean).join(", ") || "—";
  const sups = data?.supervisores ?? [];
  const turnos = data?.turnos_hoy ?? [];
  const sinMarcar = turnos.filter((t) => t.estado === "faltante").length;
  const nNov = data?.novedades_abiertas?.total ?? 0;

  return (
    <section aria-label={`Ficha de ${inst.nombre}`} className="ficha" style={{ borderLeftColor: color }}>
      <div className="ficha__cab">
        <div>
          <div className="ficha__nombre">{inst.nombre}</div>
          <div className="ficha__lugar">{lugar}</div>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar ficha" className="ficha__cerrar"><Icon name="x" size={18} /></button>
      </div>
      <div className="ficha__chips">
        {inst.tipo_recinto && <span className="ficha__chip" style={{ color, borderColor: color }}>{inst.tipo_recinto}</span>}
        {inst.nivel_criticidad && <span className={`ficha__chip${inst.nivel_criticidad === "Alta" ? " ficha__chip--ambar" : ""}`}>Criticidad {inst.nivel_criticidad}</span>}
        <span className="ficha__chip">Radio {inst.radio_geofence_m ?? 100} m</span>
      </div>

      {cargando && <div className="ficha__nota">Cargando ficha…</div>}
      {error && <div className="ficha__nota ficha__nota--ambar">No se pudo cargar la ficha.</div>}

      {data && (
        <>
          <div className="ficha__cifras">
            <div><b>{turnos.length}</b><small>Turnos hoy</small></div>
            <div className={sinMarcar ? "ficha__cifra--ambar" : ""}><b>{sinMarcar}</b><small>Sin marcar</small></div>
            <div className={nNov ? "ficha__cifra--ambar" : ""}><b>{nNov}</b><small>Novedades abiertas</small></div>
          </div>

          <h3 className="ficha__titulo">De turno hoy</h3>
          {turnos.length === 0
            ? <div className="ficha__nota">Sin turnos programados</div>
            : turnos.map((t) => {
              const e = ESTADO_TURNO[t.estado] ?? ESTADO_TURNO.por_iniciar;
              return (
                <div key={t.turno_id} className="ficha__fila" style={{ borderLeftColor: e.color }}>
                  <div className="ficha__fila-main">
                    <b>{t.guardia}</b>
                    <small>{t.hora_inicio} – {t.hora_fin}{t.hora_entrada ? ` · entró ${horaChile(t.hora_entrada)}` : ""}</small>
                  </div>
                  <span className="ficha__estado" style={{ color: e.color }}>{e.texto}</span>
                </div>
              );
            })}

          <h3 className="ficha__titulo">Supervisión</h3>
          {sups.length
            ? sups.map((n) => (
              <div key={n} className="ficha__fila ficha__fila--sup">
                <div className="ficha__fila-main"><b>{n}</b><small>Supervisor asignado</small></div>
              </div>
            ))
            : <div className="ficha__nota">Sin supervisor asignado</div>}
        </>
      )}
    </section>
  );
}

function NovedadesInstalacion({ nov, onAbrir }) {
  const restantes = nov.total - nov.ultimas.length;
  return (
    <section aria-label="Novedades abiertas de la instalación" className="ficha ficha--nov">
      <h3 className="ficha__titulo ficha__titulo--primero">Novedades abiertas · {nov.total}</h3>
      {nov.total === 0 && <div className="ficha__nota">Ninguna</div>}
      {nov.ultimas.map((n) => {
        const color = COLOR_URGENCIA[n.urgencia] ?? T.textMut;
        const contenido = (
          <>
            <div className="ficha__fila-main">
              <b>#{n.numero} {n.tipo}</b>
              <small>{ESTADO_NOVEDAD[n.estado] ?? n.estado} · {fechaCorta(n.created_at)}</small>
            </div>
            {onAbrir && <Icon name="chevron-right" size={16} color={T.focusText} />}
          </>
        );
        return onAbrir
          ? <button key={n.id} type="button" className="ficha__fila ficha__fila--btn gc-novedad-acceso" style={{ borderLeftColor: color }} onClick={() => onAbrir(n.id)}
              aria-label={`Abrir novedad ${n.numero}: ${n.tipo}`}>{contenido}</button>
          : <div key={n.id} className="ficha__fila" style={{ borderLeftColor: color }}>{contenido}</div>;
      })}
      {restantes > 0 && (onAbrir
        ? <button type="button" className="ficha__mas gc-novedad-acceso" onClick={() => onAbrir(null)}>y {restantes} más · ver en Novedades ›</button>
        : <div className="ficha__nota">y {restantes} más</div>)}
    </section>
  );
}
