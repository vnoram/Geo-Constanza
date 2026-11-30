import "../Grupo8Visual.css";
import { createPortal } from "react-dom";
import { AnimatePresence } from "framer-motion";
import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import { Selector } from "../../components/ui/Selector";
import "./AdminVisual.css";
import { Icon } from "../../components/ui/Icon";
import { ResumenAnillo } from "../../components/ui/ResumenAnillo";
import { useEffect, useState } from "react";
import { FONT, T } from "../../theme/theme";
import { Btn } from "../../components/ui/Btn";
import { CalendarioRango } from "../../components/ui/CalendarioRango";
import { SubHeader } from "../../components/ui/SubHeader";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { api } from "../../services/api";
import { ROLES } from "../../constants/roles";
import { ahoraChile, lunesDe, sumarDias } from "../../utils/fechaChile";
import { SemanaTurnos } from "../supervisor/SemanaTurnos";
import { ModalEditarTurno } from "../supervisor/SupGuardias";
import { formatearRut } from "../../utils/rut";
import { normalizar, normalizarRut } from "../../utils/tiempo";
import { BarraFiltros, SinCoincidencias } from "../../components/ui/BarraFiltros";
import { Aviso } from "../../components/ui/Aviso";
import { esCentroOperativo } from "../../utils/instalaciones";

// ─── SELECTOR GENÉRICO ───────────────────────────────────────────
function Select({ label, value, onChange, options, placeholder }) {
  return (
    <div style={{ marginBottom: 18 }}>
      {label && (
        <label style={{
          display: "block", fontSize: 11, fontWeight: 700, color: T.textSec,
          marginBottom: 6, letterSpacing: 1.5, textTransform: "uppercase",
        }}>
          {label}
        </label>
      )}
      <Selector bloque etiqueta={label || placeholder || "Seleccionar..."} value={value || "__todos__"} onChange={(valor) => onChange(valor === "__todos__" ? "" : valor)} placeholder={placeholder || "Seleccionar..."} opciones={options.map((o) => ({ valor: String(o.value), etiqueta: o.label }))} />
    </div>
  );
}

// ─── MODAL PAUTA 4x4 ─────────────────────────────────────────────
// Turnos de 12 horas habilitados por ahora: entrada 07, 08, 19 o 20 h.
const HORARIOS_PAUTA = [["07:00", "19:00"], ["08:00", "20:00"], ["19:00", "07:00"], ["20:00", "08:00"]];

