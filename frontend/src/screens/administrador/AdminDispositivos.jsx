import { Aparecer } from "../../components/ui/Aparecer";
import "./AdminVisual.css";
import { useEffect, useId, useState } from "react";
import { api } from "../../services/api";
import { FONT, T } from "../../theme/theme";
import { Btn } from "../../components/ui/Btn";
import { Input } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { Dialogo } from "../../components/ui/Dialogo";
import { Icon } from "../../components/ui/Icon";
import { SectionHeader } from "../../components/ui/SectionHeader";
import { Selector } from "../../components/ui/Selector";
import { ResumenAnillo } from "../../components/ui/ResumenAnillo";
import { BarraFiltros, SinCoincidencias } from "../../components/ui/BarraFiltros";
import { Ventana } from "../../components/ui/Ventana";
import { hace, fechaHora, normalizar } from "../../utils/tiempo";

export function AdminDispositivos() {
  const destinatarioId = useId();
  const [equipos, setEquipos] = useState([]);
  const [destinatarios, setDestinatarios] = useState([]);
  const [usuario, setUsuario] = useState("");
  const [nombre, setNombre] = useState("");
  const [manual, setManual] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [invitacion, setInvitacion] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [revocando, setRevocando] = useState(null);
  const [invitando, setInvitando] = useState(false); // ventana de invitación abierta
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("vigentes");

  useEffect(() => {
    let activo = true;
    Promise.all([api.get("/dispositivos"), api.get("/dispositivos/destinatarios")])
      .then(([lista, usuarios]) => {
        if (activo) {
          setEquipos(lista);
          setDestinatarios(usuarios);
        }
      }).catch(err => { if (activo) setError(err.message); });
    return () => { activo = false; };
  }, []);

  const ejecutar = async (operacion) => {
    setError("");
    setOcupado(true);
    try {
      await operacion();
      setEquipos(await api.get("/dispositivos"));
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const mostrarInvitacion = (datos) => {
    setInvitacion(datos);
    setCopiado(false);
    setCodigo("");
  };

  const invitar = () => ejecutar(async () => {
    mostrarInvitacion(await api.post("/dispositivos/invitaciones", { nombre: nombre.trim(), usuario_id: usuario }));
    setNombre("");
  });

  const crearCodigo = () => ejecutar(async () => {
    const respuesta = await api.post("/dispositivos", { nombre: nombre.trim() });
    setInvitacion(null);
    setCodigo(respuesta.codigo);
    setNombre("");
  });

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(invitacion.enlace);
      setCopiado(true);
    } catch {
      setError("Selecciona y copia el enlace manualmente.");
    }
  };

  const revocar = async () => {
    const equipo = revocando;
    await api.patch(`/dispositivos/${equipo.id}/revocar`, {});
    if (invitacion?.id === equipo.id) setInvitacion(null);
    setCodigo("");
    setEquipos(await api.get("/dispositivos"));
    setRevocando(null);
  };

  const estadoDe = (equipo) => {
    const pendiente = equipo.estado === "activo" && !!(equipo.codigo_expira_en || equipo.invitacion_expira_en);
    const vencida = pendiente && new Date(equipo.invitacion_expira_en || equipo.codigo_expira_en) < new Date();
    if (equipo.estado === "revocado") return { texto: "Revocado", color: "red", pendiente };
    if (vencida) return { texto: "Invitación vencida", color: "yellow", pendiente };
    if (pendiente) return { texto: "Pendiente de enrolamiento", color: "yellow", pendiente };
    return { texto: "Enrolado", color: "accent", pendiente };
  };

  const etiqueta = { display: "block", fontSize: 12, fontWeight: 500, color: T.textSec, marginBottom: 6 };
  const revocados = equipos.filter((e) => e.estado === "revocado");
  const pendientes = equipos.filter((e) => e.estado !== "revocado" && estadoDe(e).pendiente);
  const enrolados = equipos.filter((e) => e.estado !== "revocado" && !estadoDe(e).pendiente);
  const vencidas = pendientes.filter((e) => estadoDe(e).color === "yellow" && estadoDe(e).texto === "Invitación vencida").length;
  const vigentes = enrolados.length + pendientes.length;
  const FILTROS = [
    { id: "vigentes", etiqueta: "Vigentes", n: vigentes },
    { id: "enrolados", etiqueta: "Enrolados", n: enrolados.length },
    { id: "pendientes", etiqueta: "Pendientes", n: pendientes.length, alerta: true },
    { id: "revocados", etiqueta: "Revocados", n: revocados.length },
  ];
  const q = normalizar(busqueda);
  const visibles = equipos
    .filter((e) => {
      const rev = e.estado === "revocado";
      const pend = !rev && estadoDe(e).pendiente;
      return filtro === "vigentes" ? !rev : filtro === "enrolados" ? !rev && !pend : filtro === "pendientes" ? pend : rev;
    })
    .filter((e) => !q || normalizar(e.nombre).includes(q) || normalizar(e.instalacion?.nombre).includes(q) || normalizar(e.enrolador?.nombre).includes(q));
  const hayFiltros = !!busqueda || filtro !== "vigentes";

  const cerrarInvitar = () => { setInvitando(false); setInvitacion(null); setCodigo(""); setManual(false); setError(""); };

  return (
    <Aparecer className="admin-screen gc-audited-screen admin-visual admindispositivos">
      <SectionHeader title="Dispositivos corporativos" sub="Equipos autorizados para marcar asistencia en las instalaciones"
        action={{ label: "+ Invitar equipo", onClick: () => { setError(""); setInvitando(true); } }} />
      {!invitando && error && <p role="alert" style={{ color: T.alert, fontSize: 12, margin: "0 0 12px" }}>{error}</p>}

      {equipos.length > 0 && (
        <ResumenAnillo porcentaje={vigentes ? Math.round((enrolados.length / vigentes) * 100) : 0} titulo="Equipos enrolados"
          sub={`${enrolados.length} de ${vigentes} equipos vigentes`}
          cifras={[
            { icono: "monitor", valor: enrolados.length, etiqueta: "Enrolados", onClick: () => setFiltro("enrolados") },
            { icono: "clock", valor: pendientes.length, etiqueta: vencidas ? `Pendientes (${vencidas} vencidas)` : "Invitaciones pendientes", tono: pendientes.length ? "ambar" : "verde", onClick: pendientes.length ? () => setFiltro("pendientes") : undefined },
            { icono: "ban", valor: revocados.length, etiqueta: "Revocados", tono: "morado", onClick: revocados.length ? () => setFiltro("revocados") : undefined },
          ]} />
      )}

      {equipos.length === 0 ? (
        <div className="g8-vacio">Aún no hay equipos registrados. Invita el primero con «+ Invitar equipo».</div>
      ) : (
        <>
          <BarraFiltros busqueda={busqueda} onBusqueda={setBusqueda} placeholder="Buscar por equipo, instalación o quien lo enroló…"
            filtros={FILTROS} filtro={filtro} onFiltro={setFiltro} etiquetaGrupo="Filtrar equipos por estado" />
          {visibles.length === 0 ? (
            <SinCoincidencias hayFiltros={hayFiltros} onLimpiar={() => { setBusqueda(""); setFiltro("vigentes"); }}>Ningún equipo coincide con la búsqueda o el filtro.</SinCoincidencias>
          ) : (
            <div className="disp-tabla-marco">
              <table className="disp-tabla">
                <thead>
                  <tr><th scope="col">Equipo</th><th scope="col">Estado</th><th scope="col">Enrolado por</th><th scope="col">Último uso</th><th scope="col"><span className="disp-tabla__sr">Acciones</span></th></tr>
                </thead>
                <tbody>
                  {visibles.map((equipo) => {
                    const { texto, color, pendiente } = estadoDe(equipo);
                    const revocado = equipo.estado === "revocado";
                    return (
                      <tr key={equipo.id} className={`disp-tabla__fila ${revocado ? "disp-tabla__fila--suspendida" : pendiente ? "disp-tabla__fila--sinEquipo" : "disp-tabla__fila--operativa"}`}>
                        <td>
                          <div className="disp-tabla__nombre"><Icon name="monitor" size={15} color={revocado ? T.textMut : T.focusText} /> {equipo.nombre}</div>
                          {equipo.instalacion && <div className="disp-tabla__sec">{equipo.instalacion.nombre}</div>}
                        </td>
                        <td><Badge color={color}>{texto}</Badge></td>
                        <td>{equipo.enrolador?.nombre ?? <span className="disp-tabla__sec">—</span>}</td>
                        <td className="disp-tabla__sec" title={fechaHora(equipo.ultimo_uso)} style={{ marginTop: 0 }}>{hace(equipo.ultimo_uso, "sin uso registrado")}</td>
                        <td className="disp-tabla__acciones">
                          {pendiente && equipo.invitado_usuario_id && <Btn variant="outline" disabled={ocupado} style={{ minHeight: 32, fontSize: 12 }} onClick={() => ejecutar(async () => {
                            mostrarInvitacion(await api.post(`/dispositivos/${equipo.id}/invitaciones/reenviar`, {}));
                            setInvitando(true);
                          })}>Reenviar invitación</Btn>}
                          {equipo.estado === "activo" && <Btn variant="outline" disabled={ocupado} style={{ minHeight: 32, fontSize: 12 }} onClick={() => setRevocando(equipo)}>{pendiente ? "Cancelar invitación" : "Revocar"}</Btn>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {invitando && (
        <Ventana titulo="Invitar un equipo" onCerrar={cerrarInvitar}>
          <div style={{ marginTop: 10 }}>
            <Input label="Nombre del equipo" value={nombre} onChange={setNombre} maxLength={100} placeholder="Ej: PC Central" />
            <div style={{ marginBottom: 16 }}>
              <label htmlFor={destinatarioId} style={etiqueta}>Destinatario</label>
              <Selector id={destinatarioId} etiqueta="Destinatario" bloque value={usuario} onChange={setUsuario} placeholder="Selecciona un supervisor u operador central"
                opciones={destinatarios.map(persona => ({ valor: persona.id, etiqueta: `${persona.nombre} · ${persona.rol === "supervisor" ? "Supervisor" : "Operador central"}` }))} />
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <Btn variant="morado" onClick={invitar} disabled={ocupado || !nombre.trim() || !usuario}>Invitar equipo</Btn>
            <Btn variant="outline" aria-expanded={manual} onClick={() => setManual(!manual)}>Opciones manuales</Btn>
          </div>

          {manual && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${T.border}` }}>
              <Btn variant="outline" onClick={crearCodigo} disabled={ocupado || !nombre.trim()}>Generar código manual</Btn>
            </div>
          )}

          {invitacion && (
            <div style={{ marginTop: 14, padding: 12, background: T.accentGhost, border: `1px solid ${T.accent}`, borderRadius: T.radius }}>
              <p role="status" style={{ margin: "0 0 10px", fontSize: 12, color: T.accent, fontWeight: 600 }}>
                {invitacion.correoEnviado ? "Invitación enviada. El enlace vence en 15 minutos." : "No se pudo enviar el correo. Puedes copiar el enlace, válido por 15 minutos."}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <input className="touch-target" aria-label="Enlace de invitación" readOnly value={invitacion.enlace} onFocus={e => e.target.select()} style={{
                  flex: 1, minWidth: "min(100%, 220px)", background: T.bgInput, border: `1px solid ${T.border}`, borderRadius: T.radius,
                  color: T.text, padding: "0 10px", minHeight: 38, fontFamily: FONT.mono, fontSize: 12,
                }} />
                <Btn variant="outline" onClick={copiar}>{copiado ? "Enlace copiado" : "Copiar enlace"}</Btn>
              </div>
            </div>
          )}

          {codigo && (
            <div style={{ marginTop: 14, padding: 12, background: T.accentGhost, border: `1px solid ${T.accent}`, borderRadius: T.radius }}>
              <p role="status" style={{ margin: "0 0 6px", fontSize: 12, color: T.accent, fontWeight: 600 }}>Código de un solo uso, válido por 15 minutos.</p>
              <code style={{ fontFamily: FONT.mono, fontSize: 18, letterSpacing: 2, color: T.text }}>{codigo}</code>
            </div>
          )}
          {error && <p role="alert" style={{ color: T.alert, fontSize: 12, margin: "12px 0 0" }}>{error}</p>}
        </Ventana>
      )}

      {revocando && (
        <Dialogo
          titulo="Revocar equipo"
          mensaje={`«${revocando.nombre}» dejará de poder marcar asistencia y tendrá que enrolarse de nuevo. El historial se conserva.`}
          confirmarLabel="Revocar"
          variante="rechazar"
          onConfirmar={revocar}
          onCancelar={() => setRevocando(null)}
        />
      )}
    </Aparecer>
  );
}
