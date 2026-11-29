import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { FONT, T } from "../../theme/theme";
import { Btn } from "../ui/Btn";
import { Icon } from "../ui/Icon";
import { leerSesion } from "../../services/almacenSesion";

const iniciales = (nombre) => String(nombre || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";

const copiar = async (texto) => {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success("ID copiado");
  } catch {
    toast.error("No se pudo copiar.");
  }
};

/** Vencimiento (ms) del token de sesión, leído de su campo `exp`; null si no se puede leer. */
function vencimientoToken() {
  try {
    const carga = leerSesion("gc_token")?.split(".")[1];
    if (!carga) return null;
    const { exp } = JSON.parse(atob(carga.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

const textoRestante = (ms) => {
  const min = Math.max(0, Math.ceil(ms / 60000));
  if (min >= 90) return `${Math.round(min / 60)} h`;
  return `${min} min`;
};

function Tarjeta({ icono, etiqueta, children, pie }) {
  return (
    <div className="perfil__tarjeta">
      <div className="perfil__tarjeta-etiqueta"><Icon name={icono} size={13} color={T.textMut} />{etiqueta}</div>
      <div className="perfil__tarjeta-valor">{children}</div>
      {pie}
    </div>
  );
}

/** Perfil del usuario: identidad, estado del equipo y de la sesión, y acciones de cuenta. */
export function PerfilDialogo({ user, etiquetaRol, iconoRol, duracionToken, conSegundoFactor, puedeCambiarPassword, onCambiarPassword, onCerrarSesion, onCerrar }) {
  const instalacion = user.instalacion_asignada?.nombre;
  const dispositivo = user.dispositivo === "personal" ? "Personal" : user.dispositivo ? "Corporativo" : null;
  const corporativo = dispositivo === "Corporativo";

  const [vence] = useState(vencimientoToken);
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!vence) return undefined;
    const t = setInterval(() => setAhora(Date.now()), 30000);
    return () => clearInterval(t);
  }, [vence]);
  const restanteMs = vence ? vence - ahora : null;
  const total = { "30 min": 30, "1 h": 60, "2 h": 120, "4 h": 240 }[duracionToken] ?? 30;
  const porcentaje = restanteMs == null ? 100 : Math.max(0, Math.min(100, (restanteMs / 60000 / total) * 100));

  return (
    <Dialog.Root open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="responsive-modal-overlay dialogo-overlay" style={{
          position: "fixed", inset: 0, background: "rgba(0,14,14,0.86)", backdropFilter: "blur(6px)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100, padding: 16,
        }}>
          <Dialog.Content className="responsive-modal dialogo-panel perfil" aria-describedby={undefined}>
            <Dialog.Close className="perfil__cerrar" aria-label="Cerrar perfil"><Icon name="x" size={16} color={T.textSec} /></Dialog.Close>

            <div className="perfil__cabecera">
              <div className="perfil__avatar-aro">
                <svg viewBox="0 0 84 84" fill="none" stroke="currentColor" aria-hidden="true">
                  <circle cx="42" cy="42" r="40" opacity=".5" /><circle cx="42" cy="42" r="33" opacity=".25" />
                  <path d="M42 2V10M42 74V82M2 42H10M74 42H82" opacity=".7" />
                </svg>
                <div aria-hidden="true" className="perfil__avatar">{iniciales(user.nombre)}</div>
                <span className="perfil__estado" title="Sesión activa" />
              </div>
              <Dialog.Title className="perfil__nombre">{user.nombre}</Dialog.Title>
              {user.email && <div className="perfil__correo">{user.email}</div>}
              <div className="perfil__chips">
                <span className="perfil__chip perfil__chip--rol"><Icon name={iconoRol} size={13} color={T.focusText} />{etiquetaRol}</span>
                {user.empresa?.nombre && <span className="perfil__chip"><Icon name="building-2" size={13} />{user.empresa.nombre}</span>}
                {instalacion && <span className="perfil__chip"><Icon name="map-pin" size={13} />{instalacion}</span>}
              </div>
            </div>

            <div className="perfil__rejilla">
              {dispositivo && (
                <Tarjeta icono="smartphone" etiqueta="Dispositivo">
                  <span style={{ color: corporativo ? T.accent : T.yellow }}>
                    <Icon name={corporativo ? "circle-check" : "triangle-alert"} size={15} color={corporativo ? T.accent : T.yellow} /> {dispositivo}
                  </span>
                </Tarjeta>
              )}
              <Tarjeta icono={conSegundoFactor ? "shield-check" : "key-round"} etiqueta="Verificación">
                <span style={{ color: conSegundoFactor ? T.accent : T.text }}>{conSegundoFactor ? "2FA verificado" : "Estándar"}</span>
              </Tarjeta>
              <Tarjeta icono="clock" etiqueta="Sesión" pie={
                <div className="perfil__barra" role="progressbar" aria-label="Tiempo de sesión restante" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(porcentaje)}>
                  <i style={{ transform: `scaleX(${porcentaje / 100})` }} />
                </div>
              }>
                {restanteMs == null ? <>Dura <span style={{ fontFamily: FONT.mono }}>{duracionToken}</span></> : restanteMs <= 0 ? "Vencida" : <>Expira en <span style={{ fontFamily: FONT.mono }}>{textoRestante(restanteMs)}</span></>}
              </Tarjeta>
              <Tarjeta icono="id-card" etiqueta="ID">
                <span style={{ fontFamily: FONT.mono, fontSize: 12 }}>{String(user.id).slice(0, 8)}…</span>
                <button type="button" className="gc-accion-btn perfil__copiar" onClick={() => copiar(user.id)} aria-label="Copiar ID de usuario" title="Copiar ID completo">
                  <Icon name="copy" size={13} color={T.textMut} />
                </button>
              </Tarjeta>
            </div>

            <div className="perfil__acciones">
              {puedeCambiarPassword && <Btn onClick={onCambiarPassword} full><Icon name="key-round" size={16} /> Cambiar contraseña</Btn>}
              {onCerrarSesion && <Btn variant="outline" onClick={onCerrarSesion}><Icon name="log-out" size={16} /> Cerrar sesión</Btn>}
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
