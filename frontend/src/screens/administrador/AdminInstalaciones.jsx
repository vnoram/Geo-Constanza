import "../../components/ui/Grupo9Visual.css";
import { AnimatePresence } from "framer-motion";
import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import { Selector } from "../../components/ui/Selector";
import "./AdminVisual.css";
import { Icon } from "../../components/ui/Icon";
import { useState, useEffect, useRef } from "react";
import { FONT, T } from "../../theme/theme";
import { Btn } from "../../components/ui/Btn";
import { Dialogo } from "../../components/ui/Dialogo";
import { Input } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { SubHeader } from "../../components/ui/SubHeader";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { ResumenAnillo } from "../../components/ui/ResumenAnillo";
import { BarraFiltros } from "../../components/ui/BarraFiltros";
import { normalizar } from "../../utils/tiempo";
import { api } from "../../services/api";
import { direccionDesdeCoordenadas } from "../../services/geocoding";
import { MapaUbicacion } from "../../components/maps/MapaUbicacion";
import { esCentroOperativo } from "../../utils/instalaciones";
import { DireccionAutocomplete } from "../../components/maps/DireccionAutocomplete";
import { Aviso } from "../../components/ui/Aviso";

// ─── HELPERS ─────────────────────────────────────────────────────
const CRITICIDAD_COLOR = { Alta: "red", Media: "yellow", Baja: "accent" };

const TIPOS_RECINTO = ["Comercial", "Corporativo", "Residencial", "Industrial", "Institucional", "Centro operativo"];
// Tipos antiguos que ya pueden estar guardados: se muestran con el tipo equivalente al editar.
const TIPO_EQUIVALENTE = {
  Educacional: "Institucional",
  Salud: "Institucional",
  Gubernamental: "Institucional",
};
// Un ícono por tipo de recinto (Lucide, mismo set del resto de la app).
const ICONO_RECINTO = {
  Comercial: "store", Corporativo: "building-2", Residencial: "house", Industrial: "factory", Institucional: "landmark",
  "Centro operativo": "monitor",
};
const tipoRecinto = (valor) => (TIPOS_RECINTO.includes(valor) ? valor : TIPO_EQUIVALENTE[valor] || "Comercial");
const NIVELES_CRITICIDAD = ["Alta", "Media", "Baja"];
const ESTADOS = [
  { value: "activo", label: "Activo" },
  { value: "inactivo", label: "Inactivo" },
];

const FORM_INICIAL = {
  nombre: "",
  direccion: "",
  comuna: "",
  latitud: "",
  longitud: "",
  radio_geofence_m: "100",
  tipo_recinto: "Comercial",
  nivel_criticidad: "Media",
  estado: "activo",
  supervisorIds: [],
};

// Layout responsivo del modal: formulario | mapa (apilado en pantallas angostas)
const ESTILOS_MODAL = `
  .gc-inst-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
    gap: 28px;
    align-items: start;
  }
  .gc-inst-mapa { position: sticky; top: 0; }
  .gc-inst-mapa-box { height: clamp(360px, 52dvh, 520px) !important; min-height: 280px; }
  @media (max-width: 900px) {
    .gc-inst-grid { grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .gc-inst-mapa { position: static; }
    .gc-inst-mapa-box { height: clamp(260px, 40dvh, 380px) !important; min-height: 260px; }
    .gc-inst-modal { padding: 18px !important; }
  }
  @media (max-width: 520px) {
    .gc-inst-2col { grid-template-columns: minmax(0, 1fr) !important; gap: 0 !important; }
  }
`;

// ─── SELECTOR GENÉRICO ───────────────────────────────────────────
function Select({ label, value, onChange, options }) {
  return (
    <div style={{ marginBottom: 16 }}>
      {label && (
        <label
          style={{
            display: "block",
            fontSize: 11,
            fontWeight: 700,
            color: T.textSec,
            marginBottom: 6,
            letterSpacing: 1.5,
            textTransform: "uppercase",
          }}
        >
          {label}
        </label>
      )}
      <Selector bloque etiqueta={label} value={value || "__todos__"} onChange={(valor) => { const v = valor === "__todos__" ? "" : valor; onChange(v); }} opciones={[{ valor: "__todos__", etiqueta: "Seleccionar..." }, ...options.map((o) => ({ valor: String(typeof o === "object" ? o.value : o), etiqueta: typeof o === "object" ? o.label : o }))]} />
    </div>
  );
}

