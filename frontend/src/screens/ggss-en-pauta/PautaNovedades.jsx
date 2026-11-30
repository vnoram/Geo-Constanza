import "../Grupo8Visual.css";
import { Selector } from "../../components/ui/Selector";
import { AnimatePresence } from "framer-motion";
import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import "./PautaVisual.css";
import { useState, useEffect, useRef } from "react";
import { leerSesion } from "../../services/almacenSesion";
import { io } from "socket.io-client";
import { leerDeviceToken } from "../../services/dispositivos";
import { FONT, T } from "../../theme/theme";
import { Badge } from "../../components/ui/Badge";
import { Btn } from "../../components/ui/Btn";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { esRutina, esAutomatica, horaNovedad } from "../../utils/novedades";
import { BusquedaNovedades } from "../../components/ui/BusquedaNovedades";
import { DetalleNovedadModal } from "../supervisor/SupNovedades";
import { NovedadesPorDia } from "../../components/ui/NovedadesPorDia";
import { NovedadMini } from "../../components/ui/NovedadMini";
import { IconoFranja } from "../../components/ui/IconoFranja";
import { api } from "../../services/api";
import { API_URL as API_BASE, SOCKET_URL } from "../../config/api";

const TOKEN_KEY    = "gc_token";
const UMBRAL_PRECISION_NOVEDAD_M = 100;

// Tipos agrupados por urgencia (la urgencia real la asigna el backend según el tipo:
// services/priorizacion.service.js). Los tipos antiguos siguen siendo válidos allí.
const GRUPOS_NOVEDAD = [
  { grupo: "Emergencia", color: T.red,    tipos: ["Robo", "Intrusión", "Incendio", "Agresión", "Emergencia médica"] },
  { grupo: "Anomalía",   color: T.yellow, tipos: ["Falla técnica", "Puerta abierta", "Vandalismo"] },
  { grupo: "Rutina",     color: T.accent, tipos: ["Ronda", "Sin novedad"] },
];

const URGENCIA_COLOR = {
  rojo:     { border: T.red,    badge: "red" },
  amarillo: { border: T.yellow, badge: "yellow" },
  verde:    { border: T.accent, badge: "accent" },
};

function formatFechaHora(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleString("es-CL", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
    timeZone: "America/Santiago",
  });
}

