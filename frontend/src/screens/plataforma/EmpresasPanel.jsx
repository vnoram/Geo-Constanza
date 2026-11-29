import { AnimatePresence } from "framer-motion";
import { Aparecer } from "../../components/ui/Aparecer";
import { Esqueleto } from "../../components/ui/Esqueleto";
import { Selector } from "../../components/ui/Selector";
import { useState, useEffect, useCallback } from "react";
import { T, FONT } from "../../theme/theme";
import { Icon } from "../../components/ui/Icon";
import { Btn } from "../../components/ui/Btn";
import { Input } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { api } from "../../services/api";
import { Aviso } from "../../components/ui/Aviso";

const PLANES = [
  { value: "basico", label: "Básico" },
  { value: "estandar", label: "Estándar" },
  { value: "premium", label: "Premium" },
];
const etiquetaPlan = (plan) => PLANES.find((p) => p.value === plan)?.label ?? plan;
const fechaCorta = (iso) => (iso ? new Date(iso).toLocaleDateString("es-CL") : "—");
// Texto sin tildes, mayúsculas ni puntuación del RUT, para buscar de forma tolerante.
const normalizar = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.\s]/g, "").toLowerCase();
const tieneAdmin = (e) => !!e.administradores?.some((a) => a.estado === "activo");

// ─── Cuadro de diálogo base ──────────────────────────────────────
function Dialogo({ titulo, subtitulo, onClose, children }) {
  return (
    <Aparecer salida desplazar={false}
      className="admin-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      style={{
        position: "fixed", inset: 0, background: "rgba(14,23,20,0.88)", backdropFilter: "blur(6px)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16,
      }}
    >
      <Aparecer salida className="admin-modal" style={{
        background: T.bgCard, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: 24,
        width: "100%", maxWidth: 480, maxHeight: "92vh", overflowY: "auto", boxShadow: "0 16px 40px rgba(0,0,0,0.6)",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18, gap: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 18, color: T.text }}>{titulo}</div>
            {subtitulo && <div style={{ fontSize: 12, color: T.textMut, marginTop: 2 }}>{subtitulo}</div>}
          </div>
          <button className="touch-target gc-accion-btn gc-accion-btn--morado" aria-label="Cerrar" onClick={onClose}
            style={{ background: "none", border: "none", color: T.textMut, cursor: "pointer", lineHeight: 1 }}>
            <Icon name="x" size={16} />
          </button>
        </div>
        {children}
      </Aparecer>
    </Aparecer>
  );
}

function MensajeError({ children }) {
  if (!children) return null;
  return (
    <div role="alert" style={{
      border: `1px solid ${T.alert}`, background: T.alertGhost, color: T.alert,
      borderRadius: T.radius, padding: "8px 12px", fontSize: 13, marginBottom: 14,
    }}>{children}</div>
  );
}

