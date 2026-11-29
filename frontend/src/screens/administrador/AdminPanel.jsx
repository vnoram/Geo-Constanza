import "../../components/ui/Grupo9Visual.css";
import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import "../PanelesCentral.css";
import { useState, useEffect, useRef, memo } from "react";
import { leerSesion } from "../../services/almacenSesion";
import { io } from "socket.io-client";
import { leerDeviceToken } from "../../services/dispositivos";
import { T, FONT } from "../../theme/theme";
import { KPI } from "../../components/ui/KPI";
import { SubHeader } from "../../components/ui/SubHeader";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { useAuth } from "../../context/authCtx";
import { cacheRead, cacheWrite, CACHE_KEYS } from "../../utils/cache";
import { API_URL as API_BASE, SOCKET_URL } from "../../config/api";
import { CARTO_TILE_URL, CARTO_TILE_OPTIONS } from "../../config/maps";
import { PanelInstalacion } from "../../components/ui/FichaInstalacion";
import { iconoInstalacion, iniciarAnillos, COLORES_ANILLO } from "../../utils/anilloNovedades";

// ─── ESTILOS POPUP LEAFLET ───────────────────────────────────────
const LEAFLET_STYLES = `
  .gc-popup .leaflet-popup-content-wrapper {
    background:#1C2E28;border:1px solid #2C4038;color:#F3EFE6;
    border-radius:10px;box-shadow:0 4px 24px rgba(0,0,0,.6);
    font-family:var(--font-ui);font-size:13px;
  }
  .gc-popup .leaflet-popup-tip { background:#1C2E28; }
  .gc-popup .leaflet-popup-close-button { color:#7C8F85 !important; }
  .gc-popup-warn .leaflet-popup-content-wrapper {
    background:#0E1714;border:1px solid #FFBE2E44;color:#F0A35E;
    border-radius:10px;font-family:var(--font-ui);font-size:12px;
  }
  .gc-popup-warn .leaflet-popup-tip { background:#0E1714; }
  .leaflet-control-attribution { display:none !important; }
  .leaflet-control-zoom a {
    background:#1C2E28 !important;border-color:#2C4038 !important;color:#A8B7AE !important;
  }
  .leaflet-control-zoom a:hover { background:#22372F !important;color:#3E9A72 !important; }
  .leaflet-tile-pane .leaflet-tile {
    filter: invert(100%) hue-rotate(180deg) brightness(78%) contrast(92%) saturate(70%) !important;
  }
`;