// ─── Modal: Reportar Novedad ─────────────────────────────────────────
function ReportarModal({ onClose, onSuccess }) {
  const [tipo, setTipo]           = useState("");
  const [descripcion, setDesc]    = useState("");
  const [loading, setLoading]     = useState(false);
  const [gpsStatus, setGpsStatus] = useState("idle"); // idle | loading | ok | error
  const [precisionGps, setPrecisionGps] = useState(null);
  const [error, setError]         = useState(null);
  const [foto, setFoto]           = useState(null);
  const [fotoPreview, setFotoPreview] = useState(null);
  const coordsRef                 = useRef(null);

  const handleFoto = (e) => {
    const file = e.target.files[0];
    if (!file) { setFoto(null); setFotoPreview(null); return; }
    if (!file.type.startsWith("image/")) {
      setError("El archivo seleccionado no es una imagen.");
      e.target.value = "";
      return;
    }
    setError(null);
    setFoto(file);
    setFotoPreview(URL.createObjectURL(file));
  };

  // Obtener GPS al abrir el modal
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsStatus("error");
      return;
    }
    setGpsStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        coordsRef.current = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setPrecisionGps(Math.round(pos.coords.accuracy));
        setGpsStatus("ok");
      },
      () => setGpsStatus("error"),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!tipo) { setError("Selecciona el tipo de novedad."); return; }
    if (!descripcion.trim()) { setError("Ingresa una descripción."); return; }

    setLoading(true);
    try {
      if (foto) {
        // Con foto: multipart/form-data directo al mismo endpoint (ya soporta campo "foto")
        const form = new FormData();
        form.append("tipo", tipo);
        form.append("descripcion", descripcion.trim());
        if (coordsRef.current?.lat != null) form.append("latitud", coordsRef.current.lat);
        if (coordsRef.current?.lng != null) form.append("longitud", coordsRef.current.lng);
        if (coordsRef.current?.accuracy != null) form.append("precision_m", coordsRef.current.accuracy);
        form.append("foto", foto);

        const token = leerSesion(TOKEN_KEY);
        const res = await fetch(`${API_BASE}/novedades`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: form,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      } else {
        await api.post("/novedades", {
          tipo,
          descripcion: descripcion.trim(),
          latitud:  coordsRef.current?.lat  ?? null,
          longitud: coordsRef.current?.lng  ?? null,
          precision_m: coordsRef.current?.accuracy ?? null,
        });
      }
      onSuccess();
    } catch (err) {
      setError(err.message || "Error al reportar. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const gpsColors = {
    ok:      { bg: T.accentGhost,  border: T.accent + "44", text: T.accent },
    error:   { bg: T.redGhost,     border: T.red    + "44", text: T.red    },
    loading: { bg: T.yellowGhost,  border: T.yellow + "44", text: T.yellow },
    idle:    { bg: T.yellowGhost,  border: T.yellow + "44", text: T.yellow },
  };
  const gpsStyle = gpsColors[gpsStatus];

  return (
    <Aparecer salida desplazar={false} className="guard-modal-overlay pauta-visual g8-visual" style={{
      position: "fixed", inset: 0, zIndex: 100,
      background: "rgba(14,23,20,0.85)", backdropFilter: "blur(4px)",
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: 16,
    }}>
      <Aparecer salida className="responsive-modal guard-report-modal" style={{
        background: T.bgCard, border: `1px solid ${T.border}`,
        borderRadius: 8, padding: 24, width: "100%", maxWidth: 420,
      }}>
        <div className="guard-card-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <span style={{ fontWeight: 700, fontSize: 16, color: T.text }}>Reportar Novedad</span>
          <button className="touch-target" aria-label="Cerrar" onClick={onClose} style={{
            background: "none", border: "none", color: T.textMut,
            fontSize: 20, cursor: "pointer", lineHeight: 1,
          }}>✕</button>
        </div>

        {/* Indicador GPS */}
        <div style={{
          display: "flex", alignItems: "center", gap: 8, marginBottom: 16,
          padding: "8px 12px", borderRadius: 8,
          background: gpsStyle.bg, border: `1px solid ${gpsStyle.border}`,
        }}>
          <span style={{ fontSize: 13, color: gpsStyle.text }}>
            {gpsStatus === "loading" && "Obteniendo ubicación..."}
            {gpsStatus === "ok"      && `Precisión de tu ubicación: ±${precisionGps} m`}
            {gpsStatus === "error"   && "GPS no disponible — se reportará sin coordenadas"}
            {gpsStatus === "idle"    && "Iniciando GPS..."}
          </span>
        </div>

        {gpsStatus === "ok" && precisionGps > UMBRAL_PRECISION_NOVEDAD_M && (
          <div style={{
            background: T.yellowGhost, border: `1px solid ${T.yellow}44`,
            borderRadius: 8, padding: "8px 12px", marginBottom: 16,
            fontSize: 12, color: T.yellow,
          }}>
            Tu ubicación en este equipo es imprecisa. Usa tu celular o tablet en la instalación.
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Tipo */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: "block", fontSize: 12, color: T.textSec, marginBottom: 6 }}>
              Tipo de Novedad *
            </label>
            <Selector bloque etiqueta="Tipo de Novedad" value={tipo || "__todos__"} onChange={(valor) => setTipo(valor === "__todos__" ? "" : valor)} placeholder="Selecciona un tipo..." opciones={GRUPOS_NOVEDAD.flatMap(g => g.tipos.map(t => ({ valor: t, etiqueta: <span className="g8-opcion" aria-label={t}><span>{t}</span><span className="g8-opcion__grupo" aria-hidden="true" style={{ color: g.color }}>{g.grupo}</span></span> })))} />
          </div>

          {/* Descripción */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: "block", fontSize: 12, color: T.textSec, marginBottom: 6 }}>
              Descripción *
            </label>
            <textarea
              className="touch-target"
              aria-label="Descripción"
              value={descripcion}
              onChange={e => setDesc(e.target.value)}
              placeholder="Describe brevemente lo ocurrido..."
              rows={3}
              style={{
                width: "100%", padding: "10px 12px", resize: "vertical",
                background: T.bgInput, border: `1px solid ${T.border}`,
                borderRadius: 8, color: T.text, fontSize: 14,
                outline: "none", fontFamily: "var(--font-ui)",
                boxSizing: "border-box",
              }}
            />
          </div>

          {/* Foto (opcional) */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: "block", fontSize: 12, color: T.textSec, marginBottom: 6 }}>
              Foto (opcional)
            </label>
            <input
              className="touch-target"
              type="file"
              aria-label="Foto (opcional)"
              accept="image/*"
              onChange={handleFoto}
              style={{
                width: "100%", padding: "8px 12px",
                background: T.bgInput, border: `1px solid ${T.border}`,
                borderRadius: 8, color: T.text, fontSize: 13,
                fontFamily: "var(--font-ui)", boxSizing: "border-box",
              }}
            />
            {fotoPreview && (
              <img
                src={fotoPreview}
                alt="Vista previa"
                style={{
                  marginTop: 8, maxWidth: "100%", maxHeight: 160,
                  borderRadius: 8, border: `1px solid ${T.border}`, display: "block",
                }}
              />
            )}
          </div>

          {error && (
            <div style={{
              marginBottom: 12, padding: "8px 12px", borderRadius: 8,
              background: T.redGhost, color: T.red, fontSize: 13,
            }}>
              {error}
            </div>
          )}

          <div className="guard-modal-actions" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <Btn type="button" variant="ghost" onClick={onClose} disabled={loading}>Cancelar</Btn>
            <Btn loading={loading}>Enviar Reporte</Btn>
          </div>
        </form>
      </Aparecer>
    </Aparecer>
  );
}

