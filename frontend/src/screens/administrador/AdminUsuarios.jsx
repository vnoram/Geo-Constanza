import "../Grupo8Visual.css";
import { AnimatePresence } from "framer-motion";
import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import { Selector } from "../../components/ui/Selector";
import "./AdminVisual.css";
import { ResumenAnillo } from "../../components/ui/ResumenAnillo";
import { BarraFiltros, SinCoincidencias } from "../../components/ui/BarraFiltros";
import { normalizar, normalizarRut } from "../../utils/tiempo";
import { Icon } from "../../components/ui/Icon";
import { useState, useEffect } from "react";
import { FONT, T } from "../../theme/theme";
import { Badge } from "../../components/ui/Badge";
import { Btn } from "../../components/ui/Btn";
import { Dialogo } from "../../components/ui/Dialogo";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { api } from "../../services/api";
import { esCentroOperativo } from "../../utils/instalaciones";
import { ROLES as ROL } from "../../constants/roles";
import { formatearRut } from "../../utils/rut";

// ─── Constantes ───────────────────────────────────────────────────────────────
// Admin no se asigna desde la interfaz: las cuentas de administrador se crean fuera del sistema.
const ROLES_DISPONIBLES = [ROL.GGSS, ROL.SUPERVISOR, ROL.OPERADOR_CENTRAL];
const ROL_LABEL = { [ROL.GGSS]: "GGSS", [ROL.SUPERVISOR]: "Supervisor", [ROL.OPERADOR_CENTRAL]: "Central", [ROL.ADMINISTRADOR]: "Admin" };
const ROL_BADGE = { [ROL.GGSS]: "accent", [ROL.SUPERVISOR]: "yellow", [ROL.OPERADOR_CENTRAL]: "focus", [ROL.ADMINISTRADOR]: "red" };

// Categorías de la lista, de mayor a menor jerarquía: Central > Supervisor > Guardias.
const GRUPOS = [
  { clave: "central",      roles: [ROL.OPERADOR_CENTRAL],                 titulo: "Central de monitoreo" },
  { clave: "supervisores", roles: [ROL.SUPERVISOR],                       titulo: "Supervisores" },
  { clave: "guardias",     roles: [ROL.GGSS],    titulo: "Guardias (GGSS)" },
];

const VACÍO = { rut: "", nombre: "", email: "", telefono: "", rol: ROL.GGSS, instalacionIds: [], instalacion_asignada_id: "" };

// ─── Helpers de UI ────────────────────────────────────────────────────────────
const inputStyle = {
  width: "100%", padding: "10px 12px", boxSizing: "border-box",
  background: T.bgInput, border: `1px solid ${T.border}`,
  borderRadius: T.radius, color: T.text, fontSize: 14,
  fontFamily: FONT.ui,
};

function Field({ label, required, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: "block", fontSize: 12, color: T.textSec, marginBottom: 6 }}>
        {label}{required && " *"}
      </label>
      {children}
    </div>
  );
}

