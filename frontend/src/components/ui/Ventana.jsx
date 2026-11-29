import * as Dialog from "@radix-ui/react-dialog";
import { Icon } from "./Icon";

/** Ventana modal estándar de las pantallas de gestión: título, botón de cierre y contenido. */
export function Ventana({ titulo, onCerrar, children }) {
  return (
    <Dialog.Root open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="responsive-modal-overlay dialogo-overlay" style={{
          position: "fixed", inset: 0, background: "rgba(0,14,14,0.86)", backdropFilter: "blur(6px)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100, padding: 16,
        }}>
          <Dialog.Content className="responsive-modal docs-ventana" aria-describedby={undefined}>
            <div className="docs-ventana__cab">
              <Dialog.Title className="docs-ventana__titulo">{titulo}</Dialog.Title>
              <Dialog.Close className="ficha__cerrar" aria-label="Cerrar"><Icon name="x" size={18} /></Dialog.Close>
            </div>
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