// ─── Pantalla principal ──────────────────────────────────────────────
export function PautaNovedades({ user }) {
  const [novedades, setNovedades] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [detalle, setDetalle] = useState(null);
  const [vista, setVista]         = useState("recientes"); // "recientes" | "pendientes" | "libro"
  const socketRef                = useRef(null);

  const cargarNovedades = async () => {
    try {
      const res = await api.get("/novedades");
      // Lo que genera el sistema (sin marcar, marcajes) le llega al guardia como alerta, no como novedad.
      setNovedades((res.data ?? []).filter((n) => !esAutomatica(n)));
    } catch {
      // Mantener lista actual si hay error de red
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarNovedades();

    const socket = io(SOCKET_URL, { auth: (cb) => cb({ deviceToken: leerDeviceToken(), token: leerSesion("gc_token") }), transports: ["websocket"] });
    socketRef.current = socket;

    if (user?.instalacion_asignada_id) {
      socket.emit("join:instalacion", user.instalacion_asignada_id);
    }

    // El libro es de la instalación: cualquier novedad nueva, resuelta, escalada o registro automático recarga la lista.
    ["novedad:nueva", "novedad:cambio", "novedad:asignada", "novedad:escalada"].forEach((ev) => socket.on(ev, () => cargarNovedades()));
    // Respaldo si el socket se cayó mientras la pestaña estaba en segundo plano.
    const alVolver = () => { if (document.visibilityState === "visible") cargarNovedades(); };
    document.addEventListener("visibilitychange", alVolver);

    return () => { document.removeEventListener("visibilitychange", alVolver); socket.disconnect(); };
  }, [user?.instalacion_asignada_id]);

  const handleSuccess = () => {
    setShowModal(false);
    cargarNovedades();
  };

  const hace12h     = Date.now() - 12 * 60 * 60 * 1000;
  // Rondas y registros de rutina van aparte (Libro de rondas); no cuentan como incidencia
  // Recientes y Pendientes son lo que él reportó; el Libro es el de toda la instalación y recibe cada novedad al instante.
  const incidencias = novedades.filter(n => !esRutina(n) && (!user?.id || n.usuario?.id === user.id));
  const pendientes  = incidencias.filter(n => n.estado !== "resuelta");
  const recientes   = incidencias.filter(n => new Date(n.created_at).getTime() >= hace12h);
  const visibles    = vista === "libro" ? novedades
                    : vista === "recientes" ? recientes
                    : pendientes;

  return (
    <Aparecer className="guard-screen pauta-visual g8-visual">
      <SectionHeader
        title="Novedades"
        sub="Reporta incidencias durante tu turno"
        action={{ label: "+ Reportar", onClick: () => setShowModal(true) }}
      />

      {loading && (
        <Esqueleto filas={3} alto={64} />
      )}

      <div role="tablist" style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {[
          { id: "recientes",  label: "Recientes",  count: recientes.length },
          { id: "pendientes", label: "Pendientes", count: pendientes.length },
          { id: "libro",      label: "Libro", count: novedades.length },
        ].map(t => {
          const activo = vista === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={activo}
              className="touch-target gc-tab-btn"
              onClick={() => setVista(t.id)}
              style={{
                padding: "8px 14px", borderRadius: 8, cursor: "pointer",
                fontSize: 13, fontWeight: 700, fontFamily: "var(--font-ui)",
                background: activo ? T.focusGhost : "transparent",
                color: activo ? T.focusStrong : T.textSec,
                border: `1px solid ${activo ? T.borderFocus : T.border}`,
              }}
            >
              {t.label} ({t.count})
            </button>
          );
        })}
      </div>

      {vista === "libro" ? (
        <BusquedaNovedades key={vista} items={visibles} onAbrir={setDetalle} filtrosActivos={["categoria", "urgencia"]} mostrarGuardia={false}>
        <NovedadesPorDia items={visibles} semanal tabla={{ onAbrir: setDetalle, mostrarGuardia: false }} vacio="No hay novedades en las últimas 12 h." render={(n, { compacta }) => {
          const urgencia = n.urgencia ?? "verde";
          const colors   = URGENCIA_COLOR[urgencia] ?? URGENCIA_COLOR.verde;
          if (compacta) return <Aparecer key={n.id} grupo="PautaNovedades:compactas" className="g8-novedad-compacta"><NovedadMini n={n} /></Aparecer>;
          return (
            <Aparecer grupo="PautaNovedades.jsx:15382" className="guard-card nov-card nov-card--sinfoto" key={n.id} style={{
              background: T.bgCard, border: `1px solid ${T.border}`,
              borderLeft: `3px solid ${colors.border}`,
              borderRadius: 8, padding: 14,
            }}>
              <div className="nov-card__body">
              <div className="guard-card-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <span style={{
                    fontFamily: FONT.mono, fontWeight: 800, fontSize: 16, color: T.text, whiteSpace: "nowrap",
                    background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "3px 8px",
                  }}>{horaNovedad(n.created_at)}</span>
                  <span style={{ fontWeight: 700, fontSize: 14, color: T.text }}>{n.tipo}</span>
                  <IconoFranja fecha={n.created_at} />
                </span>
                <Badge color={colors.badge}>{urgencia}</Badge>
              </div>
              <div style={{ fontSize: 12, color: T.textMut, marginBottom: 6 }}>
                {formatFechaHora(n.created_at)} · {n.descripcion}
              </div>
              {n.estado === "resuelta" && n.fecha_atencion && (
                <div style={{ fontSize: 12, color: T.textMut, marginBottom: 6 }}>
                  Resuelta el {formatFechaHora(n.fecha_atencion)}
                  {n.comentario_cierre ? ` · ${n.comentario_cierre}` : ""}
                </div>
              )}
              </div>
              <div className="nov-card__pie">
                <div className="nov-card__estado" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  {!esRutina(n) && (
                    <Badge color={n.estado === "abierta" ? "yellow" : n.estado === "escalada" ? "red" : "accent"}>
                      {n.estado}
                    </Badge>
                  )}
                  {n.gps_dentro_rango === false && (
                    <Badge color="yellow">GPS fuera de rango</Badge>
                  )}
                </div>
              </div>
            </Aparecer>
          );
        }} />
        </BusquedaNovedades>
      ) : (
      <NovedadesPorDia items={visibles} semanal={false} vacio={vista === "pendientes" ? "No tienes novedades pendientes." : "No hay novedades en las últimas 12 h."} render={(n, { compacta }) => {
        const urgencia = n.urgencia ?? "verde";
        const colors   = URGENCIA_COLOR[urgencia] ?? URGENCIA_COLOR.verde;
        if (compacta) return <Aparecer key={n.id} grupo="PautaNovedades:compactas" className="g8-novedad-compacta"><NovedadMini n={n} /></Aparecer>;
        return (
          <Aparecer grupo="PautaNovedades.jsx:15382" className="guard-card nov-card nov-card--sinfoto" key={n.id} style={{
            background: T.bgCard, border: `1px solid ${T.border}`,
            borderLeft: `3px solid ${colors.border}`,
            borderRadius: 8, padding: 14,
          }}>
            <div className="nov-card__body">
            <div className="guard-card-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <span style={{
                  fontFamily: FONT.mono, fontWeight: 800, fontSize: 16, color: T.text, whiteSpace: "nowrap",
                  background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "3px 8px",
                }}>{horaNovedad(n.created_at)}</span>
                <span style={{ fontWeight: 700, fontSize: 14, color: T.text }}>{n.tipo}</span>
                <IconoFranja fecha={n.created_at} />
              </span>
              <Badge color={colors.badge}>{urgencia}</Badge>
            </div>
            <div style={{ fontSize: 12, color: T.textMut, marginBottom: 6 }}>
              {formatFechaHora(n.created_at)} · {n.descripcion}
            </div>
            {n.estado === "resuelta" && n.fecha_atencion && (
              <div style={{ fontSize: 12, color: T.textMut, marginBottom: 6 }}>
                Resuelta el {formatFechaHora(n.fecha_atencion)}
                {n.comentario_cierre ? ` · ${n.comentario_cierre}` : ""}
              </div>
            )}
            </div>
            <div className="nov-card__pie">
              <div className="nov-card__estado" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                {!esRutina(n) && (
                  <Badge color={n.estado === "abierta" ? "yellow" : n.estado === "escalada" ? "red" : "accent"}>
                    {n.estado}
                  </Badge>
                )}
                {n.gps_dentro_rango === false && (
                  <Badge color="yellow">GPS fuera de rango</Badge>
                )}
              </div>
            </div>
          </Aparecer>
        );
      }} />
      )}

      <AnimatePresence>{detalle && (
        <DetalleNovedadModal novedad={novedades.find((x) => x.id === detalle.id) ?? detalle} onClose={() => setDetalle(null)} />
      )}</AnimatePresence>

      <AnimatePresence>{showModal && (
        <ReportarModal
          onClose={() => setShowModal(false)}
          onSuccess={handleSuccess}
        />
      )}</AnimatePresence>
    </Aparecer>
  );
}
