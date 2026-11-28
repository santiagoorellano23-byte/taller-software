# Oferta de planes comprobada en el código (28/11/2026)

Esto es lo que hoy hace el producto, no lo que anuncia la pieza comercial. Si la publicidad dice otra cosa, la corrige
Growth Labs. Precio, cupos comerciales y períodos adicionales son una decisión de Santiago: no se cambian acá.

Fuentes: `server/migrations/007_suscripciones.sql` (planes iniciales), `server/planes.js` (períodos, gracia,
renovación) y `test/mi-plan.test.js`, `test/servicio.test.js` (comportamiento verificado).

| Dato | Comprobado | Lo que decía el material de revisión |
|---|---|---|
| Planes | «Esencial (prueba)» y «Profesional (prueba)», marcados como configuración de prueba del piloto | — |
| Precio | Ninguno cargado: «A confirmar por Growth Labs» | — |
| Períodos que se pueden pedir | Solo 1 mes calendario (`PERIODOS_MESES = [1]`) | 1, 3, 6 y 12 meses |
| Profesional | 10 usuarios activos, 10.240 MB (10 GB), repuestos, cuentas corrientes y reportes | 5 GB |
| Esencial | 3 usuarios activos, 2.048 MB (2 GB), sin repuestos, cuentas ni reportes | Otros cupos de usuarios y almacenamiento |
| Renovación | Manual. El taller la pide y Growth Labs confirma el pago desde su panel. No hay débito automático. | — |
| Taller nuevo | Profesional en prueba. La duración la fija Growth Labs; la demo usa 30 días con 5 restantes. | — |

## Cómo se renueva el mes de servicio

1. **El dueño la pide en Mi plan.** Solo quien administra el servicio puede verlo; recepción y mecánico no. La solicitud queda pendiente y no extiende nada.
2. **Growth Labs registra la acreditación.** La carga en su panel con su referencia. Recién ahí se extiende el acceso, y un reenvío del mismo pago no suma otro mes.
3. **Renovar antes de tiempo no pierde días.** El período nuevo empieza al día siguiente del vencimiento y dura un mes calendario. Por ejemplo, del 15/02 al 14/03, y del 31/01 al 28/02.
4. **Vencido, empieza la gracia.** Mientras dura se sigue operando y después el servicio queda suspendido. Suspendido se puede consultar, exportar y pedir la renovación, pero no se registra nada nuevo y nunca se borra nada.
5. **Son dos circuitos separados.** La suscripción a Growth Labs no se mezcla con la Caja ni con los cobros del taller.
6. **La demo no muestra datos de cuenta.** En un taller de demostración no aparecen aunque `TALLERES_TRANSFERENCIA` esté configurada, así que una demo pública no pide transferencias reales.