// ─── LEAFLET CDN ─────────────────────────────────────────────────
function useLeafletCDN(onReady) {
  useEffect(() => {
    if (window.L) { onReady(); return; }
    if (!document.getElementById("leaflet-css")) {
      const css = document.createElement("link");
      css.id = "leaflet-css"; css.rel = "stylesheet";
      css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(css);
    }
    const s = document.createElement("script");
    s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    s.onload  = () => onReady();
    s.onerror = () => console.error("[Leaflet] Error al cargar CDN");
    document.head.appendChild(s);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

// ─── MAPA DE INSTALACIONES ───────────────────────────────────────
const MapaInstalaciones = memo(function MapaInstalaciones({ token, ultimaUbicacion, guardiasIniciales = {}, onAbrirNovedad }) {
  const containerRef         = useRef(null);
  const mapRef               = useRef(null);
  const guardiasRef          = useRef({});
  const detenerAnillosRef    = useRef(null);
  // Capturar en ref para no relanzar el efecto de init cuando cambie el prop
  const guardiasInicialesRef = useRef(guardiasIniciales);
  const [mapReady,  setMapReady]  = useState(false);
  const [cargando,  setCargando]  = useState(true);
  const [sel,       setSel]       = useState(null);

  useLeafletCDN(() => setMapReady(true));

  useEffect(() => {
    if (!mapReady || !containerRef.current || mapRef.current) return;
    if (!document.getElementById("gc-map-styles")) {
      const el = document.createElement("style");
      el.id = "gc-map-styles"; el.textContent = LEAFLET_STYLES;
      document.head.appendChild(el);
    }
    const L   = window.L;
    const map = L.map(containerRef.current, { center: [-33.45, -70.65], zoom: 12, attributionControl: false });
    L.tileLayer(CARTO_TILE_URL, CARTO_TILE_OPTIONS).addTo(map);
    mapRef.current = map;

    fetch(`${API_BASE}/instalaciones`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        const lista = Array.isArray(data) ? data : (data.data ?? []);
        const pts = [];
        const marcadores = {};
        lista.forEach((inst) => {
          if (!inst.latitud || !inst.longitud) return;
          pts.push([inst.latitud, inst.longitud]);
          const col = colorTipo(inst.tipo_recinto);
          // Al hacer clic se muestra la ficha; el anillo indica novedades abiertas (se refresca solo).
          const marcador = L.marker([inst.latitud, inst.longitud], { icon: iconoInstalacion(L, col) })
            .addTo(map)
            .on("click", () => setSel({ inst, col }));
          marcadores[inst.id] = { marker: marcador, col: col, urgencia: null };
          L.circle([inst.latitud, inst.longitud], {
            radius: inst.radio_geofence_m ?? 100, color: col,
            fillColor: col, fillOpacity: 0.06, weight: 1.5, dashArray: "4 4",
          }).addTo(map);
        });
        if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 14 });
        if (mapRef.current === map) detenerAnillosRef.current = iniciarAnillos({ L, apiBase: API_BASE, token, marcadores });

        // Trazar ubicaciones de guardias persistidas en caché (marcadores semitransparentes)
        Object.values(guardiasInicialesRef.current).forEach((ub) => {
          const { guardia_id, latitud, longitud, estado, hora } = ub;
          if (!latitud || !longitud) return;
          const color = estado === "tardio" ? "#F0A35E" : "#3E9A72";
          const icon = L.divIcon({
            html: `<div style="width:9px;height:9px;background:${color};border:2px solid #0E1714;border-radius:50%;opacity:0.55;box-shadow:0 0 6px ${color};"></div>`,
            className: "", iconSize: [9, 9], iconAnchor: [4, 4],
          });
          const t = hora ? new Date(hora).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" }) : "—";
          guardiasRef.current[guardia_id] = L.marker([latitud, longitud], { icon })
            .addTo(map)
            .bindPopup(
              `<b>Última ubicación conocida</b><br>Hora: ${t}<br><span style="color:${color};font-size:10px">${estado === "tardio" ? "Tardío" : "A tiempo"} (sesión anterior)</span>`,
              { className: estado === "tardio" ? "gc-popup-warn" : "gc-popup" },
            );
        });
      })
      .catch((e) => console.error("[Mapa] Error cargando instalaciones:", e))
      .finally(() => setCargando(false));

    return () => { detenerAnillosRef.current?.(); detenerAnillosRef.current = null; map.remove(); mapRef.current = null; };
  }, [mapReady, token]);

  useEffect(() => {
    if (!ultimaUbicacion || !mapRef.current || !window.L) return;
    const L = window.L;
    const { guardia_id, latitud, longitud, estado, hora } = ultimaUbicacion;
    guardiasRef.current[guardia_id]?.remove();
    const color = estado === "tardio" ? "#F0A35E" : "#3E9A72";
    const icon = L.divIcon({
      html: `<div style="width:10px;height:10px;background:${color};border:2px solid #0E1714;border-radius:50%;box-shadow:0 0 8px ${color};"></div>`,
      className: "", iconSize: [10, 10], iconAnchor: [5, 5],
    });
    const t = new Date(hora).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
    guardiasRef.current[guardia_id] = L.marker([latitud, longitud], { icon })
      .addTo(mapRef.current)
      .bindPopup(`<b>Guardia detectado</b><br>Entrada: ${t}<br><span style="color:${color}">${estado === "tardio" ? "Tardío" : "A tiempo"}</span>`,
        { className: estado === "tardio" ? "gc-popup-warn" : "gc-popup" })
      .openPopup();
  }, [ultimaUbicacion]);

  return (
    <div className="g9-mapa-layout" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start", marginBottom: 20 }}>
      {/* Ficha de la instalación elegida: en pantalla ancha ocupa el espacio libre a la izquierda de la leyenda */}
      {sel && (
        <div className="admin-map-ficha">
          <PanelInstalacion inst={sel.inst} color={sel.col} token={token} onCerrar={() => setSel(null)} onAbrirNovedad={onAbrirNovedad} />
        </div>
      )}
      {/* Leyenda a la izquierda, ordenada por prioridad */}
      <div className="admin-map-legend" style={{
        flex: "0 0 150px", display: "flex", flexDirection: "column", gap: 7, fontSize: 12, color: T.textSec,
        background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: 8, padding: "10px 12px",
      }}>
        <div style={{ fontSize: 11, color: T.focusText, letterSpacing: 0.5, textTransform: "uppercase" }}>Instalaciones</div>
        {ORDEN_TIPOS.map((t) => (
          <span key={t}><span style={{ color: COLOR_TIPO[t] }}>●</span> {t}</span>
        ))}
        <div style={{ fontSize: 11, color: T.focusText, letterSpacing: 0.5, textTransform: "uppercase", marginTop: 6 }}>Guardias</div>
        <span><span style={{ color: T.accent }}>●</span> A tiempo</span>
        <span><span style={{ color: T.yellow }}>●</span> Tardío</span>
        <div style={{ fontSize: 11, color: T.focusText, letterSpacing: 0.5, textTransform: "uppercase", marginTop: 6 }}>Anillo</div>
        <span><span style={{ color: COLORES_ANILLO.rojo }}>◯</span> Crítica</span>
        <span><span style={{ color: COLORES_ANILLO.amarillo }}>◯</span> Media</span>
        <span><span style={{ color: COLORES_ANILLO.sinmarcar }}>◌</span> GGSS sin marcar</span>
      </div>
      <div style={{ position: "relative", flex: "1 1 500px", minWidth: 0 }}>
        {cargando && (
          <div className="g9-mapa-carga"><Esqueleto filas={1} alto={240} /></div>
        )}
        <div ref={containerRef} className="central-map" role="region" aria-label="Mapa de instalaciones y guardias" aria-busy={cargando} style={{ borderRadius: 8, overflow: "hidden", border: `1px solid ${T.border}`, background: "#0E1714" }} />
      </div>
    </div>
  );
});

