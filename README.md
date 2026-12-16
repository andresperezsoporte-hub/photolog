# PhotoLog — Relevamiento Técnico de Campo

Aplicación web instalable (PWA) para captura fotográfica técnica en campo con estampado de datos en imagen, coordenadas GPS WGS 84 en imagen y metadata EXIF, organización automática por fecha y proyecto, exportación en paquete ZIP e informes en PDF y Word (`.docx`).

## Funcionalidades principales

- **Captura de campo**: Cámara en vivo con selector de zoom discreto (`Auto`, `0,5x`, `1x`, `1,5x`, `2x`, `3x`), flash, guías de encuadre/nivelación y ajuste de brillo y contraste.
- **Estampado automático y metadata EXIF**: Imprime sobre la imagen proyecto, Nº de trabajo, técnico, fecha/hora, coordenadas GPS (`Coord.: lat, lon`), calle/zona automática (con conexión) y nota opcional, además de incrustar coordenadas WGS 84 en el EXIF JPEG.
- **Indicaciones y medición aproximada**: Herramienta opcional de flechas con leyendas predeterminadas (`Punto de Medida`, `Sb`, etc.) y medición aproximada calibrada por referencia conocida, con guardado doble (original y con indicaciones).
- **Organización y exportación**: Agrupación automática por fecha y proyecto (`Imágenes/PhotoLog/Fecha_Proyecto`), selección múltiple para paquete **ZIP**, envío por **WhatsApp / Correo / Drive** e informes encuadrados en **PDF** y **Word (`.docx`)**.

## Desarrollo y publicación

```bash
npm install
npm run dev       # Servidor de desarrollo en puerto 3000
npm run lint      # Verificación TypeScript
npm run build     # Genera el paquete de producción en dist/
```
