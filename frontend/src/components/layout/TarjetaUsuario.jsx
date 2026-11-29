import { T } from "../../theme/theme";
import { Icon } from "../ui/Icon";

const iniciales = (nombre) => String(nombre || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";

/** Credencial del usuario en el menú lateral: avatar con aro, nombre, rol y lugar de trabajo. Abre el perfil. */
export function TarjetaUsuario({ user, etiquetaRol, iconoRol, onAbrirPerfil }) {
  const instalacion = user.instalacion_asignada?.nombre;
  const empresa = user.empresa?.nombre;
  const lugar = [instalacion, empresa].filter(Boolean).join(" · ");
  return (
    <section aria-label="Tu credencial" className="tarjeta-usuario">
      <button type="button" className="gc-accion-btn tarjeta-usuario__boton" onClick={onAbrirPerfil} aria-label="Abrir tu perfil" title="Ver tu perfil">
        <span className="tarjeta-usuario__aro">
          <svg viewBox="0 0 84 84" fill="none" stroke="currentColor" aria-hidden="true">
            <circle cx="42" cy="42" r="40" opacity=".5" /><circle cx="42" cy="42" r="33" opacity=".25" />
            <path d="M42 2V10M42 74V82M2 42H10M74 42H82" opacity=".7" />
          </svg>
          <span aria-hidden="true" className="tarjeta-usuario__avatar">{iniciales(user.nombre)}</span>
          <span aria-hidden="true" className="tarjeta-usuario__estado" />
        </span>
        <span className="tarjeta-usuario__texto">
          <span className="tarjeta-usuario__nombre" title={user.nombre}>{user.nombre}</span>
          <span className="tarjeta-usuario__ver">Ver perfil <Icon name="chevron-right" size={12} color={T.textMut} /></span>
        </span>
      </button>

      <div className="tarjeta-usuario__chips">
        <span className="perfil__chip perfil__chip--rol"><Icon name={iconoRol} size={13} color={T.focusText} />{etiquetaRol}</span>
      </div>
      {lugar && <div className="tarjeta-usuario__lugar" title={lugar}><Icon name="map-pin" size={12} color={T.textMut} /><span>{lugar}</span></div>}
    </section>
  );
}
