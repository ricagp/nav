# Protocolo Binario y Sincronización Cliente-Servidor

Este documento resume el formato de tramas binarias, la sincronización multi-cliente mediante `tx_id` y la persistencia de transacciones en la tarjeta SD entre el cliente web y el servidor (`NavManager`).

## 1. Formato de Tramas Binarias (Little-Endian)

### `MsgTelemetry` (64 bytes)
Trama periódica enviada por el servidor hacia los clientes con los datos de sensores y el identificador de transacción vigente:
* `msg_id` (`uint32_t`): bit `31` en `0` (identifica mensaje de telemetría); los `16` bits bajos (`0x0000FFFF`) contienen el `tx_id` activo.
* `millis` (`uint32_t`): marca de tiempo en milisegundos del sistema.
* `unix_time` (`uint32_t`): segundos UTC desde `1970-01-01` (GPS NMEA RMC/ZDA).
* Posición y movimiento GPS (`int32_t` / `uint32_t`): `lat` ($\text{deg} \times 10^7$), `lon` ($\text{deg} \times 10^7$), `sog` ($\text{kn} \times 100$), `cog` ($\text{deg} \times 100$), `gps_flags`.
* Orientación y movimiento IMU (`int32_t`): `heading`, `roll`, `pitch` ($\text{deg} \times 100$) y velocidades angulares `gyro_x`, `gyro_y`, `gyro_z` ($^\circ/\text{s} \times 100$).
* Viento aparente (`int32_t`): `awa` ($\text{deg} \times 100$), `aws` ($\text{kn} \times 100$).

### `MsgUI` (84 bytes)
Trama de estado y comandos de interfaz compartida entre clientes y servidor:
* `msg_id` (`uint32_t`): bit `31` en `1` (`0x80000000`, identifica mensaje de UI); los `16` bits bajos contienen el `tx_id` asociado.
* `millis` (`uint32_t`) y `unix_time` (`uint32_t`): marcas de tiempo de referencia.
* Waypoints (`int32_t`): `wp0_lat`..`wp5_lat` y `wp0_lon`..`wp5_lon` en grados decimales $\times 10^7$.
* Parámetros de regata, viento y rumbo (`int32_t` / `uint32_t`): `secs_start`, `tack_flags`, `twa` ($\text{deg} \times 100$), `tws` ($\text{kn} \times 100$), `target_id` y `aliade` ($\text{deg} \times 100$).

### Registro en SD: `UiLogRecord` (148 bytes)
Estructura empaquetada formada por la concatenación exacta de `MsgTelemetry` (64 bytes) y `MsgUI` (84 bytes):

$$\text{sizeof(UiLogRecord)} = \text{sizeof(MsgTelemetry)} + \text{sizeof(MsgUI)} = 64 + 84 = 148\text{ bytes}$$

## 2. Sincronización de Estado y `tx_id`

* **Servidor como referencia:** el servidor mantiene el `tx_id` vigente y lo publica de forma continua en cada `MsgTelemetry`.
* **Cambio iniciado por el usuario (`CliSendUI`):** cuando un cliente modifica un valor (por ejemplo, coordenadas de un waypoint o `target_id`), incrementa su `client_tx_id` (en aritmética de 16 bits), guarda una copia en `pending_ui_state` y envía `MsgUI` al servidor.
* **Validación en el servidor (`SrvRecvUI`):**
  * Si el `tx_id` entrante corresponde exactamente al siguiente esperado (`currentTxId + 1`) y la fecha/SD están inicializadas, el servidor acepta el cambio, actualiza su estado de UI y el `tx_id` de telemetría, y guarda la transacción en la SD.
  * Si el `tx_id` entrante no coincide con el estado vigente (por ejemplo, tras un reinicio de un cliente cuyo `tx_id` empieza en `0` o por desfase con otro cliente), el servidor responde enviando su `MsgUI` actual.
* **Detección de desfase desde telemetría (`CliRecvTel`):** si un cliente recibe una telemetría cuyo `tx_id` difiere de su `client_tx_id`, detecta que su estado está desfasado y envía su versión de `MsgUI` sin volver a incrementar `tx_id`, provocando la respuesta del servidor con el estado vigente.
* **Aplicación en el cliente (`CliRecvUI`):** al recibir cualquier `MsgUI` válido desde el servidor, el cliente actualiza su estado local (`ui_state`), sincroniza `client_tx_id` con el `tx_id` recibido, limpia `pending_ui_state` y refresca la interfaz.

## 3. Persistencia de Transacciones en la Tarjeta SD

