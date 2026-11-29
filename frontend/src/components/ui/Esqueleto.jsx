/** Marcador de carga con brillo suave: reemplaza a los textos «Cargando…». */
export function Esqueleto({ filas = 3, alto = 14, gap = 12, ancho }) {
  return (
    <div role="status" aria-label="Cargando" style={{ display: "flex", flexDirection: "column", gap, padding: 16, width: ancho }}>
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="esqueleto" style={{ height: alto, width: i === filas - 1 && filas > 1 ? "60%" : "100%" }} />
      ))}
    </div>
  );
}

/** Esqueleto de pantalla completa: título, fila de indicadores y tarjetas, con la misma forma que el contenido real. */
export function EsqueletoPagina({ indicadores = 4, tarjetas = 3, altoTarjeta = 92 }) {
  return (
    <div role="status" aria-label="Cargando" aria-busy="true" className="esqueleto-pagina">
      <div className="esqueleto esqueleto-pagina__titulo" />
      <div className="esqueleto esqueleto-pagina__sub" />
      {indicadores > 0 && (
        <div className="esqueleto-pagina__indicadores">
          {Array.from({ length: indicadores }, (_, i) => (
            <div key={i} className="esqueleto esqueleto-pagina__indicador" />
          ))}
        </div>
      )}
      <div className="esqueleto-pagina__tarjetas">
        {Array.from({ length: tarjetas }, (_, i) => (
          <div key={i} className="esqueleto esqueleto-pagina__tarjeta" style={{ height: altoTarjeta }} />
        ))}
      </div>
    </div>
  );
}