// ─── MODAL CREAR / EDITAR INSTALACIÓN ────────────────────────────
function ModalInstalacion({ inicial, onClose, onGuardada }) {
  const esEdicion = !!inicial?.id;

  const [form, setForm] = useState(() => {
    if (inicial) {
      // Extraer IDs de supervisores asignados
      let supIds = [];
      if (Array.isArray(inicial.supervisores)) {
        supIds = inicial.supervisores.map((s) => s.supervisor_id || s.id);
      } else if (Array.isArray(inicial.supervisorIds)) {
        supIds = inicial.supervisorIds;
      }

      return {
        nombre: inicial.nombre || "",
        direccion: inicial.direccion || "",
        comuna: inicial.comuna || "",
        latitud: inicial.latitud !== undefined && inicial.latitud !== null ? String(inicial.latitud) : "",
        longitud: inicial.longitud !== undefined && inicial.longitud !== null ? String(inicial.longitud) : "",
        radio_geofence_m: inicial.radio_geofence_m !== undefined && inicial.radio_geofence_m !== null ? String(inicial.radio_geofence_m) : "100",
        tipo_recinto: tipoRecinto(inicial.tipo_recinto),
        nivel_criticidad: inicial.nivel_criticidad || "Media",
        estado: inicial.estado || "activo",
        supervisorIds: supIds,
      };
    }
    return FORM_INICIAL;
  });

  const [loading, setLoading] = useState(false);
  const [errores, setErrores] = useState({});
  const [supervisores, setSupervisores] = useState([]);
  const [cargandoSup, setCargandoSup] = useState(true);
  // Operadores centrales: el centro operativo se asigna a ellos (usuario.instalacion_asignada_id).
  const [operadores, setOperadores] = useState([]);
  const [cargandoOp, setCargandoOp] = useState(true);
  const [operadorIds, setOperadorIds] = useState([]);
  const [operadoresIniciales, setOperadoresIniciales] = useState([]);

  const set = (campo) => (val) => setForm((f) => ({ ...f, [campo]: val }));

  // ── Sincronización dirección ⇄ mapa ──
  const [sugerenciaPin, setSugerenciaPin] = useState(null); // dirección detectada al mover el pin
  const direccionRef = useRef(form.direccion);
  const reverseCtrlRef = useRef(null);

  useEffect(() => {
    direccionRef.current = form.direccion;
  }, [form.direccion]);

  useEffect(() => () => reverseCtrlRef.current?.abort(), []);

  const limpiarErroresCoords = () =>
    setErrores((e) => ({ ...e, latitud: undefined, longitud: undefined }));

  // Autocompletado → mueve el pin a la dirección elegida
  const seleccionarDireccion = (s) => {
    reverseCtrlRef.current?.abort();
    setSugerenciaPin(null);
    limpiarErroresCoords();
    setForm((f) => ({
      ...f,
      direccion: s.direccion || f.direccion,
      comuna: s.comuna || f.comuna,
      latitud: String(+s.latitud.toFixed(6)),
      longitud: String(+s.longitud.toFixed(6)),
    }));
  };

  // Pin arrastrado / click en el mapa → actualiza lat/lng y busca la dirección del punto
  const moverPin = async (lat, lng) => {
    limpiarErroresCoords();
    setForm((f) => ({ ...f, latitud: String(lat), longitud: String(lng) }));

    reverseCtrlRef.current?.abort();
    const ctrl = new AbortController();
    reverseCtrlRef.current = ctrl;
    try {
      const r = await direccionDesdeCoordenadas(lat, lng, { signal: ctrl.signal });
      if (!r || !r.direccion || ctrl.signal.aborted) return;
      if (!direccionRef.current.trim()) {
        // Sin dirección escrita todavía: completarla automáticamente
        setForm((f) => ({ ...f, direccion: r.direccion, comuna: f.comuna || r.comuna }));
        setSugerenciaPin(null);
      } else {
        // Ya hay una dirección: ofrecerla sin sobrescribir lo que escribió el usuario
        setSugerenciaPin(r);
      }
    } catch {
      /* geocoding inverso es opcional */
    }
  };

  const usarSugerenciaPin = () => {
    setForm((f) => ({
      ...f,
      direccion: sugerenciaPin.direccion,
      comuna: sugerenciaPin.comuna || f.comuna,
    }));
    setSugerenciaPin(null);
  };

  useEffect(() => {
    (async () => {
      try {
        const data = await api.get("/usuarios?rol=supervisor&limit=200");
        setSupervisores(Array.isArray(data) ? data : (data.data ?? []));
      } catch {
        /* no bloquea la creación/edición */
      } finally {
        setCargandoSup(false);
      }
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.get("/usuarios?rol=central&limit=200");
        const lista = Array.isArray(data) ? data : (data.data ?? []);
        setOperadores(lista);
        const asignados = lista.filter((o) => inicial?.id && o.instalacion_asignada_id === inicial.id).map((o) => o.id);
        setOperadorIds(asignados);
        setOperadoresIniciales(asignados);
      } catch {
        /* no bloquea la creación/edición */
      } finally {
        setCargandoOp(false);
      }
    })();
  }, [inicial?.id]);

  const toggleOperador = (id) =>
    setOperadorIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const toggleSupervisor = (id) => {
    setForm((f) => {
      const ya = f.supervisorIds.includes(id);
      return {
        ...f,
        supervisorIds: ya ? f.supervisorIds.filter((s) => s !== id) : [...f.supervisorIds, id],
      };
    });
  };

  // Validación local estricta
  const validar = () => {
    const e = {};
    if (!form.nombre.trim()) e.nombre = "El nombre es obligatorio";
    
    // Coordenadas
    if (!form.latitud || form.latitud.trim() === "") {
      e.latitud = "Busca la dirección o marca el punto en el mapa";
    } else if (isNaN(parseFloat(form.latitud))) {
      e.latitud = "Debe ser un número válido";
    } else {
      const lat = parseFloat(form.latitud);
      if (lat < -90 || lat > 90) e.latitud = "Rango válido: -90 a 90";
    }

    if (!form.longitud || form.longitud.trim() === "") {
      e.longitud = "Busca la dirección o marca el punto en el mapa";
    } else if (isNaN(parseFloat(form.longitud))) {
      e.longitud = "Debe ser un número válido";
    } else {
      const lon = parseFloat(form.longitud);
      if (lon < -180 || lon > 180) e.longitud = "Rango válido: -180 a 180";
    }

    const radio = parseInt(form.radio_geofence_m, 10);
    if (isNaN(radio) || radio < 10) e.radio_geofence_m = "Mínimo 10 metros";

    return e;
  };

  const handleSubmit = async () => {
    const e = validar();
    if (Object.keys(e).length > 0) {
      setErrores(e);
      return;
    }
    setErrores({});
    setLoading(true);

    const payload = {
      nombre: form.nombre.trim(),
      direccion: form.direccion.trim() || undefined,
      comuna: form.comuna.trim() || undefined,
      latitud: parseFloat(form.latitud),
      longitud: parseFloat(form.longitud),
      radio_geofence_m: parseInt(form.radio_geofence_m, 10),
      tipo_recinto: form.tipo_recinto || undefined,
      nivel_criticidad: form.nivel_criticidad || "Media",
      estado: form.estado || "activo",
      supervisorIds: esCentroOperativo({ tipo_recinto: form.tipo_recinto }) ? [] : form.supervisorIds,
    };

    try {
      let resultado;
      if (esEdicion) {
        resultado = await api.put(`/instalaciones/${inicial.id}`, payload);
      } else {
        resultado = await api.post("/instalaciones", payload);
      }
      // Centro operativo: asigna o libera a los operadores centrales que cambiaron.
      if (esCentroOperativo({ tipo_recinto: form.tipo_recinto })) {
        const instalacionId = resultado?.id ?? inicial?.id;
        const cambios = [
          ...operadorIds.filter((id) => !operadoresIniciales.includes(id)).map((id) => ({ id, valor: instalacionId })),
          ...operadoresIniciales.filter((id) => !operadorIds.includes(id)).map((id) => ({ id, valor: null })),
        ];
        await Promise.all(cambios.map((c) => api.put(`/usuarios/${c.id}`, { instalacion_asignada_id: c.valor })));
      }
      onGuardada(resultado, esEdicion);
    } catch (err) {
      setErrores({ _global: err.message || "Error al guardar instalación" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Aparecer salida desplazar={false}
      className="admin-modal-overlay"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(14,23,20,0.88)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: 16,
      }}
    >
      <style>{ESTILOS_MODAL}</style>
      <div
        className="gc-inst-modal admin-modal"
        style={{
          background: T.bgCard,
          border: `1px solid ${T.border}`,
          borderRadius: T.radius,
          padding: 28,
          width: "100%",
          maxWidth: 1180,
          maxHeight: "92vh",
          overflowY: "auto",
          boxShadow: "0 16px 40px rgba(0,0,0,0.6)",
        }}
      >
        {/* Header */}
        <div className="admin-list-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <div className="admin-list-row__main">
            <div style={{ fontWeight: 800, fontSize: 18, color: T.text }}>
              {esEdicion ? "Editar Instalación" : "Nueva Instalación"}
            </div>
            <div style={{ fontSize: 12, color: T.textMut, marginTop: 2 }}>
              {esEdicion ? "Modificar parámetros y geocerca del punto de seguridad" : "Registrar nuevo punto de seguridad"}
            </div>
          </div>
          <button
            className="touch-target gc-accion-btn gc-accion-btn--morado"
            aria-label="Cerrar"
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: T.textMut,
              fontSize: 20,
              cursor: "pointer",
              lineHeight: 1,
            }}
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        {/* Error global */}
        {errores._global && (
          <div role="alert"
            style={{
              background: T.redGhost,
              border: `1px solid ${T.red}`,
              borderRadius: T.radius,
              padding: "10px 14px",
              marginBottom: 16,
              fontSize: 13,
              color: T.red,
            }}
          >
            {errores._global}
          </div>
        )}

        <div className="gc-inst-grid">
          {/* ── Columna izquierda: formulario ── */}
          <div>
            <Input
              label="Nombre de la Instalación *"
              value={form.nombre}
              onChange={set("nombre")}
              placeholder="Ej: Centro Comercial Arauco"
              error={errores.nombre}
              icon="building-2"
            />

            <div className="gc-inst-2col" style={{ display: "grid", gridTemplateColumns: "1.3fr 0.7fr", gap: 12 }}>
              <DireccionAutocomplete
                label="Dirección"
                value={form.direccion}
                onChange={set("direccion")}
                comuna={form.comuna}
                onSeleccion={seleccionarDireccion}
                placeholder="Escribe calle y número…"
              />
              <Input
                label="Comuna"
                value={form.comuna}
                onChange={set("comuna")}
                placeholder="Ej: Santiago"
                icon="map"
              />
            </div>

            <div className="gc-inst-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Input
                label="Latitud *"
                type="number"
                value={form.latitud}
                onChange={set("latitud")}
                placeholder="Se completa desde el mapa"
                error={errores.latitud}
              />
              <Input
                label="Longitud *"
                type="number"
                value={form.longitud}
                onChange={set("longitud")}
                placeholder="Se completa desde el mapa"
                error={errores.longitud}
              />
            </div>

            <div className="gc-inst-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Input
                label="Radio Geocerca (m) *"
                type="number"
                value={form.radio_geofence_m}
                onChange={set("radio_geofence_m")}
                placeholder="100"
                error={errores.radio_geofence_m}
                icon="radio-tower"
              />
              <Select
                label="Estado"
                value={form.estado}
                onChange={set("estado")}
                options={ESTADOS}
              />
            </div>

            <div className="gc-inst-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Select
                label="Tipo de Recinto"
                value={form.tipo_recinto}
                onChange={set("tipo_recinto")}
                options={TIPOS_RECINTO}
              />
              <Select
                label="Nivel de Criticidad"
                value={form.nivel_criticidad}
                onChange={set("nivel_criticidad")}
                options={NIVELES_CRITICIDAD}
              />
            </div>

            {/* Selector de supervisores asignados (el centro operativo lo atiende el Operador Central) */}
            {esCentroOperativo({ tipo_recinto: form.tipo_recinto }) ? (
              <div style={{ marginBottom: 22 }}>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: T.focusText, marginBottom: 6, letterSpacing: 1.5, textTransform: "uppercase" }}>
                  Operadores centrales
                </label>
                <div style={{ fontSize: 11, color: T.textMut, marginBottom: 8 }}>
                  Los centros operativos se asignan a operadores centrales.
                </div>
                {cargandoOp ? (
                  <Esqueleto filas={3} alto={64} />
                ) : operadores.length === 0 ? (
                  <div style={{ fontSize: 12, color: T.textMut }}>No hay operadores centrales registrados todavía.</div>
                ) : (
                  <div style={{ border: `1.5px solid ${T.focus}`, borderRadius: T.radius, padding: "8px 12px", maxHeight: 140, overflowY: "auto", background: T.bgInput }}>
                    {operadores.map((o) => (
                      <label key={o.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", fontSize: 13, color: T.text, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={operadorIds.includes(o.id)}
                          onChange={() => toggleOperador(o.id)}
                          style={{ accentColor: T.focus, cursor: "pointer" }}
                        />
                        {o.nombre} {o.email ? `(${o.email})` : ""}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
            <div style={{ marginBottom: 22 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 700,
                  color: T.yellow,
                  marginBottom: 6,
                  letterSpacing: 1.5,
                  textTransform: "uppercase",
                }}
              >
                Supervisores con acceso
              </label>
              <div style={{ fontSize: 11, color: T.textMut, marginBottom: 8 }}>
                Los supervisores marcados verán esta instalación en sus dashboards y turnos.
              </div>
              {cargandoSup ? (
                <Esqueleto filas={3} alto={64} />
              ) : supervisores.length === 0 ? (
                <div style={{ fontSize: 12, color: T.textMut }}>No hay supervisores registrados todavía.</div>
              ) : (
                <div
                  style={{
                    border: `1.5px solid ${T.yellow}`,
                    borderRadius: T.radius,
                    padding: "8px 12px",
                    maxHeight: 140,
                    overflowY: "auto",
                    background: T.bgInput,
                  }}
                >
                  {supervisores.map((s) => (
                    <label
                      key={s.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 0",
                        fontSize: 13,
                        color: T.text,
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={form.supervisorIds.includes(s.id)}
                        onChange={() => toggleSupervisor(s.id)}
                        style={{ accentColor: T.yellow, cursor: "pointer" }}
                      />
                      {s.nombre} {s.email ? `(${s.email})` : ""}
                    </label>
                  ))}
                </div>
              )}
            </div>
              </>
            )}
          </div>

          {/* ── Columna derecha: mapa ── */}
          <div className="gc-inst-mapa">
            <label
              style={{
                display: "block",
                fontSize: 11,
                fontWeight: 700,
                color: T.textSec,
                marginBottom: 6,
                letterSpacing: 1.5,
                textTransform: "uppercase",
              }}
            >
              Ubicación en el mapa
            </label>
            <MapaUbicacion
              className="gc-inst-mapa-box"
              latitud={form.latitud}
              longitud={form.longitud}
              radio={form.radio_geofence_m}
              onCambio={moverPin}
              alto={460}
            />

            {/* Dirección detectada al mover el pin */}
            {sugerenciaPin && (
              <div
                style={{
                  marginTop: 10,
                  background: T.bgInput,
                  border: `1px solid ${T.border}`,
                  borderRadius: T.radius,
                  padding: "10px 14px",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  fontSize: 12,
                  color: T.textSec,
                }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  Dirección en este punto:{" "}
                  <b style={{ color: T.text }}>
                    {sugerenciaPin.direccion}
                    {sugerenciaPin.comuna ? `, ${sugerenciaPin.comuna}` : ""}
                  </b>
                </span>
                <button
                  className="touch-target gc-accion-btn gc-accion-btn--verde"
                  type="button"
                  onClick={usarSugerenciaPin}
                  style={{
                    background: T.accentGhost,
                    border: `1px solid ${T.accent}`,
                    color: T.accent,
                    borderRadius: T.radius,
                    padding: "5px 10px",
                    fontSize: 12,
                    fontWeight: 700,
                    fontFamily: FONT.ui,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  Usar
                </button>
                <button
                  className="touch-target"
                  aria-label="Descartar dirección sugerida"
                  type="button"
                  onClick={() => setSugerenciaPin(null)}
                  style={{ background: "none", border: "none", color: T.textMut, cursor: "pointer", fontSize: 14 }}
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            )}

            <div style={{ height: 12 }} />

            {/* Info visual geocerca */}
            <div
              style={{
                background: T.bgInput,
                border: `1px solid ${T.border}`,
                borderRadius: T.radius,
                padding: "10px 14px",
                marginBottom: 20,
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  border: `2px dashed ${T.accent}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 16,
                  flexShrink: 0,
                }}
              >
                <Icon name="radio-tower" size={16} />
              </div>
              <div style={{ fontSize: 11, color: T.textMut }}>
                Geocerca de <span style={{ color: T.accent, fontWeight: 700 }}>{form.radio_geofence_m || 100}m</span> de tolerancia para marcajes de asistencia y reporte de novedades.
              </div>
            </div>
          </div>
        </div>

        <div className="admin-actions" style={{ display: "flex", gap: 10 }}>
          <Btn variant="outline" onClick={onClose} disabled={loading}>
            Cancelar
          </Btn>
          <Btn full onClick={handleSubmit} loading={loading}>
            {esEdicion ? "Guardar Cambios" : "Crear Instalación"}
          </Btn>
        </div>
      </div>
    </Aparecer>
  );
}

// ─── CARD DE INSTALACIÓN ─────────────────────────────────────────
function InstCard({ inst, onEditar, onCambiarEstado }) {
  const color = CRITICIDAD_COLOR[inst.nivel_criticidad] || "accent";
  const esActivo = inst.estado === "activa" || inst.estado === "activo";
  const esCentro = esCentroOperativo(inst);
  const tipo = esCentro ? "Centro operativo" : tipoRecinto(inst.tipo_recinto);

  return (
    <Aparecer elemento="div" grupo="administrador/AdminInstalaciones:tarjetas"
      className="admin-card"
      style={{
        background: esCentro ? T.focusGhost : T.bgCard,
        border: `1px solid ${esCentro ? T.focus : T.border}`,
        borderLeft: `3px solid ${esActivo ? T.accent : T.red}`,
        borderRadius: T.radius,
        padding: "16px 18px",
        marginBottom: 10,
        boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
        transition: "border-color 0.2s",
      }}
    >
      <div className="admin-list-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: 8 }}>
        <div className="admin-list-row__main" style={{ flex: 1, marginRight: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontWeight: 800, fontSize: 15, color: T.text }}>{inst.nombre}</span>
            <Badge color={color}>{inst.nivel_criticidad || "Media"}</Badge>
            {esCentro && <Badge color="focus">CENTRAL</Badge>}
          </div>
          {inst.direccion && (
            <div style={{ fontSize: 12, color: T.textMut, marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>
              <span><Icon name="map-pin" size={16} /> {inst.direccion}</span>
              {inst.comuna && <span style={{ color: T.textSec }}>({inst.comuna})</span>}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, flex: "none" }}>
        <button
          className={`touch-target gc-accion-btn ${esActivo ? "gc-accion-btn--naranja" : "gc-accion-btn--verde"}`}
          onClick={() => onCambiarEstado(inst)}
          style={{
            background: "transparent", border: `1px solid ${T.border}`, color: T.textSec,
            borderRadius: T.radius, padding: "6px 12px", fontSize: 12, fontWeight: 700,
            fontFamily: FONT.ui, cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
          }}
        >
          {esActivo ? "Desactivar" : "Activar"}
        </button>
        {/* Botón Editar */}
        <button
          className="touch-target gc-accion-btn gc-accion-btn--morado"
          onClick={() => onEditar(inst)}
          style={{
            background: "transparent", border: `1px solid ${T.border}`, color: T.textSec,
            borderRadius: T.radius, padding: "6px 12px", fontSize: 12, fontWeight: 700,
            fontFamily: FONT.ui, cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
          }}
        >
          <Icon name="pencil" size={16} /> Editar
        </button>
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10, fontSize: 11, color: T.textSec }}>
        {(inst.tipo_recinto || esCentro) && (
          <span style={{ background: T.bgInput, borderRadius: 6, padding: "3px 8px", color: esCentro ? T.focusText : undefined }}>
            <Icon name={ICONO_RECINTO[tipo]} size={16} /> {tipo}
          </span>
        )}
        <span style={{ background: T.bgInput, borderRadius: 6, padding: "3px 8px" }}>
          <Icon name="radio-tower" size={16} /> Geocerca: {inst.radio_geofence_m ?? 100}m
        </span>
        {inst.latitud !== undefined && inst.longitud !== undefined && (
          <span style={{ background: T.bgInput, borderRadius: 6, padding: "3px 8px", fontFamily: "monospace", fontSize: 10 }}>
            <Icon name="globe" size={16} /> {parseFloat(inst.latitud).toFixed(4)}, {parseFloat(inst.longitud).toFixed(4)}
          </span>
        )}
        <span
          style={{
            background: esActivo ? T.accentGhost : T.redGhost,
            color: esActivo ? T.accent : T.red,
            borderRadius: 6,
            padding: "3px 8px",
            fontWeight: 700,
          }}
        >
          {esActivo ? "● Activo" : "○ Inactivo"}
        </span>
      </div>
    </Aparecer>
  );
}

// ─── PANTALLA PRINCIPAL ──────────────────────────────────────────
export function AdminInstalaciones() {
  const [instalaciones, setInstalaciones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [modalData, setModalData] = useState(null); // null | { inicial: null | objeto }
  const [confirmacion, setConfirmacion] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const [cambiandoEstado, setCambiandoEstado] = useState(null); // instalación a activar/desactivar

  const confirmarEstado = async () => {
    const inst = cambiandoEstado;
    const nuevo = inst.estado === "inactivo" ? "activo" : "inactivo";
    const guardada = await api.put(`/instalaciones/${inst.id}`, { estado: nuevo }); // si falla, el diálogo muestra el motivo
    setInstalaciones((prev) => prev.map((i) => (i.id === inst.id ? { ...i, ...guardada, estado: nuevo } : i)));
    setCambiandoEstado(null);
    setConfirmacion(nuevo === "activo"
      ? `Instalación "${inst.nombre}" activada`
      : `Instalación "${inst.nombre}" desactivada: ${guardada.guardias_sin_instalacion ?? 0} guardia(s) sin instalación y ${guardada.turnos_por_reasignar ?? 0} turno(s) por reasignar`);
  };

  const cargar = async () => {
    setCargando(true);
    try {
      const data = await api.get("/instalaciones");
      setInstalaciones(Array.isArray(data) ? data : (data.data ?? []));
    } catch (err) {
      console.error("Error al cargar instalaciones:", err);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const handleGuardada = (instalacionGuardada, esEdicion) => {
    setModalData(null);
    if (esEdicion) {
      setInstalaciones((prev) =>
        prev.map((i) => (i.id === instalacionGuardada.id ? { ...i, ...instalacionGuardada } : i))
      );
      setConfirmacion(<><Icon name="circle-check" size={16} />{" Instalación \""}{instalacionGuardada.nombre}{"\" actualizada correctamente"}</>);
    } else {
      setInstalaciones((prev) => [instalacionGuardada, ...prev]);
      setConfirmacion(<><Icon name="circle-check" size={16} />{" Instalación \""}{instalacionGuardada.nombre}{"\" creada correctamente"}</>);
    }
    setTimeout(() => setConfirmacion(""), 4000);
  };

  const estaActiva = (i) => i.estado === "activa" || i.estado === "activo";
  const nActivas = instalaciones.filter(estaActiva).length;
  const nCentros = instalaciones.filter(esCentroOperativo).length;
  const nCriticas = instalaciones.filter((i) => i.nivel_criticidad === "Alta").length;
  const porcentajeActivas = instalaciones.length ? Math.round((nActivas / instalaciones.length) * 100) : 0;
  const FILTROS = [
    { id: "todas", etiqueta: "Todas", n: instalaciones.length, ok: () => true },
    { id: "activas", etiqueta: "Activas", n: nActivas, ok: estaActiva },
    { id: "inactivas", etiqueta: "Inactivas", n: instalaciones.length - nActivas, ok: (i) => !estaActiva(i) },
    { id: "criticas", etiqueta: "Criticidad alta", n: nCriticas, ok: (i) => i.nivel_criticidad === "Alta" },
    { id: "centros", etiqueta: "Centros operativos", n: nCentros, ok: esCentroOperativo },
  ];
  const filtroActual = FILTROS.find((f) => f.id === filtro) ?? FILTROS[0];
  const termino = normalizar(busqueda);
  const listaFiltrada = instalaciones.filter(
    (i) =>
      filtroActual.ok(i) && (!termino || [i.nombre, i.direccion, i.comuna, i.tipo_recinto].some((t) => normalizar(t).includes(termino)))
  ).sort((a, b) => Number(esCentroOperativo(b)) - Number(esCentroOperativo(a)));
  const hayFiltros = !!busqueda || filtro !== "todas";

  return (
    <Aparecer className="admin-screen admin-visual admininstalaciones g9-visual">
      <SectionHeader
        title="Instalaciones"
        sub={`${instalaciones.length} recinto${instalaciones.length !== 1 ? "s" : ""} registrado${instalaciones.length !== 1 ? "s" : ""}`}
        action={{
          label: "+ Nueva Instalación",
          onClick: () => setModalData({ inicial: null }),
        }}
      />

      {/* Confirmación */}
      <Aviso mensaje={confirmacion} />

      {!cargando && instalaciones.length > 0 && (
        <>
          <ResumenAnillo porcentaje={porcentajeActivas} titulo="Instalaciones activas" sub={`${nActivas} de ${instalaciones.length} recintos`}
            cifras={[
              { icono: "building-2", valor: instalaciones.length - nCentros, etiqueta: "Recintos operativos", onClick: () => setFiltro("todas") },
              { icono: "landmark", valor: nCentros, etiqueta: "Centros operativos", tono: "morado", onClick: () => setFiltro("centros") },
              { icono: "siren", valor: nCriticas, etiqueta: "Criticidad alta", onClick: () => setFiltro("criticas") },
              { icono: "ban", valor: instalaciones.length - nActivas, etiqueta: "Inactivas", tono: instalaciones.length - nActivas ? "ambar" : "verde", onClick: instalaciones.length - nActivas ? () => setFiltro("inactivas") : undefined },
            ]} />
          <BarraFiltros busqueda={busqueda} onBusqueda={setBusqueda} placeholder="Buscar por nombre, dirección, comuna o tipo…"
            filtros={FILTROS} filtro={filtro} onFiltro={setFiltro} etiquetaGrupo="Filtrar instalaciones" />
        </>
      )}

      {/* Lista */}
      {cargando ? (
        <Esqueleto filas={3} alto={64} />
      ) : listaFiltrada.length === 0 ? (
        <div className="g9-vacio" style={{ textAlign: "center", padding: 40 }}>
          <div style={{ fontSize: 36, marginBottom: 10 }}><Icon name="building-2" size={36} /></div>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 6 }}>
            {hayFiltros ? "Sin resultados" : "Sin instalaciones registradas"}
          </div>
          <div style={{ fontSize: 12, color: T.textMut, marginBottom: 18 }}>
            {hayFiltros ? "Prueba con otra búsqueda o limpia los filtros" : "Crea la primera instalación del sistema"}
          </div>
          {!hayFiltros && (
            <Btn onClick={() => setModalData({ inicial: null })}>+ Nueva Instalación</Btn>
          )}
          {hayFiltros && <Btn variant="outline" onClick={() => { setBusqueda(""); setFiltro("todas"); }}>Limpiar filtros</Btn>}
        </div>
      ) : (
        <>
          <SubHeader title={`Mostrando ${listaFiltrada.length} de ${instalaciones.length}`} />
          <div className="admin-visual__grid">{listaFiltrada.map((inst) => (
            <InstCard
              key={inst.id}
              inst={inst}
              onEditar={(instalacionSeleccionada) => setModalData({ inicial: instalacionSeleccionada })}
              onCambiarEstado={setCambiandoEstado}
            />
          ))}</div>
        </>
      )}

      {cambiandoEstado && (
        <Dialogo
          titulo={cambiandoEstado.estado === "inactivo" ? "Activar instalación" : "Desactivar instalación"}
          mensaje={cambiandoEstado.estado === "inactivo"
            ? `«${cambiandoEstado.nombre}» volverá a estar disponible para turnos y guardias.`
            : `«${cambiandoEstado.nombre}» dejará de estar disponible. Sus guardias quedarán sin instalación y sus turnos futuros pasarán a «por reasignar» para el supervisor. El historial se conserva y podrás activarla de nuevo.`}
          confirmarLabel={cambiandoEstado.estado === "inactivo" ? "Activar" : "Desactivar"}
          variante={cambiandoEstado.estado === "inactivo" ? "aprobar" : "rechazar"}
          onConfirmar={confirmarEstado}
          onCancelar={() => setCambiandoEstado(null)}
        />
      )}

      {/* Modal Crear / Editar */}
      <AnimatePresence>{modalData && (
        <ModalInstalacion
          inicial={modalData.inicial}
          onClose={() => setModalData(null)}
          onGuardada={handleGuardada}
        />
      )}</AnimatePresence>
    </Aparecer>
  );
}