* **Archivos diarios:** al fijar la fecha UTC con un fix GPS válido y tener la SD montada (`SetDate`), el servidor abre los archivos `/YYYYMMDD_tel.bin` para el registro periódico de telemetría y `/YYYYMMDD_ui.bin` para el historial de transacciones de UI.
* **Guardado de cada cambio aceptado:** cada vez que el servidor acepta una nueva transacción de UI (`incomingTxId == currentTxId + 1`), anexa un nuevo `UiLogRecord` al final de `/YYYYMMDD_ui.bin` (`FILE_APPEND`) y ejecuta `flush`, conservando la secuencia histórica de cambios guardados.
* **Recuperación tras reinicio del servidor:** si el servidor se reinicia y existe `/YYYYMMDD_ui.bin` con uno o varios registros `UiLogRecord`, lee el último registro almacenado (`readLastRecord`), recupera el último estado de `MsgUI` guardado y restaura su `tx_id` tanto en `_lastUI` como en `_lastTel`. Así, cuando un cliente conecta o envía un `tx_id` desfasado tras el reinicio, el servidor puede devolver el último estado persistido. Si no existe historial previo para la fecha, inicializa el `tx_id` a `1`.






# Funciones de `app_2.js` organizadas por tema

## Formateo
* **`format_deg_min_axis(deg_val, is_lat)`:** Formatea coordenadas de ejes de la retícula en grados y minutos decimales con hemisferio (`N/S/E/W`).
* **`format_fix_coords_text(lat_e7, lon_e7)`:** Formatea un par de coordenadas como texto resumido de fijación para `BRG1` y `BRG2`.
* **`format_line(raw_value, field_name, extra)`:** Formatea en HTML los distintos campos de telemetría y estado (`STATUS`, `TWA`, `TWS`, `SOG`, `COG`, `LAT`, `LON`, `UNIX_TIME`, `SECS_START`, etc.).
* **`format_target_lines(target_id)`:** Actualiza las dos líneas del widget de objetivo (`T<id>` y nombre, junto con marcación y distancia).
* **`format_sample_clock()`:** Genera la marca horaria (`HH:MM:SS`) para una muestra usando la hora UTC de telemetría/UI o el reloj local.


## Interfaz, temas y navegación entre vistas

* **`toggle_theme_menu(event)`:** Abre o cierra el menú desplegable de modos visuales evitando que el clic se propague al documento.
* **`set_theme(mode)`:** Aplica la clase de modo visual (`day`, `night` o `dark`), marca el botón seleccionado, guarda el ajuste en `localStorage`, cierra el menú y redibuja el mapa si está activo.
* **`toggle_view(target_view)`:** Alterna entre la vista principal (`main`) y cualquiera de los paneles (`map`, `wayp`, `wind`, `time`), inicializando el editor de waypoints al entrar en `wayp`.
* **`render_view_state()`:** Actualiza las clases activas y ocultas de las tarjetas del tablero y los subpaneles según la vista activa, ajustando el tamaño del mapa si corresponde.

## Mapa táctico (Canvas + Leaflet) y geometría náutica