// Color del punto según tipo de recinto (paleta suave)
const COLOR_TIPO = {
  "Comercial":        "#4FA3D9",
  "Corporativo":      "#C9C4B5",
  "Residencial":      "#3E9A72",
  "Industrial":       "#E0A24A",
  "Institucional":    "#D9708F",
  "Centro operativo": "#8B7FD6",
};
// Orden de la leyenda: de mayor a menor prioridad operativa
const ORDEN_TIPOS = ["Centro operativo", "Industrial", "Institucional", "Corporativo", "Comercial", "Residencial"];
const colorTipo = (t) => COLOR_TIPO[t] ?? "#3E9A72";

// ─── GRÁFICO DE BARRAS SVG ───────────────────────────────────────
function GraficoBarras({ data }) {
  const H = 80, slotW = 28, gap = 7;
  const max  = Math.max(...data.map((d) => d.total), 1);
  const svgW = data.length * (slotW + gap) - gap;

  return (
    <svg className="g9-barras" role="img" aria-label="Novedades de los últimos siete días"
      width="100%" height={H + 24}
      viewBox={`0 0 ${svgW} ${H + 24}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ overflow: "visible" }}
    >
      {data.map((d, i) => {
        const x    = i * (slotW + gap);
        const h    = d.total > 0 ? Math.max((d.total / max) * H, 4) : 2;
        const y    = H - h;
        const color = d.rojo > 0 ? "#E86A2A" : d.amarillo > 0 ? "#F0A35E" : "#3E9A72";
        return (
          <g key={d.fecha}>
            <rect x={x} y={y} width={slotW} height={h} fill={color} opacity={0.85} rx={3} />
            {d.total === 0 && <rect x={x} y={H - 2} width={slotW} height={2} fill="#2C4038" rx={1} />}
            <text x={x + slotW / 2} y={H + 14} textAnchor="middle" fontSize="7" fill="#7C8F85">{d.label}</text>
            {d.total > 0 && (
              <text x={x + slotW / 2} y={y - 4} textAnchor="middle" fontSize="8" fill="#F3EFE6" fontWeight="700">{d.total}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ─── GRÁFICO DONUT SVG ───────────────────────────────────────────
function GraficoDonut({ presentes = 0, tardios = 0, faltantes = 0, unidad = "GGSS", items = null, vacio = "Sin datos" }) {
  const segmentos = (items ?? [
    { label: "A tiempo",  value: presentes,  color: "#3E9A72" },
    { label: "Tardíos",   value: tardios,    color: "#F0A35E" },
    { label: "Ausentes",  value: faltantes,  color: "#E86A2A" },
  ]).filter((s) => s.value > 0);

  const total = segmentos.reduce((s, d) => s + d.value, 0);
  const CX = 55, CY = 55, R = 45, r = 28;

  if (total === 0) {
    return (
      <div style={{ textAlign: "center", color: T.textMut, fontSize: 12, paddingTop: 30 }}>
        {vacio}
      </div>
    );
  }

  const pol = (a) => ({ x: CX + R * Math.cos(a), y: CY + R * Math.sin(a) });
  const ipl = (a) => ({ x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) });

  const paths = segmentos.map((seg, i) => {
    // Ángulo de inicio = suma de los segmentos anteriores (sin reasignar variables durante el render)
    const previo = segmentos.slice(0, i).reduce((suma, s) => suma + s.value, 0);
    const sweep = (seg.value / total) * 2 * Math.PI;
    const a0 = -Math.PI / 2 + (previo / total) * 2 * Math.PI, a1 = a0 + sweep;
    const p0 = pol(a0), p1 = pol(a1);
    const q0 = ipl(a0), q1 = ipl(a1);
    const lg = sweep > Math.PI ? 1 : 0;
    const d = `M ${p0.x} ${p0.y} A ${R} ${R} 0 ${lg} 1 ${p1.x} ${p1.y} L ${q1.x} ${q1.y} A ${r} ${r} 0 ${lg} 0 ${q0.x} ${q0.y} Z`;
    return { ...seg, d };
  });

  return (
    <div>
      <svg role="img" aria-label="Distribución por estado" width={110} height={110} viewBox="0 0 110 110">
        {paths.map((p, i) => <path key={i} d={p.d} fill={p.color} opacity={0.9} />)}
        <circle cx={CX} cy={CY} r={r - 2} fill="#0E1714" />
        <text x={CX} y={CY - 5} textAnchor="middle" fontSize="15" fontWeight="800" fill="#F3EFE6">{total}</text>
        <text x={CX} y={CY + 9} textAnchor="middle" fontSize="7" fill="#7C8F85">{unidad}</text>
      </svg>
      <div style={{ marginTop: 6 }}>
        {segmentos.map((s) => (
          <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10, color: T.textMut, marginBottom: 3 }}>
            <div style={{ width: 7, height: 7, borderRadius: "50%", background: s.color }} />
            {s.label}: <span style={{ color: s.color, fontWeight: 700 }}>{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── INDICADOR DE CONEXIÓN ───────────────────────────────────────
function SocketBadge({ status }) {
  const cfg = {
    connected:    { dot: T.accent,  label: "En vivo" },
    reconnecting: { dot: T.yellow,  label: "Reconectando…" },
    disconnected: { dot: T.alert,   label: "Sin conexión" },
  }[status] ?? { dot: T.textMut, label: status };
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, color: T.textSec }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: cfg.dot, flex: "none" }} />
      {cfg.label}
    </div>
  );
}

function MiniStat({ value, label, color }) {
  return (
    <div className="central-panel__metric" style={{ background: T.bgCard, border: `1px solid ${T.border}`, borderLeft: `3px solid ${color}`, borderRadius: T.radius, padding: "12px 14px", display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
      <span style={{ fontSize: 12, color: T.textSec }}>{label}</span>
      <span style={{ fontSize: 22, fontWeight: 500, color, fontFamily: FONT.mono, fontVariantNumeric: "tabular-nums" }}>{value ?? "—"}</span>
    </div>
  );
}

// ─── PANTALLA PRINCIPAL ──────────────────────────────────────────
export function AdminPanel({ onAbrirNovedad }) {
  const { token } = useAuth();

  // ── Estado con semilla desde caché (silent refresh en segundo plano) ──
  const [stats,              setStats]           = useState(() => cacheRead(CACHE_KEYS.adminStats));
  const [analytics,          setAnalytics]       = useState(() => cacheRead(CACHE_KEYS.adminAnalytics));
  // Si había datos cacheados, no mostramos spinner invasivo
  const [loading,            setLoading]         = useState(() => cacheRead(CACHE_KEYS.adminStats) === null);
  const [socketStatus,       setSocketStatus]    = useState("disconnected");
  // Mapa completo de ubicaciones de guardias { [guardia_id]: { latitud, longitud, estado, hora } }
  const [guardiasUbicacion,  setGuardiasUbicacion] = useState(
    () => cacheRead(CACHE_KEYS.adminGuardiasMapa) ?? {},
  );
  // Última actualización individual (dispara el efecto del marcador en tiempo real)
  const [ultimaUbicacion, setUltimaUbicacion] = useState(null);
  const socketRef = useRef(null);

  const fetchStats = async () => {
    try {
      const res  = await fetch(`${API_BASE}/dashboard/hoy`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (res.ok) { setStats(json); cacheWrite(CACHE_KEYS.adminStats, json); }
    } catch (e) {
      console.error("[AdminPanel] fetchStats:", e);
    } finally {
      setLoading(false);
    }
  };

  const fetchAnalytics = async () => {
    try {
      const res  = await fetch(`${API_BASE}/reportes/semana`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (res.ok) { setAnalytics(json); cacheWrite(CACHE_KEYS.adminAnalytics, json); }
    } catch (e) {
      console.error("[AdminPanel] fetchAnalytics:", e);
    }
  };

  useEffect(() => {
    fetchStats();
    fetchAnalytics();

    const socket = io(SOCKET_URL, { auth: (cb) => cb({ deviceToken: leerDeviceToken(), token: leerSesion("gc_token") || token }), transports: ["websocket"], reconnectionDelay: 2000 });
    socketRef.current = socket;

    socket.on("connect",          ()  => { console.log("[AdminPanel] Socket:", socket.id); setSocketStatus("connected"); });
    socket.on("disconnect",       ()  => setSocketStatus("disconnected"));
    socket.on("connect_error",    ()  => setSocketStatus("reconnecting"));
    socket.on("reconnect_attempt",()  => setSocketStatus("reconnecting"));

    socket.on("admin:dashboard_update", (p) => {
      console.log("[AdminPanel] Dashboard update →", p);
      fetchStats();
      fetchAnalytics();
    });

    socket.on("guardia:ubicacion", (p) => {
      console.log("[AdminPanel] Ubicación guardia →", p);
      // Actualizar el marcador en tiempo real
      setUltimaUbicacion(p);
      // Persistir la ubicación en el mapa completo y en caché
      setGuardiasUbicacion((prev) => {
        const next = { ...prev, [p.guardia_id]: p };
        cacheWrite(CACHE_KEYS.adminGuardiasMapa, next);
        return next;
      });
    });

    return () => { socket.disconnect(); };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const k = stats?.kpis;
  const n = k?.novedadesAbiertas ?? 0;
  // Solo novedades pendientes (no resueltas), de cualquier fecha, por urgencia
  const pend = k?.pendientesPorUrgencia ?? {};
  const novItems = [
    { label: "Crítico", value: pend.rojo     ?? 0, color: "#E86A2A" },
    { label: "Medio",   value: pend.amarillo ?? 0, color: "#F0A35E" },
    { label: "Bajo",    value: pend.verde    ?? 0, color: "#3E9A72" },
  ];

  return (
    <Aparecer className="admin-screen central-titulos central-panel g9-visual">
      <div className="central-panel__header" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <SectionHeader title="Panel central" sub="Vista general del sistema" />
        <SocketBadge status={socketStatus} />
      </div>

      {/* Indicadores: datos cacheados al instante; "—" solo si aún no hay nada */}
      <div className="central-kpis">
        <KPI label="Guardias"      value={k?.guardiasEnPauta     ?? (loading ? "…" : "—")} sub="en pauta" />
        <KPI label="Instalaciones" value={k?.instalacionesActivas ?? (loading ? "…" : "—")} sub="operativas" />
        <KPI label="Novedades"     value={k?.novedadesAbiertas   ?? (loading ? "…" : "—")} sub="abiertas" accent={n > 0 ? T.alert : undefined} />
        <KPI label="Cobertura"     value={k ? `${k.coberturaDia ?? 0}%` : (loading ? "…" : "—")} sub="hoy" accent={T.accent} />
        {stats && <MiniStat value={(stats.presentes ?? 0) + (stats.tardios ?? 0)} label="Presentes" color={T.accent} />}
        {stats && <MiniStat value={stats.tardios}   label="Con retraso" color={T.yellow} />}
        {stats && <MiniStat value={stats.faltantes} label="Faltantes" color={T.alert} />}
      </div>

      {/* El mapa es la pieza principal; los gráficos van en la columna lateral */}
      <div className="central-grid">
        <section aria-label="Instalaciones en el mapa">
          <div className="central-subtitulo"><SubHeader title="Instalaciones" /></div>
          <MapaInstalaciones
            token={token}
            ultimaUbicacion={ultimaUbicacion}
            guardiasIniciales={guardiasUbicacion}
            onAbrirNovedad={onAbrirNovedad}
          />
        </section>

        <aside style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="central-panel__card" style={{ background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "12px 14px" }}>
            <div className="central-titulo-card" style={{ fontSize: 12, color: T.textSec, marginBottom: 10 }}>Novedades · 7 días</div>
            {analytics ? (
              <GraficoBarras data={analytics} />
            ) : (
              <Esqueleto filas={3} alto={64} />
            )}
            <div style={{ display: "flex", gap: 12, marginTop: 8, fontSize: 11, color: T.textSec }}>
              <span><span style={{ color: T.alert }}>■</span> Crítico</span>
              <span><span style={{ color: T.yellow }}>■</span> Medio</span>
              <span><span style={{ color: T.accent }}>■</span> Bajo</span>
            </div>
          </div>

          {k && (
            <div className="central-panel__card" style={{ background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "12px 14px" }}>
              <div className="central-titulo-card" style={{ fontSize: 12, color: T.textSec, marginBottom: 10 }}>Pendientes por urgencia</div>
              <GraficoDonut unidad="PENDIENTES" vacio="Sin novedades pendientes" items={novItems} />
            </div>
          )}

          {stats && (
            <div className="central-panel__card" style={{ background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "12px 14px" }}>
              <div className="central-titulo-card" style={{ fontSize: 12, color: T.textSec, marginBottom: 10 }}>Estado hoy</div>
              <GraficoDonut presentes={stats.presentes} tardios={stats.tardios} faltantes={stats.faltantes} />
            </div>
          )}

          {/* Hueco para las novedades abiertas de la instalación elegida (las pinta PanelInstalacion) */}
          <div id="slot-novedades-instalacion" style={{ gridColumn: "1 / -1" }} />
        </aside>
      </div>

      <div style={{ fontSize: 11, color: T.textMut, marginTop: 14, display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: socketStatus === "connected" ? T.accent : T.textMut }} />
        {socketStatus === "connected" ? "En vivo" : "Sin conexión"}
      </div>
    </Aparecer>
  );
}