function ModalPauta4x4({ onClose, onSuccess, guardias, instalaciones }) {
  const [form, setForm] = useState({
    usuario_id: "",
    instalacion_id: "",
    fecha_inicio: "",
    hora_inicio: "19:00",
    hora_fin: "07:00",
  });
  const [loading, setLoading] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");

  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }));
  // Primero se busca al guardia; la instalación se propone según su asignación actual
  // y se puede cambiar (ej.: el guardia pasa a cubrir otra instalación).
  const [busqueda, setBusqueda] = useState("");
  const [filtroPersonal, setFiltroPersonal] = useState("todos");
  const activos = guardias
    .filter((g) => g.estado === "activo")
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
  const nombreInstalacion = (id) => instalaciones.find((i) => i.id === id)?.nombre;
  const q = normalizar(busqueda);
  const qRut = normalizarRut(busqueda);
  const listaGuardias = activos
    .filter((g) => filtroPersonal === "todos"
      || (filtroPersonal === "con" && g.instalacion_asignada_id)
      || (filtroPersonal === "sin" && !g.instalacion_asignada_id))
    .filter((g) => !q || normalizar(g.nombre).includes(q)
      || normalizar(nombreInstalacion(g.instalacion_asignada_id)).includes(q)
      || (qRut && normalizarRut(g.rut).includes(qRut)));
  const filtrosGuardia = [
    { id: "todos", etiqueta: "Todos", n: activos.length },
    { id: "con", etiqueta: "Con instalación", n: activos.filter((g) => g.instalacion_asignada_id).length },
    { id: "sin", etiqueta: "Sin instalación", n: activos.filter((g) => !g.instalacion_asignada_id).length },
  ];
  const guardiaSel = guardias.find((x) => x.id === form.usuario_id);
  const instalacionHabitual = guardiaSel?.instalacion_asignada_id || "";
  const asignables = new Set(instalaciones.filter((i) => i.estado === "activo" && !esCentroOperativo(i)).map((i) => i.id));
  const elegirGuardia = (g) => {
    setForm((f) => ({
      ...f,
      usuario_id: g.id,
      // Propone su instalación habitual; si ya había elegido otra a mano, se respeta.
      instalacion_id: f.usuario_id === g.id ? f.instalacion_id : (asignables.has(g.instalacion_asignada_id) ? g.instalacion_asignada_id : f.instalacion_id),
    }));
  };

  // Detectar turno nocturno para mostrar aviso informativo
  const esNocturno = form.hora_fin < form.hora_inicio;

  const validar = () => {
    if (!form.usuario_id) return "Selecciona un guardia.";
    if (!form.instalacion_id) return "Selecciona una instalación.";
    if (!form.fecha_inicio) return "Indica la fecha de inicio.";
    if (!form.hora_inicio || !form.hora_fin) return "Completa los horarios.";
    if (form.hora_inicio === form.hora_fin) return "Hora de entrada y salida no pueden ser iguales.";
    return null;
  };

  // Primer paso: valida y pide aceptar el reemplazo de la pauta anterior.
  const pedirConfirmacion = () => {
    const err = validar();
    if (err) { setError(err); return; }
    setError("");
    setConfirmando(true);
  };

  const handleConfirmar = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await api.post("/turnos/pauta-4x4", {
        usuario_id:    form.usuario_id,
        instalacion_id: form.instalacion_id,
        fecha_inicio:  form.fecha_inicio,
        hora_inicio:   form.hora_inicio,
        hora_fin:      form.hora_fin,
        reemplazar:    true,
      });
      setResultado(res);
      onSuccess();
    } catch (e) {
      setConfirmando(false);
      setError(e.message || "Error al generar la pauta.");
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <Aparecer salida desplazar={false} className="admin-modal-overlay" style={{
      position: "fixed", inset: 0, background: "rgba(14,23,20,0.85)",
      display: "flex", alignItems: "center", justifyContent: "center",
      zIndex: 1000, padding: 16,
    }}>
      <Aparecer salida className="admin-modal" style={{
        background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius,
        padding: 28, width: "100%", maxWidth: 540, maxHeight: "90vh", overflowY: "auto",
      }}>
        {/* Header */}
        <div className="admin-list-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
          <div className="admin-list-row__main">
            <div style={{ fontWeight: 800, fontSize: 17, color: T.text }}>Generar Pauta 4×4</div>
            <div style={{ fontSize: 12, color: T.textMut, marginTop: 2 }}>
              6 meses · 4 trabajo / 4 descanso
            </div>
          </div>
          <button className="touch-target gc-accion-btn gc-accion-btn--morado" aria-label="Cerrar" onClick={onClose} style={{
            background: "none", border: "none", color: T.textMut, fontSize: 20,
            cursor: "pointer", lineHeight: 1,
          }}><Icon name="x" size={16} /></button>
        </div>

        {/* Resultado de éxito */}
        {resultado ? (
          <div>
            <div style={{
              background: resultado.creados > 0 ? T.accentGhost : T.redGhost,
              border: `1px solid ${resultado.creados > 0 ? T.accent : T.red}`,
              borderRadius: T.radius, padding: 16, marginBottom: 20,
            }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: resultado.creados > 0 ? T.accent : T.red, marginBottom: 8 }}>
                {resultado.creados > 0 ? <><Icon name="check" size={16} />{" Pauta generada correctamente"}</> : <><Icon name="triangle-alert" size={16} />{" Sin turnos creados"}</>}
                {resultado.esNocturno && <span style={{ fontWeight: 400, fontSize: 12, marginLeft: 8 }}><Icon name="moon" size={16} /> nocturno</span>}
              </div>
              <div style={{ fontSize: 13, color: T.text }}>
                <span style={{ fontWeight: 700 }}>{resultado.creados}</span> turnos creados
                {resultado.omitidos > 0 && (
                  <span style={{ color: T.yellow }}> · {resultado.omitidos} omitidos por conflicto</span>
                )}
              </div>
              {resultado.advertencia && (
                <div style={{ fontSize: 12, color: T.yellow, marginTop: 8 }}>{resultado.advertencia}</div>
              )}
            </div>

            {resultado.detalles_omitidos?.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <SubHeader title="Días omitidos" />
                {resultado.detalles_omitidos.map((d, i) => (
                  <div key={i} style={{
                    background: T.bgInput, borderRadius: T.radius, padding: "8px 12px",
                    marginBottom: 6, fontSize: 12, color: T.textSec,
                    display: "flex", justifyContent: "space-between",
                  }}>
                    <span>{d.fecha}</span>
                    <span style={{ color: T.yellow }}>{d.motivo}</span>
                  </div>
                ))}
              </div>
            )}

            <Btn full onClick={onClose}>Cerrar</Btn>
          </div>
        ) : (
          <>
            <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: T.textSec, marginBottom: 8, letterSpacing: 1.5, textTransform: "uppercase" }}>
              Guardia (GGSS)
            </label>
            <BarraFiltros
              busqueda={busqueda} onBusqueda={setBusqueda}
              placeholder="Buscar por nombre, RUT o instalación…"
              filtros={filtrosGuardia} filtro={filtroPersonal} onFiltro={setFiltroPersonal}
              etiquetaGrupo="Filtrar guardias"
            />
            <div role="listbox" aria-label="Guardias" style={{
              maxHeight: 210, overflowY: "auto", border: `1px solid ${T.border}`,
              borderRadius: T.radius, background: T.bgInput, marginBottom: 14,
            }}>
              {listaGuardias.length === 0 ? (
                <SinCoincidencias hayFiltros={!!busqueda || filtroPersonal !== "todos"} onLimpiar={() => { setBusqueda(""); setFiltroPersonal("todos"); }}>
                  Ningún guardia coincide.
                </SinCoincidencias>
              ) : listaGuardias.map((g) => {
                const sel = g.id === form.usuario_id;
                return (
                  <button key={g.id} type="button" role="option" aria-selected={sel} onClick={() => elegirGuardia(g)} style={{
                    display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left",
                    padding: "9px 12px", minHeight: 44, cursor: "pointer", fontFamily: FONT.ui,
                    background: sel ? T.accentGhost : "transparent", color: T.text,
                    border: "none", borderLeft: `3px solid ${sel ? T.accent : "transparent"}`,
                    borderBottom: `1px solid ${T.border}`,
                  }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 13, fontWeight: 600 }}>{g.nombre}</span>
                      <span style={{ display: "block", fontSize: 11, color: T.textMut }}>
                        {formatearRut(g.rut)} · {nombreInstalacion(g.instalacion_asignada_id) || "sin instalación"}
                      </span>
                    </span>
                    {sel && <Icon name="check" size={16} color={T.accent} />}
                  </button>
                );
              })}
            </div>

            <Select
              label="Instalación donde hará la pauta"
              value={form.instalacion_id}
              onChange={set("instalacion_id")}
              placeholder={guardiaSel ? "Seleccionar instalación..." : "Primero elige al guardia"}
              options={instalaciones
                .filter((i) => i.estado === "activo" && !esCentroOperativo(i))
                .map((i) => ({
                  value: i.id,
                  label: i.id === instalacionHabitual ? `${i.nombre} (habitual)` : i.nombre,
                }))}
            />
            {guardiaSel && form.instalacion_id && instalacionHabitual && form.instalacion_id !== instalacionHabitual && (
              <div style={{ fontSize: 12, color: T.yellow, marginTop: -8, marginBottom: 14 }}>
                Cambio de instalación: {guardiaSel.nombre} está asignado a {nombreInstalacion(instalacionHabitual)}. Al generar la pauta, su instalación asignada pasará a {nombreInstalacion(form.instalacion_id)}.
              </div>
            )}

            <div style={{ fontSize: 12, fontWeight: 500, color: T.textSec, marginBottom: 6 }}>Primer día de la pauta</div>
            <div style={{ fontSize: 11, color: T.textMut, marginBottom: 8 }}>
              Elige el primer día: se marcan solos los 92 turnos de 6 meses (4 días de trabajo, 4 de descanso).
            </div>
            <div style={{ marginBottom: 14 }}>
              <CalendarioRango
                marcados={form.fecha_inicio ? Array.from({ length: 184 }, (_, i) => i % 8 < 4 ? sumarDias(form.fecha_inicio, i) : null).filter(Boolean) : []}
                destacados={form.fecha_inicio ? [form.fecha_inicio] : []}
                onElegir={(iso) => set("fecha_inicio")(iso)}
              />
            </div>

            <Select
              label="Horario"
              value={`${form.hora_inicio}-${form.hora_fin}`}
              onChange={(v) => { const [hora_inicio, hora_fin] = v.split("-"); setForm((f) => ({ ...f, hora_inicio, hora_fin })); }}
              placeholder="Seleccionar horario..."
              options={HORARIOS_PAUTA.map(([ini, fin]) => ({ value: `${ini}-${fin}`, label: `${ini} a ${fin}` }))}
            />

            {/* Aviso turno nocturno */}
            {esNocturno && (
              <div style={{
                background: T.bgCard, border: "1px solid #7A4EBF",
                borderRadius: T.radius, padding: "8px 12px", marginBottom: 14,
                fontSize: 12, color: T.focusText, display: "flex", gap: 8, alignItems: "center",
              }}>
                <span><Icon name="moon" size={16} /></span>
                <span>Turno nocturno detectado — la salida ({form.hora_fin}) ocurre al día siguiente.</span>
              </div>
            )}

            {confirmando && (
              <div role="alert" style={{
                background: T.yellowGhost, border: `1px solid ${T.yellow}`, borderRadius: T.radius,
                padding: "12px 14px", marginBottom: 16, fontSize: 13, color: T.text,
              }}>
                <div style={{ fontWeight: 700, color: T.yellow, marginBottom: 4 }}>Se reemplazará la pauta actual</div>
                <div style={{ fontSize: 12, color: T.textSec, lineHeight: 1.5 }}>
                  Se eliminará la pauta anterior de {guardiaSel?.nombre || "este guardia"} (todos sus turnos programados de hoy en adelante, en cualquier instalación) y se crearán 92 turnos nuevos entre el {form.fecha_inicio} y el {sumarDias(form.fecha_inicio, 183)}.
                </div>
              </div>
            )}

            {error && (
              <div style={{
                background: T.redGhost, border: `1px solid ${T.red}`,
                borderRadius: T.radius, padding: "10px 14px", marginBottom: 14,
                fontSize: 13, color: T.red,
              }}>
                {error}
              </div>
            )}

            <div className="admin-actions" style={{ display: "flex", gap: 10 }}>
              {confirmando ? (
                <>
                  <Btn variant="outline" onClick={() => setConfirmando(false)} disabled={loading}>Volver</Btn>
                  <Btn full onClick={handleConfirmar} loading={loading}>Aceptar y reemplazar</Btn>
                </>
              ) : (
                <>
                  <Btn variant="outline" onClick={onClose} disabled={loading}>Cancelar</Btn>
                  <Btn full onClick={pedirConfirmacion}>Generar pauta</Btn>
                </>
              )}
            </div>
          </>
        )}
      </Aparecer>
    </Aparecer>,
    document.body
  );
}