* **`has_valid_e7_coords(lat_e7, lon_e7)`:** Comprueba si una pareja de coordenadas en escala `1e7` es numérica, finita y distinta de `(0, 0)`.
* **`get_configured_waypoints()`:** Devuelve la lista de waypoints configurados (`0` a `5`) indicando cuál es el objetivo activo (`target_id`).
* **`ensure_map_center()`:** Determina el centro del mapa priorizando la posición del barco (salvo paneo manual del usuario), waypoints o una coordenada de respaldo.
* **`get_meters_per_deg(lat_deg)`:** Calcula cuántos metros equivalen a un grado de latitud y de longitud en una latitud dada.
* **`zoom_factor_to_leaflet_zoom(zoom_factor)`:** Convierte el factor de zoom interno del plóter a un nivel de zoom entero para Leaflet.
* **`leaflet_zoom_to_zoom_factor(leaflet_z)`:** Convierte un nivel de zoom de Leaflet al factor de zoom interno del canvas.
* **`init_leaflet_background_map()`:** Inicializa el mapa de Leaflet con capas base y náutica (OpenSeaMap) y sincroniza cambios manuales de vista con el canvas.
* **`sync_leaflet_with_canvas_view(width_px, height_px)`:** Ajusta el centro, zoom y escalado del mapa Leaflet para alinearlo con la escala del plóter en canvas.
* **`e7_to_canvas_xy(lat_e7, lon_e7, width_px, height_px)`:** Transforma coordenadas geográficas `1e7` a píxeles `(x, y)` dentro del canvas.
* **`canvas_xy_to_e7(x_px, y_px, width_px, height_px)`:** Transforma píxeles `(x, y)` del canvas de vuelta a coordenadas geográficas `1e7`.
* **`choose_grid_step_deg(m_per_deg, px_per_nm, min_px_spacing)`:** Selecciona un espaciado legible en grados para los meridianos y paralelos según la escala actual.
* **`choose_ring_step_nm(px_per_nm, min_px_spacing)`:** Selecciona el intervalo en millas náuticas entre anillos concéntricos de distancia.
* **`get_map_palette()`:** Obtiene los colores del tema activo desde las variables CSS del `body`.
* **`get_boat_heading_deg()`:** Obtiene el rumbo/proa del barco en grados (`0°..359°`) a partir de `heading`, `cog` o la brújula del dispositivo.
* **`render_map_canvas()`:** Dibuja la retícula, anillos de distancia, indicador de norte, waypoints y símbolo del barco sobre el canvas.
* **`init_map_canvas_interactions()`:** Configura los eventos de arrastre, rueda de ratón, pellizco táctil y redimensionado sobre el mapa.
* **`compute_bearing_and_distance_from(lat1_e7, lon1_e7, lat2_e7, lon2_e7)`:** Calcula la marcación (`0°..359°`) y la distancia en metros entre dos puntos en coordenadas `1e7`.
* **`compute_waypoint_bearing_and_distance(wp_lat_e7, wp_lon_e7)`:** Calcula marcación y distancia desde la posición actual del barco hasta un waypoint.
* **`destination_from_bearing_dist(lat_e7, lon_e7, bearing_deg, dist_m)`:** Proyecta un punto destino a partir de un origen, una marcación y una distancia en metros.
* **`intersect_two_rays(lat1_e7, lon1_e7, brg1_deg, lat2_e7, lon2_e7, brg2_deg)`:** Calcula la intersección de dos semirrectas de marcación en un plano local y las distancias asociadas.

## Panel de waypoints, alidada y triangulación

* **`get_waypoint_name(index)`:** Devuelve el nombre asignado a un slot de waypoint (`0` a `5`) o `WP<index>` por defecto.
* **`get_waypoint_pair(index)`:** Obtiene `{ lat, lon }` en escala `1e7` de un waypoint desde `ui_state`.
* **`e7_to_signed_deg_min(val_e7, min_decimals)`:** Convierte un valor `1e7` en grados enteros con signo y minutos decimales.
* **`signed_deg_min_to_e7(deg_raw, min_raw)`:** Convierte grados con signo y minutos decimales de vuelta a entero `1e7`.
* **`write_e7_to_coord_inputs(lat_e7, lon_e7)`:** Rellena los campos numéricos de latitud y longitud del editor de waypoints o los limpia si no hay coordenadas válidas.
* **`load_waypoint_into_editor(index, init_brg1)`:** Carga un waypoint en el editor, reinicia `BRG2` y opcionalmente inicializa `BRG1` y la distancia desde el barco.
* **`select_waypoint_slot(index)`:** Selecciona y carga en el editor la ranura de waypoint indicada (`0` a `5`).
* **`copy_current_gps_to_wp()`:** Copia la posición GPS actual de telemetría a los campos de edición del waypoint.
* **`toggle_lock_bearing(index)`:** Bloquea o desbloquea la marcación `BRG1` o `BRG2` capturando el rumbo vivo del compás y la posición actual.
* **`compute_dynamic_brg2_distance()`:** Calcula la distancia dinámica asociada a `BRG2` mediante la intersección de `BRG1` y `BRG2`.
* **`estimate_wp_from_brg1()`:** Estima y escribe las coordenadas del waypoint proyectando desde `BRG1` y la distancia introducida en metros.
* **`triangulate_wp()`:** Calcula las coordenadas del waypoint por intersección de `BRG1` y `BRG2` y las escribe en los campos del editor.
* **`save_selected_waypoint()`:** Lee las coordenadas del editor, las guarda en `ui_state` para el waypoint activo, refresca la vista y envía el cambio por BLE.
* **`set_selected_waypoint_target()`:** Marca el waypoint seleccionado como objetivo activo (`target_id`), actualiza la interfaz y lo envía por BLE.
* **`render_waypoints_panel()`:** Actualiza los botones de ranura, nombre del waypoint, lecturas/fijaciones de `BRG1` y `BRG2`, estados de bloqueo y distancia dinámica.

## Telemetría, formateo de datos y tablero principal