// ─── Modal Crear / Editar ─────────────────────────────────────────────────────
function UsuarioModal({ inicial, instalaciones: todas, onClose, onSaved }) {
  // Los centros operativos son de la central; supervisores y guardias solo ven recintos operativos.
  const instalaciones = todas.filter((i) => !esCentroOperativo(i));
  const centros = todas.filter(esCentroOperativo);
  const esEdicion    = !!inicial?.id;
  const [form, setForm]       = useState(inicial ?? VACÍO);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState(null);

  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  const toggleInstalacion = (id) =>
    setForm((f) => ({
      ...f,
      instalacionIds: f.instalacionIds.includes(id)
        ? f.instalacionIds.filter((x) => x !== id)
        : [...f.instalacionIds, id],
    }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!form.rut.trim() || !form.nombre.trim() || !form.email.trim()) {
      setError("RUT, nombre y email son obligatorios.");
      return;
    }

    // Construir payload limpio. La contraseña nunca la define el admin: el servidor envía una invitación por correo.
    const payload = { ...form };
    if (payload.rol !== ROL.SUPERVISOR)           delete payload.instalacionIds;
    if (![ROL.GGSS, ROL.OPERADOR_CENTRAL].includes(payload.rol)) delete payload.instalacion_asignada_id;

    setLoading(true);
    try {
      if (esEdicion) {
        await api.put(`/usuarios/${inicial.id}`, payload);
      } else {
        await api.post("/usuarios", payload);
      }
      onSaved();
    } catch (err) {
      setError(err.message || "Error al guardar.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Aparecer salida desplazar={false} className="admin-modal-overlay" style={{
      position: "fixed", inset: 0, zIndex: 100,
      background: "rgba(14,23,20,0.88)", backdropFilter: "blur(4px)",
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: 16,
    }}>
      <Aparecer salida className="admin-modal" style={{
        background: T.bgCard, border: `1px solid ${T.border}`,
        borderRadius: T.radius, padding: 24, width: "100%", maxWidth: 480,
        maxHeight: "90vh", overflowY: "auto",
      }}>
        <div className="admin-list-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <span style={{ fontWeight: 700, fontSize: 16, color: T.text }}>
            {esEdicion ? "Editar Usuario" : "Crear Usuario"}
          </span>
          <button className="touch-target gc-accion-btn gc-accion-btn--morado" aria-label="Cerrar" onClick={onClose} style={{ background: "none", border: "none", color: T.textMut, fontSize: 20, cursor: "pointer" }}><Icon name="x" size={16} /></button>
        </div>

        <form onSubmit={handleSubmit}>
          {/* Fila 1: RUT + Rol */}
          <div className="admin-form-grid" style={{ display: "grid", gap: "0 12px" }}>
            <Field label="RUT" required>
              <input className="touch-target" style={inputStyle} value={form.rut} onChange={(e) => set("rut", e.target.value)} placeholder="12345678-9" />
            </Field>
            <Field label="Rol" required>
              <fieldset className="g8-rol" disabled={form.rol === ROL.ADMINISTRADOR}><Selector bloque etiqueta="Rol" value={form.rol} onChange={(valor) => set("rol", valor)} opciones={[...(form.rol === ROL.ADMINISTRADOR ? [{ valor: ROL.ADMINISTRADOR, etiqueta: ROL_LABEL[ROL.ADMINISTRADOR] }] : []), ...ROLES_DISPONIBLES.map(r => ({ valor: r, etiqueta: ROL_LABEL[r] }))]} /></fieldset>
            </Field>
          </div>

          <Field label="Nombre completo" required>
            <input className="touch-target" style={inputStyle} value={form.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="Ej: Andrés Martínez" />
          </Field>

          <Field label="Email" required>
            <input className="touch-target" style={inputStyle} type="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="usuario@geoconstanza.cl" />
          </Field>

          {!esEdicion && (
            <p style={{ fontSize: 12, color: T.textSec, margin: "0 0 14px" }}>
              La persona recibirá un correo con un enlace (válido 72 horas) para elegir su propia contraseña.
            </p>
          )}

          <Field label="Teléfono">
            <input className="touch-target" style={inputStyle} value={form.telefono} onChange={(e) => set("telefono", e.target.value)} placeholder="+56 9 1234 5678" />
          </Field>

          {/* Instalación única — solo para GGSS */}
          {[ROL.GGSS].includes(form.rol) && (
            <Field label="Instalación asignada">
              <Selector bloque etiqueta="Instalación asignada" value={form.instalacion_asignada_id || "__todos__"} onChange={(valor) => { const v = valor === "__todos__" ? "" : valor; set("instalacion_asignada_id", v); }} opciones={[{ valor: "__todos__", etiqueta: "Sin asignar" }, ...instalaciones.map((i) => ({ valor: i.id, etiqueta: i.nombre }))]} />
            </Field>
          )}

          {/* Centro operativo — solo para el Operador Central */}
          {form.rol === ROL.OPERADOR_CENTRAL && (
            <Field label="Centro operativo asignado">
              <Selector bloque etiqueta="Centro operativo asignado" value={form.instalacion_asignada_id || "__todos__"} onChange={(valor) => { const v = valor === "__todos__" ? "" : valor; set("instalacion_asignada_id", v); }} opciones={[{ valor: "__todos__", etiqueta: "Sin asignar" }, ...centros.map((i) => ({ valor: i.id, etiqueta: i.nombre }))]} />
            </Field>
          )}

          {/* Multi-check de instalaciones — solo para Supervisor */}
          {form.rol === ROL.SUPERVISOR && (
            <Field label="Área de cobertura (instalaciones asignadas)">
              {instalaciones.length === 0 ? (
                <div style={{ fontSize: 13, color: T.textMut }}>No hay instalaciones creadas aún.</div>
              ) : (
                <div style={{
                  border: `1px solid ${T.border}`, borderRadius: T.radius,
                  background: T.bgInput, maxHeight: 190, overflowY: "auto",
                }}>
                  {instalaciones.map((inst) => {
                    const sel = form.instalacionIds.includes(inst.id);
                    return (
                      <label key={inst.id} style={{
                        display: "flex", alignItems: "center", gap: 10,
                        padding: "9px 12px", cursor: "pointer",
                        background: sel ? T.accentGhost : "transparent",
                        borderBottom: `1px solid ${T.border}22`,
                        transition: "background 0.15s",
                      }}>
                        <input
                          type="checkbox"
                          checked={sel}
                          onChange={() => toggleInstalacion(inst.id)}
                          style={{ accentColor: T.accent, width: 15, height: 15, cursor: "pointer", flexShrink: 0 }}
                        />
                        <div>
                          <div style={{ fontSize: 13, color: T.text, fontWeight: sel ? 700 : 400 }}>
                            {inst.nombre}
                          </div>
                          <div style={{ fontSize: 10, color: T.textMut }}>
                            Criticidad: {inst.nivel_criticidad ?? "—"}
                            {inst.direccion && ` · ${inst.direccion}`}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
              {form.instalacionIds.length > 0 && (
                <div style={{ fontSize: 11, color: T.accent, marginTop: 5 }}>
                  {form.instalacionIds.length} instalación(es) seleccionada(s)
                </div>
              )}
            </Field>
          )}

          {error && (
            <div style={{ marginBottom: 12, padding: "8px 12px", borderRadius: T.radius, background: T.redGhost, color: T.red, fontSize: 13 }}>
              {error}
            </div>
          )}

          <div className="admin-actions" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <Btn type="button" variant="ghost" onClick={onClose} disabled={loading}>Cancelar</Btn>
            <Btn loading={loading}>{esEdicion ? "Guardar cambios" : "Crear usuario"}</Btn>
          </div>
        </form>
      </Aparecer>
    </Aparecer>
  );
}

// ─── Pantalla principal ────────────────────────────────────────────────────────
export function AdminUsuarios() {
  const [usuarios, setUsuarios]           = useState([]);
  const [instalaciones, setInstalaciones] = useState([]);
  const [loading, setLoading]             = useState(true);
  const [modal, setModal]                 = useState(null); // null | { data }
  const [desactivando, setDesactivando]   = useState(null);
  const [busqueda, setBusqueda]           = useState("");
  const [filtro, setFiltro]               = useState("todos");

  const cargar = async () => {
    try {
      const [usRes, instRes] = await Promise.all([
        api.get("/usuarios?limit=200"),
        api.get("/instalaciones"),
      ]);
      // Esta pantalla gestiona al personal: los administradores no se listan, editan ni desactivan aquí.
      setUsuarios((usRes.data ?? []).filter((u) => u.rol !== ROL.ADMINISTRADOR));
      setInstalaciones(Array.isArray(instRes) ? instRes : (instRes.data ?? []));
    } catch { /* mantener estado */ }
    finally { setLoading(false); }
  };

  useEffect(() => { cargar(); }, []);

  const abrirEditar = (u) => {
    const instalacionIds = (u.instalaciones_sup ?? [])
      .map((s) => s.instalacion_id ?? s.instalacion?.id)
      .filter(Boolean);
    setModal({
      id: u.id,
      rut: u.rut,
      nombre: u.nombre,
      email: u.email,
      telefono: u.telefono ?? "",
      rol: u.rol,
      instalacionIds,
      instalacion_asignada_id: u.instalacion_asignada_id ?? "",
    });
  };

  const [confirmandoDesactivar, setConfirmandoDesactivar] = useState(null);
  const handleDesactivar = (id) => setConfirmandoDesactivar(id);
  const desactivarConfirmado = async () => {
    const id = confirmandoDesactivar;
    setDesactivando(id);
    try {
      await api.patch(`/usuarios/${id}/desactivar`);
      setUsuarios((prev) => prev.map((u) => u.id === id ? { ...u, estado: "inactivo" } : u));
      setConfirmandoDesactivar(null);
    } finally {
      setDesactivando(null);
    }
  };

  // Resumen y filtros: se calculan sobre los usuarios cargados.
  const activos = usuarios.filter((u) => u.estado === "activo");
  const porcentajeActivos = usuarios.length ? Math.round((activos.length / usuarios.length) * 100) : 0;
  const deRoles = (roles) => usuarios.filter((u) => roles.includes(u.rol));
  const sinAsignacion = (u) => u.estado === "activo" && ((u.rol === ROL.GGSS && !u.instalacion_asignada) || (u.rol === ROL.SUPERVISOR && (u.instalaciones_sup ?? []).length === 0));
  const nSinAsignacion = usuarios.filter(sinAsignacion).length;
  const FILTROS = [
    { id: "todos", etiqueta: "Todos", n: usuarios.length, ok: () => true },
    ...GRUPOS.map((g) => ({ id: g.clave, etiqueta: g.titulo.replace(" de monitoreo", "").replace(" (GGSS)", ""), n: deRoles(g.roles).length, ok: (u) => g.roles.includes(u.rol) })),
    { id: "sinAsignacion", etiqueta: "Sin asignación", n: nSinAsignacion, ok: sinAsignacion, alerta: true },
    { id: "inactivos", etiqueta: "Inactivos", n: usuarios.length - activos.length, ok: (u) => u.estado !== "activo" },
  ];
  const filtroActual = FILTROS.find((f) => f.id === filtro) ?? FILTROS[0];
  const termino = normalizar(busqueda);
  const terminoRut = normalizarRut(busqueda);
  const visibles = usuarios.filter((u) => filtroActual.ok(u) && (!termino
    || normalizar(`${u.nombre} ${u.email}`).includes(termino) || normalizarRut(u.rut).includes(terminoRut)));
  const cifraGrupo = (clave, icono) => {
    const g = GRUPOS.find((x) => x.clave === clave);
    return { icono, valor: deRoles(g.roles).length, etiqueta: g.titulo, tono: "teal", onClick: () => setFiltro(clave) };
  };

  return (
    <Aparecer className="admin-screen admin-visual adminusuarios g8-visual">
      {confirmandoDesactivar && (
        <Dialogo titulo="Desactivar usuario" mensaje="El usuario ya no podrá iniciar sesión. Podrás verlo como inactivo en la lista." confirmarLabel="Desactivar" variante="rechazar"
          onConfirmar={desactivarConfirmado} onCancelar={() => setConfirmandoDesactivar(null)} />
      )}
      <SectionHeader
        title="Usuarios"
        sub="Gestión de personal del sistema"
        action={{ label: "+ Crear", onClick: () => setModal(VACÍO) }}
      />

      {!loading && usuarios.length > 0 && (
        <>
          <ResumenAnillo porcentaje={porcentajeActivos} titulo="Usuarios activos" sub={`${activos.length} de ${usuarios.length} cargados`}
            alerta={nSinAsignacion > 0 ? `${nSinAsignacion} sin instalación asignada` : null}
            cifras={[
              cifraGrupo("central", "radio-tower"),
              { ...cifraGrupo("supervisores", "user-round-check"), tono: "morado" },
              cifraGrupo("guardias", "users"),
              nSinAsignacion
                ? { icono: "triangle-alert", valor: nSinAsignacion, etiqueta: "Sin asignación · ver", tono: "ambar", onClick: () => setFiltro("sinAsignacion") }
                : { icono: "circle-check", valor: 0, etiqueta: "Todos con asignación", tono: "verde" },
            ]} />
          <BarraFiltros busqueda={busqueda} onBusqueda={setBusqueda} placeholder="Buscar por nombre, correo o RUT…"
            filtros={FILTROS} filtro={filtro} onFiltro={setFiltro} etiquetaGrupo="Filtrar por rol o estado" />
        </>
      )}

      {loading && (
        <Esqueleto filas={3} alto={64} />
      )}

      {!loading && usuarios.length === 0 && <div className="g8-vacio">No hay usuarios para mostrar.</div>}
      {!loading && usuarios.length > 0 && visibles.length === 0 && (
        <SinCoincidencias hayFiltros={!!busqueda || filtro !== "todos"} onLimpiar={() => { setBusqueda(""); setFiltro("todos"); }}>
          Ningún usuario coincide con la búsqueda o el filtro.
        </SinCoincidencias>
      )}

      {!loading && GRUPOS.map(({ clave, roles, titulo }) => {
        const delGrupo = visibles.filter((u) => roles.includes(u.rol));
        if (delGrupo.length === 0) return null;
        return (
          <section key={clave} style={{ marginBottom: 22 }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 8, margin: "4px 0 8px",
              paddingBottom: 6, borderBottom: `1px solid ${T.border}`,
            }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: T.textSec, letterSpacing: 0.4, textTransform: "uppercase" }}>{titulo}</span>
              <Badge color={ROL_BADGE[roles[0]] ?? "accent"}>{delGrupo.length}</Badge>
            </div>
            <div className="admin-visual__grid">{delGrupo.map((u) => {
        const instSup = u.instalaciones_sup ?? [];
        return (
          <Aparecer grupo="AdminUsuarios.jsx:14994" className="admin-card" key={u.id} style={{
            background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius,
            padding: "12px 14px", marginBottom: 6,
            borderLeft: `3px solid ${u.estado === "activo" ? T.accent : T.red}`,
          }}>
            <div className="admin-list-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              {/* Info */}
              <div className="admin-list-row__main" style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 3 }}>
                  <span style={{ fontWeight: 700, fontSize: 14, color: T.text }}>{u.nombre}</span>
                  <Badge color={ROL_BADGE[u.rol] ?? "accent"}>{ROL_LABEL[u.rol] ?? u.rol}</Badge>
                  {u.estado !== "activo" && <Badge color="red">{u.estado}</Badge>}
                </div>
                <div className="admin-user-meta" style={{ fontSize: 11, color: T.textMut }}>
                  <span className="admin-user-meta__text admin-user-meta__email">{u.email}</span>
                  <span className="admin-user-meta__text">· {formatearRut(u.rut)}</span>
                </div>

                {/* Área del supervisor: chips de instalaciones */}
                {u.rol === ROL.SUPERVISOR && instSup.length > 0 && (
                  <div style={{ marginTop: 5, display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {instSup.map((s) => {
                      const instId   = s.instalacion_id ?? s.instalacion?.id;
                      const instNombre = s.instalacion?.nombre ?? instId;
                      return (
                        <span key={instId} style={{
                          fontSize: 10, background: T.yellowGhost, color: T.yellow,
                          padding: "2px 8px", borderRadius: 4, fontWeight: 600,
                          border: `1px solid ${T.yellow}33`,
                        }}>
                          {instNombre}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Distintivo de la central de monitoreo */}
                {u.rol === ROL.OPERADOR_CENTRAL && (
                  <div style={{ marginTop: 5 }}>
                    <span style={{
                      fontSize: 10, background: T.focusGhost, color: T.focusText,
                      padding: "2px 8px", borderRadius: 4, fontWeight: 600,
                      border: `1px solid ${T.focusText}33`,
                    }}>
                      CENTRAL
                    </span>
                  </div>
                )}

                {/* Centro operativo de la central */}
                {u.rol === ROL.OPERADOR_CENTRAL && u.instalacion_asignada && (
                  <div style={{ marginTop: 5 }}>
                    <span style={{
                      fontSize: 10, background: T.focusGhost, color: T.focusText,
                      padding: "2px 8px", borderRadius: 4, fontWeight: 600,
                      border: `1px solid ${T.focusText}33`,
                    }}>
                      {u.instalacion_asignada.nombre}
                    </span>
                  </div>
                )}

                {/* Instalación del guardia */}
                {[ROL.GGSS].includes(u.rol) && u.instalacion_asignada && (
                  <div className="admin-user-meta" style={{ fontSize: 10, color: T.textMut, marginTop: 3 }}>
                    <span className="admin-user-meta__text"><Icon name="map-pin" size={16} /> {u.instalacion_asignada.nombre}</span>
                  </div>
                )}
              </div>

              {/* Acciones */}
              <div className="admin-actions" style={{ display: "flex", gap: 6, marginLeft: 10, flexShrink: 0 }}>
                <button
                  className="touch-target gc-accion-btn gc-accion-btn--morado"
                  onClick={() => abrirEditar(u)}
                  style={{
                    background: "transparent", border: `1px solid ${T.border}`,
                    color: T.textSec, fontSize: 11, fontWeight: 700, padding: "5px 10px",
                    borderRadius: 7, cursor: "pointer", fontFamily: FONT.ui,
                  }}
                >
                  Editar
                </button>
                {u.estado === "activo" && (
                  <button
                    className="touch-target gc-accion-btn gc-accion-btn--naranja"
                    onClick={() => handleDesactivar(u.id)}
                    disabled={desactivando === u.id}
                    style={{
                      background: "transparent", border: `1px solid ${T.border}`,
                      color: T.textSec, fontSize: 11, fontWeight: 700, padding: "5px 10px",
                      borderRadius: 7, cursor: "pointer", fontFamily: FONT.ui,
                      opacity: desactivando === u.id ? 0.5 : 1,
                    }}
                  >
                    Desactivar
                  </button>
                )}
              </div>
            </div>
          </Aparecer>
        );
            })}</div>
          </section>
        );
      })}

      <AnimatePresence>{modal && (
        <UsuarioModal
          inicial={modal}
          instalaciones={instalaciones}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); cargar(); }}
        />
      )}</AnimatePresence>
    </Aparecer>
  );
}