export function AdminTurnos() {
  const [turnos, setTurnos] = useState([]);
  const [guardias, setGuardias] = useState([]);
  const [instalaciones, setInstalaciones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [lunes, setLunes] = useState(() => lunesDe(ahoraChile().fecha));
  const [filtroInstalacion, setFiltroInstalacion] = useState("");
  const [filtroGuardia, setFiltroGuardia] = useState("");
  const [turnoEditando, setTurnoEditando] = useState(null);
  const [aviso, setAviso] = useState("");

  const cargarTurnos = async () => {
    setCargando(true);
    try {
      const data = await api.get(`/turnos?desde=${lunes}&hasta=${sumarDias(lunes, 6)}`);
      setTurnos(Array.isArray(data) ? data : (data.data ?? []));
    } catch (e) {
      console.error("Error cargando turnos:", e);
    } finally {
      setCargando(false);
    }
  };

  const cargarRecursos = async () => {
    try {
      const [listaUsuarios, listaInstalaciones] = await Promise.all([
        api.get("/usuarios?limit=200"),
        api.get("/instalaciones"),
      ]);
      const usuarios = Array.isArray(listaUsuarios) ? listaUsuarios : (listaUsuarios.data ?? []);
      setGuardias(usuarios.filter((u) => [ROLES.GGSS].includes(u.rol)));
      setInstalaciones(Array.isArray(listaInstalaciones) ? listaInstalaciones : (listaInstalaciones.data ?? []));
    } catch (e) {
      console.error("Error cargando recursos:", e);
    }
  };

  useEffect(() => { cargarRecursos(); }, []);
  useEffect(() => { cargarTurnos(); }, [lunes]);

  const onTurnoGuardado = () => {
    setTurnoEditando(null);
    setAviso("Turno actualizado correctamente");
    setTimeout(() => setAviso(""), 4000);
    cargarTurnos();
  };

  const { fecha: hoy } = ahoraChile();
  const visibles = turnos
    .filter((t) => t.estado !== "cancelado")
    .filter((t) => !filtroInstalacion || t.instalacion_id === filtroInstalacion)
    .filter((t) => !filtroGuardia || t.usuario_id === filtroGuardia);

  // Resumen de cobertura de la semana: usa todos los turnos vigentes (los filtros de abajo no cambian los huecos).
  const vigentes = turnos.filter((t) => t.estado !== "cancelado");
  const conTurnoInst = new Set(vigentes.map((t) => t.instalacion_id));
  const conTurnoGuardia = new Set(vigentes.map((t) => t.usuario_id));
  const instOperativas = instalaciones.filter((i) => i.estado === "activo" && !esCentroOperativo(i));
  const instSinTurnos = instOperativas.filter((i) => !conTurnoInst.has(i.id)).length;
  const guardiasActivos = guardias.filter((g) => g.estado === "activo");
  const guardiasSinTurno = guardiasActivos.filter((g) => !conTurnoGuardia.has(g.id)).length;
  const turnosHoy = vigentes.filter((t) => String(t.fecha).slice(0, 10) === hoy).length;

  const inputStyle = {
    width: "100%", padding: "10px 12px", borderRadius: T.radius, border: `1px solid ${T.border}`,
    background: T.bgCard, color: T.text, fontSize: 13, marginBottom: 10, boxSizing: "border-box",
    fontFamily: FONT.ui,
  };

  return (
    <Aparecer className="admin-screen admin-visual adminturnos g8-visual">
      <SectionHeader
        title="Turnos"
        sub="Programación semanal de todas las instalaciones"
        action={{ label: <><Icon name="zap" size={16} />{" Generar Pauta 4×4"}</>, onClick: () => setModalAbierto(true) }}
      />

      {!cargando && instOperativas.length > 0 && (
        <ResumenAnillo porcentaje={Math.round(((instOperativas.length - instSinTurnos) / instOperativas.length) * 100)} titulo="Instalaciones con turnos"
          sub={`${instOperativas.length - instSinTurnos} de ${instOperativas.length} esta semana`}
          cifras={[
            { icono: "building-2", valor: instSinTurnos, etiqueta: "Instalaciones sin turnos", tono: instSinTurnos ? "ambar" : "verde" },
            { icono: "user-round-check", valor: guardiasSinTurno, etiqueta: "Guardias sin turno", tono: guardiasSinTurno ? "ambar" : "verde" },
            { icono: "clock", valor: turnosHoy, etiqueta: "Turnos hoy" },
          ]} />
      )}

      <div className="admin-visual__filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", margin: "4px 0 12px" }}>
        <Selector etiqueta="Filtrar por instalación" value={filtroInstalacion || "__todos__"} onChange={(valor) => { const v = valor === "__todos__" ? "" : valor; setFiltroInstalacion(v); }} opciones={[{ valor: "__todos__", etiqueta: "Todas las instalaciones" }, ...instalaciones.map((i) => ({ valor: i.id, etiqueta: i.nombre }))]} />
        <Selector etiqueta="Filtrar por guardia" value={filtroGuardia || "__todos__"} onChange={(valor) => { const v = valor === "__todos__" ? "" : valor; setFiltroGuardia(v); }} opciones={[{ valor: "__todos__", etiqueta: "Todos los guardias" }, ...guardias.map((g) => ({ valor: g.id, etiqueta: g.nombre }))]} />
        <div style={{ fontSize: 12, color: T.textMut, marginLeft: "auto" }}>
          {visibles.length} turno{visibles.length === 1 ? "" : "s"} esta semana
        </div>
      </div>

      <Aviso mensaje={aviso} />

      {!cargando && visibles.length === 0 && <div className="g8-vacio">No hay turnos para esta semana y estos filtros.</div>}

      {cargando && turnos.length === 0 ? (
        <Esqueleto filas={3} alto={64} />
      ) : (
        <SemanaTurnos
          lunes={lunes}
          hoy={hoy}
          turnos={visibles}
          onCambiarSemana={setLunes}
          onEditar={setTurnoEditando}
        />
      )}

      <AnimatePresence>{modalAbierto && (
        <ModalPauta4x4
          onClose={() => setModalAbierto(false)}
          onSuccess={cargarTurnos}
          guardias={guardias}
          instalaciones={instalaciones}
        />
      )}</AnimatePresence>

      <AnimatePresence>{turnoEditando && (
        <ModalEditarTurno
          turno={turnoEditando}
          turnos={turnos}
          guardias={guardias}
          instalaciones={instalaciones}
          inputStyle={inputStyle}
          onClose={() => setTurnoEditando(null)}
          onGuardado={onTurnoGuardado}
        />
      )}</AnimatePresence>
    </Aparecer>
  );
}