* **`normalize_deg_0_359(deg)`:** Normaliza un ángulo en grados al rango entero `0..359`.
* **`signed_deg_diff(a_deg, b_deg)`:** Calcula la diferencia angular con signo entre dos rumbos en el rango `-180..+180`.
* **`update_ble_ui(state_label)`:** Actualiza el texto de estado BLE y la etiqueta del botón `Connect BLE` / `Disconnect`.
* **`render_dashboard()`:** Redibuja el estado BLE/transmisión, todas las tarjetas de la rejilla de 4×2 y el panel activo si corresponde.

## Panel de viento y muestras

* **`update_slider_readout()`:** Actualiza la lectura numérica en nudos (`kn`) del deslizador de velocidad del viento.
* **`on_beaufort_change()`:** Ajusta el rango mínimo/máximo, etiquetas y valor central del deslizador según la fuerza Beaufort seleccionada (`F1`–`F12`).
* **`update_live_twa_readout()`:** Refresca el marcador superior de `TWA` en el panel de viento con el rumbo vivo del compás.
* **`render_wind_samples_table()`:** Construye y pinta las filas de la tabla histórica de muestras de viento.
* **`load_stored_wind_samples()`:** Recupera las muestras de viento guardadas en `localStorage` al iniciar y renderiza la tabla.
* **`sample_wind(tack_code, commit_true_wind)`:** Registra una muestra (`PORT`, `WIND` o `STBD`), actualiza `ui_state` si se fija viento real (`WIND`), guarda en `localStorage` y envía por BLE si procede.

## Protocolo binario, Web Bluetooth y compás del dispositivo

* **`get_tx_id(msg_id)`:** Extrae el identificador de transacción (`tx_id`) de 16 bits de un `msg_id` de 32 bits.
* **`set_tx_id(msg_id, tx_id)`:** Inserta un `tx_id` de 16 bits dentro de un `msg_id` conservando el resto de bits.
* **`is_ui_msg_id(msg_id)`:** Comprueba si el flag de mensaje de UI (`0x80000000`) está activo en `msg_id`.
* **`clone_ui_state(src)`:** Crea una copia normalizada del estado `ui_state` para control de cambios pendientes.
* **`parse_telemetry_binary(buffer)`:** Decodifica una trama binaria `MsgTelemetry` (64 bytes, little-endian) en `tel_state`.
* **`parse_ui_binary(buffer)`:** Decodifica una trama binaria `MsgUI` (84 bytes, little-endian) en `ui_state`.
* **`encode_ui_binary(state_obj)`:** Codifica un objeto de estado de UI en un `ArrayBuffer` de 84 bytes para enviarlo al ESP32.
* **`CliRecvTel(buffer)`:** Procesa una trama de telemetría entrante, concilia `tx_id` con el estado pendiente/confirmado y refresca el tablero.
* **`CliRecvUI(buffer)`:** Procesa una trama de UI entrante, valida su `tx_id` y actualiza `ui_state` y el waypoint objetivo si corresponde.
* **`send_ble_binary(payload)`:** Escribe un `ArrayBuffer` en la característica GATT de escritura del dispositivo BLE conectado.
* **`CliSendUI(uiState, isNewUserChange)`:** Incrementa/asigna `tx_id`, serializa `ui_state`, actualiza la interfaz y envía la trama por BLE si hay conexión.
* **`handle_ble_notification(event)`:** Recibe notificaciones GATT del ESP32 y las despacha a `CliRecvTel` o `CliRecvUI`.
* **`handle_ble_disconnected()`:** Restablece el estado de conexión BLE, el indicador LED y el tablero al desconectarse.
* **`connect_ble()`:** Solicita el dispositivo BLE mediante Web Bluetooth, conecta al servidor GATT y activa las notificaciones.
* **`disconnect_ble()`:** Detiene notificaciones, cierra la conexión GATT y limpia el estado BLE.
* **`toggle_ble_connection()`:** Conecta o desconecta Web Bluetooth según el estado actual.
* **`handle_orientation(event, is_abs_listener)`:** Lee la orientación absoluta del dispositivo (`webkitCompassHeading` o `alpha` absoluta), actualiza `live_aliade_deg` y refresca las lecturas.
* **`handle_std_orientation(event)`:** Wrapper para eventos estándar `deviceorientation`.
* **`handle_abs_orientation(event)`:** Wrapper marcado como absoluto para eventos `deviceorientationabsolute`.
* **`init_compass_sensor()`:** Solicita permiso si es necesario (iOS) y registra los listeners de orientación del dispositivo.