// ─── Crear / editar empresa ──────────────────────────────────────
function ModalEmpresa({ inicial, onClose, onGuardada }) {
  const esEdicion = !!inicial?.id;
  const [form, setForm] = useState({
    nombre: inicial?.nombre ?? "", rut: inicial?.rut ?? "", plan: inicial?.plan ?? "estandar",
  });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const set = (campo) => (valor) => setForm((f) => ({ ...f, [campo]: valor }));

  const guardar = async () => {
    setError("");
    if (form.nombre.trim().length < 3) return setError("El nombre debe tener al menos 3 caracteres.");
    if (!form.rut.trim()) return setError("Ingresa el RUT de la empresa.");
    setEnviando(true);
    try {
      const cuerpo = { nombre: form.nombre.trim(), rut: form.rut.trim(), plan: form.plan };
      const resultado = esEdicion
        ? await api.put(`/plataforma/empresas/${inicial.id}`, cuerpo)
        : await api.post("/plataforma/empresas", cuerpo);
      onGuardada(resultado, !esEdicion);
    } catch (e) {
      setError(e.message || "No se pudo guardar la empresa.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialogo titulo={esEdicion ? "Editar empresa" : "Nueva empresa"}
      subtitulo={esEdicion ? "Datos de la empresa cliente" : "Después podrás crear su administrador de gestión"} onClose={onClose}>
      <MensajeError>{error}</MensajeError>
      <Input label="Nombre" value={form.nombre} onChange={set("nombre")} placeholder="Seguridad Alfa Ltda." maxLength={120} />
      <Input label="RUT de la empresa" value={form.rut} onChange={set("rut")} placeholder="76.111.111-K" mono maxLength={14} />
      <div style={{ marginBottom: 18 }}>
        <label style={{ display: "block", fontSize: 12, fontWeight: 500, color: T.textSec, marginBottom: 6 }}>Plan</label>
        <Selector bloque etiqueta="Plan" value={form.plan} onChange={(valor) => set("plan")(valor)} opciones={PLANES.map((p) => ({ valor: p.value, etiqueta: p.label }))} />
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="outline" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={guardar} loading={enviando}>{esEdicion ? "Guardar cambios" : "Crear empresa"}</Btn>
      </div>
    </Dialogo>
  );
}

// ─── Crear el primer administrador de gestión ────────────────────
function ModalAdmin({ empresa, onClose, onCreado }) {
  const [form, setForm] = useState({ rut: "", nombre: "", email: "" });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const set = (campo) => (valor) => setForm((f) => ({ ...f, [campo]: valor }));

  const crear = async () => {
    setError("");
    if (!form.rut.trim() || form.nombre.trim().length < 3 || !form.email.trim()) {
      return setError("Completa RUT, nombre y correo del administrador.");
    }
    setEnviando(true);
    try {
      await api.post(`/plataforma/empresas/${empresa.id}/admin`, {
        rut: form.rut.trim(), nombre: form.nombre.trim(), email: form.email.trim(),
      });
      onCreado();
    } catch (e) {
      setError(e.message || "No se pudo crear el administrador.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialogo titulo="Administrador de gestión" subtitulo={empresa.nombre} onClose={onClose}>
      <p style={{ fontSize: 13, color: T.textSec, margin: "0 0 14px" }}>
        Recibirá un correo para definir su contraseña. Desde ahí gestiona los usuarios, instalaciones y turnos de su empresa.
      </p>
      <MensajeError>{error}</MensajeError>
      <Input label="RUT" value={form.rut} onChange={set("rut")} placeholder="12.345.678-5" mono maxLength={14} />
      <Input label="Nombre completo" value={form.nombre} onChange={set("nombre")} maxLength={120} />
      <Input label="Correo" type="email" value={form.email} onChange={set("email")} placeholder="nombre@empresa.cl" maxLength={160} />
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="outline" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={crear} loading={enviando}>Crear administrador</Btn>
      </div>
    </Dialogo>
  );
}

// ─── Gestionar al administrador existente ────────────────────────
function ModalGestionAdmin({ empresa, admin, onClose, onTerminado }) {
  const [form, setForm] = useState({ nombre: admin.nombre ?? "", email: admin.email ?? "", telefono: admin.telefono ?? "" });
  const [enviando, setEnviando] = useState("");
  const [error, setError] = useState("");
  const set = (campo) => (valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const base = `/plataforma/empresas/${empresa.id}/admin/${admin.id}`;

  const guardar = async () => {
    setError("");
    if (form.nombre.trim().length < 3 || !form.email.trim()) return setError("Completa nombre y correo.");
    setEnviando("guardar");
    try {
      await api.put(base, { nombre: form.nombre.trim(), email: form.email.trim(), telefono: form.telefono.trim() });
      onTerminado("Datos del administrador actualizados.");
    } catch (e) {
      setError(e.message || "No se pudo guardar.");
    } finally { setEnviando(""); }
  };

  const reenviar = async () => {
    setError("");
    setEnviando("reenviar");
    try {
      const r = await api.post(`${base}/invitacion`);
      onTerminado(r?.invitacion_enviada ? "Correo enviado: podrá elegir su contraseña." : "No se pudo enviar el correo. Revisa la configuración de correo.");
    } catch (e) {
      setError(e.message || "No se pudo reenviar el correo.");
    } finally { setEnviando(""); }
  };

  const desactivar = async () => {
    setError("");
    setEnviando("desactivar");
    try {
      await api.patch(`${base}/estado`, { estado: "inactivo" });
      onTerminado("Administrador desactivado. Ahora puedes crear uno nuevo.");
    } catch (e) {
      setError(e.message || "No se pudo desactivar.");
    } finally { setEnviando(""); }
  };

  return (
    <Dialogo titulo="Administrador de gestión" subtitulo={empresa.nombre} onClose={onClose}>
      <MensajeError>{error}</MensajeError>
      <div style={{ fontSize: 12, color: T.textMut, marginBottom: 12 }}>
        RUT: <span style={{ fontFamily: FONT.mono, color: T.textSec }}>{admin.rut}</span> · no se puede modificar, es su usuario de acceso.
      </div>
      <Input label="Nombre completo" value={form.nombre} onChange={set("nombre")} maxLength={120} />
      <Input label="Correo" type="email" value={form.email} onChange={set("email")} maxLength={160} />
      <Input label="Teléfono (opcional)" value={form.telefono} onChange={set("telefono")} maxLength={30} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <Btn variant="outline" onClick={reenviar} loading={enviando === "reenviar"}>Reenviar correo de contraseña</Btn>
        <Btn variant="rechazar" onClick={desactivar} loading={enviando === "desactivar"}>Desactivar administrador</Btn>
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="outline" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={guardar} loading={enviando === "guardar"}>Guardar cambios</Btn>
      </div>
    </Dialogo>
  );
}

// ─── Confirmar suspensión / reactivación ─────────────────────────
function ModalEstado({ empresa, onClose, onCambiado }) {
  const suspender = empresa.estado === "activa";
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const confirmar = async () => {
    setError("");
    setEnviando(true);
    try {
      await api.patch(`/plataforma/empresas/${empresa.id}/estado`, { estado: suspender ? "suspendida" : "activa" });
      onCambiado();
    } catch (e) {
      setError(e.message || "No se pudo cambiar el estado.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialogo titulo={suspender ? "Suspender empresa" : "Reactivar empresa"} subtitulo={empresa.nombre} onClose={onClose}>
      <p style={{ fontSize: 13, color: T.textSec, margin: "0 0 14px" }}>
        {suspender
          ? "Nadie de esta empresa podrá iniciar sesión y las sesiones abiertas se cerrarán al instante. Sus datos se conservan."
          : "Los usuarios de esta empresa volverán a poder iniciar sesión."}
      </p>
      <MensajeError>{error}</MensajeError>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="outline" onClick={onClose}>Cancelar</Btn>
        <Btn variant={suspender ? "rechazar" : "aprobar"} onClick={confirmar} loading={enviando}>{suspender ? "Suspender" : "Reactivar"}</Btn>
      </div>
    </Dialogo>
  );
}

// ─── Pantalla ────────────────────────────────────────────────────
export function EmpresasPanel() {
  const [empresas, setEmpresas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [dialogo, setDialogo] = useState(null); // { tipo: 'empresa'|'admin'|'estado', empresa? }
  const [aviso, setAviso] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("todas"); // 'todas' | 'activas' | 'suspendidas' | 'sinAdmin'

  const cargar = useCallback(async () => {
    setError("");
    try {
      const respuesta = await api.get("/plataforma/empresas");
      setEmpresas(Array.isArray(respuesta) ? respuesta : respuesta.data ?? []);
    } catch (e) {
      setError(e.message || "No se pudieron cargar las empresas.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const cerrar = () => setDialogo(null);
  const terminar = async (mensaje) => {
    setDialogo(null);
    setAviso(mensaje);
    await cargar();
  };

  const activas = empresas.filter((e) => e.estado === "activa").length;
  const suspendidas = empresas.length - activas;
  const totalUsuarios = empresas.reduce((n, e) => n + (e.total_usuarios ?? 0), 0);
  const totalInstalaciones = empresas.reduce((n, e) => n + (e.total_instalaciones ?? 0), 0);
  const sinAdmin = empresas.filter((e) => !tieneAdmin(e)).length;
  const porcentajeActivas = empresas.length ? Math.round((activas / empresas.length) * 100) : 0;
  const FILTROS = [
    { id: "todas", etiqueta: "Todas", n: empresas.length, ok: () => true },
    { id: "activas", etiqueta: "Activas", n: activas, ok: (e) => e.estado === "activa" },
    { id: "suspendidas", etiqueta: "Suspendidas", n: suspendidas, ok: (e) => e.estado !== "activa" },
    { id: "sinAdmin", etiqueta: "Sin admin", n: sinAdmin, ok: (e) => !tieneAdmin(e), alerta: true },
  ];
  const termino = normalizar(busqueda);
  const filtroActual = FILTROS.find((f) => f.id === filtro) ?? FILTROS[0];
  const visibles = empresas.filter((e) => filtroActual.ok(e) && (!termino || normalizar(`${e.nombre} ${e.rut}`).includes(termino)));
  const accion = (icono, etiqueta, onClick, tono = "verde") => (
    <button className={`touch-target gc-accion-btn gc-accion-btn--${tono}`} onClick={onClick} title={etiqueta} aria-label={etiqueta} style={{
      background: "transparent", border: `1px solid ${T.border}`, borderRadius: T.radius, color: T.text,
      minHeight: 34, padding: "0 10px", cursor: "pointer", fontFamily: FONT.ui, fontSize: 12,
      display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
    }}><Icon name={icono} size={14} />{etiqueta}</button>
  );

  return (
    <Aparecer className="gc-audited-screen gc-platform">
      <SectionHeader title="Empresas"
        action={{ label: "Nueva empresa", onClick: () => setDialogo({ tipo: "empresa" }) }} />

      <Aviso mensaje={aviso} />
      <MensajeError>{error}</MensajeError>

      {cargando ? (
        <Esqueleto filas={3} alto={64} />
      ) : empresas.length === 0 && !error ? (
        <div className="gc-empty" style={{ color: T.textMut, fontSize: 13, padding: 24, textAlign: "center" }}>
          Aún no hay empresas. Crea la primera con “Nueva empresa”.
        </div>
      ) : (
        <>
          <div className="empresas-resumen">
            <div className="empresas-anillo">
              <svg viewBox="0 0 96 96" width="96" height="96" role="img" aria-label={`${porcentajeActivas}% de las empresas operando`}>
                <circle cx="48" cy="48" r="38" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="9" />
                <circle cx="48" cy="48" r="38" fill="none" stroke="#50e6cd" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={`${(porcentajeActivas / 100) * 238.76} 238.76`} transform="rotate(-90 48 48)" />
                <text x="48" y="54" textAnchor="middle" fill="#e6f2ee" fontSize="20" fontWeight="600" fontFamily="ui-monospace, monospace">{porcentajeActivas}%</text>
              </svg>
              <div>
                <div className="empresas-anillo__titulo">Empresas operando</div>
                <div className="empresas-anillo__sub">{activas} de {empresas.length} activas</div>
                {sinAdmin > 0 && <div className="empresas-anillo__alerta"><Icon name="triangle-alert" size={13} color={T.yellow} />{sinAdmin} sin administrador</div>}
              </div>
            </div>
            <div className="empresas-cifras">
              {[
                { icono: "building-2", valor: empresas.length, etiqueta: "Empresas registradas", tono: "teal", filtro: "todas" },
                { icono: "users", valor: totalUsuarios, etiqueta: "Usuarios activos", tono: "morado" },
                { icono: "map-pin", valor: totalInstalaciones, etiqueta: "Instalaciones", tono: "teal" },
                { icono: sinAdmin ? "triangle-alert" : "circle-check", valor: sinAdmin, etiqueta: sinAdmin ? "Sin administrador · ver" : "Todas con administrador", tono: sinAdmin ? "ambar" : "verde", filtro: sinAdmin ? "sinAdmin" : null },
              ].map((c) => {
                const contenido = (
                  <>
                    <span className={`empresas-cifra__icono empresas-cifra__icono--${c.tono}`}><Icon name={c.icono} size={16} /></span>
                    <span><b>{c.valor}</b><small>{c.etiqueta}</small></span>
                  </>
                );
                return c.filtro
                  ? <button key={c.etiqueta} type="button" className={`empresas-cifra empresas-cifra--${c.tono}`} onClick={() => setFiltro(c.filtro)}>{contenido}</button>
                  : <div key={c.etiqueta} className="empresas-cifra">{contenido}</div>;
              })}
            </div>
          </div>
          <div className="empresas-barra">
            <label className="empresas-buscar">
              <Icon name="search" size={15} color={T.textMut} />
              <input type="search" value={busqueda} onChange={(ev) => setBusqueda(ev.target.value)} placeholder="Buscar por nombre o RUT…" aria-label="Buscar empresa por nombre o RUT" />
            </label>
            <div className="empresas-filtros" role="group" aria-label="Filtrar por estado">
              {FILTROS.map((f) => (
                <button key={f.id} type="button" aria-pressed={filtro === f.id}
                  className={`empresas-filtro${filtro === f.id ? " empresas-filtro--on" : ""}${f.alerta && f.n ? " empresas-filtro--alerta" : ""}`}
                  onClick={() => setFiltro(f.id)}>
                  {f.alerta && f.n > 0 && <Icon name="triangle-alert" size={13} />}{f.etiqueta} · {f.n}
                </button>
              ))}
            </div>
          </div>
          {visibles.length === 0 && (
            <div className="gc-empty" role="status" style={{ color: T.textMut, fontSize: 13, padding: 24, textAlign: "center" }}>
              Ninguna empresa coincide con la búsqueda o el filtro.
              {(busqueda || filtro !== "todas") && (
                <div style={{ marginTop: 10 }}><Btn variant="outline" onClick={() => { setBusqueda(""); setFiltro("todas"); }}>Limpiar filtros</Btn></div>
              )}
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))", gap: 14 }}>
            {visibles.map((e) => {
              const admin = e.administradores?.find((a) => a.estado === "activo");
              const activa = e.estado === "activa";
              return (
                <Aparecer elemento="article" grupo="plataforma/EmpresasPanel:15041" key={e.id} aria-label={e.nombre} style={{
                  background: T.bgCard, border: `1px solid ${T.border}`, borderLeft: `3px solid ${activa && admin ? T.accent : T.yellow}`,
                  borderRadius: T.radius, padding: 16, display: "flex", flexDirection: "column", gap: 14, opacity: activa ? 1 : 0.8,
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 15, overflowWrap: "anywhere" }}>{e.nombre}</div>
                      <div style={{ fontFamily: FONT.mono, fontSize: 12, color: T.textSec, marginTop: 3 }}>{e.rut}</div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                      <Badge color={activa ? "accent" : "yellow"}>{activa ? "Activa" : "Suspendida"}</Badge>
                      <Badge color="focus">{etiquetaPlan(e.plan)}</Badge>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 10, alignItems: "center", background: T.bgInput, borderRadius: T.radius, padding: "10px 12px" }}>
                    <Icon name="user-round" size={18} color={admin ? T.focusText : T.textMut} />
                    <div style={{ minWidth: 0 }}>
                      {admin ? <>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{admin.nombre}</div>
                        <div style={{ fontSize: 11, color: T.textMut, overflowWrap: "anywhere" }}>{admin.email}</div>
                      </> : <div style={{ fontSize: 13, color: T.yellow, display: "flex", alignItems: "center", gap: 6 }}><Icon name="triangle-alert" size={14} color={T.yellow} />Sin administrador activo</div>}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                    {[["Usuarios", e.total_usuarios], ["Instalaciones", e.total_instalaciones ?? 0], ["Creada", fechaCorta(e.created_at)]].map(([etiqueta, valor]) => (
                      <div key={etiqueta}>
                        <div style={{ fontSize: 11, color: T.textMut }}>{etiqueta}</div>
                        <div style={{ fontFamily: FONT.mono, fontSize: etiqueta === "Creada" ? 12 : 18, marginTop: 2 }}>{valor}</div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: "auto" }}>
                    {accion("pencil", "Editar", () => setDialogo({ tipo: "empresa", empresa: e }), "verde")}
                    {admin
                      ? accion("user-round", "Admin", () => setDialogo({ tipo: "gestionAdmin", empresa: e, admin }), "morado")
                      : accion("plus", "Crear admin", () => setDialogo({ tipo: "admin", empresa: e }), "morado")}
                    {accion(activa ? "ban" : "check", activa ? "Suspender" : "Reactivar", () => setDialogo({ tipo: "estado", empresa: e }), activa ? "naranja" : "verde")}
                  </div>
                </Aparecer>
              );
            })}
          </div>
        </>
      )}

      <AnimatePresence>{dialogo?.tipo === "empresa" && (
        <ModalEmpresa inicial={dialogo.empresa} onClose={cerrar}
          onGuardada={(resultado, nueva) => {
            if (!nueva) return terminar("Empresa actualizada.");
            // Empresa recién creada: se ofrece de inmediato crear su administrador.
            setAviso("Empresa creada.");
            setDialogo({ tipo: "admin", empresa: resultado });
            return cargar();
          }} />
      )}</AnimatePresence>
      <AnimatePresence>{dialogo?.tipo === "admin" && (
        <ModalAdmin empresa={dialogo.empresa} onClose={() => terminar("")} onCreado={() => terminar("Administrador creado. Recibirá un correo para definir su contraseña.")} />
      )}</AnimatePresence>
      <AnimatePresence>{dialogo?.tipo === "gestionAdmin" && (
        <ModalGestionAdmin empresa={dialogo.empresa} admin={dialogo.admin} onClose={cerrar} onTerminado={terminar} />
      )}</AnimatePresence>
      <AnimatePresence>{dialogo?.tipo === "estado" && (
        <ModalEstado empresa={dialogo.empresa} onClose={cerrar}
          onCambiado={() => terminar(dialogo.empresa.estado === "activa" ? "Empresa suspendida." : "Empresa reactivada.")} />
      )}</AnimatePresence>
    </Aparecer>
  );
}
