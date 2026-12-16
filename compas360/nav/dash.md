# Especificación del Dashboard de Regata

## Esquema en modo texto (ejemplo en ceñida con terral `TWD = 010°`)

Supuesto táctico del ejemplo: viento real de terral soplando desde `010°` (`TWD = 010°`) a `12.4 kn` (`TWS = 12.4 kn`), navegando en ceñida amurados a estribor con proa/rumbo aproximado de `052°` (`HDG = 052°`, `COG = 055°`), ángulo de viento real relativo a proa `TWA = -42°` (con signo `+` / `-` respecto a proa para distinguir ángulos relativos de ángulos geográficos `0°–359°`), y baliza objetivo `T0 Port` situada al `012°` a `1450 m`.

```
+-----------------------------------------------------------------------+
| [LED] BLE: ON    [Connect BLE]   LINE: NOT SET               [☰]      |
+-----------------------------------------------------------------------+
|  TIEMPO / SALIDA (toggle -> time)|  POSICIÓN (toggle -> map)           |
|  18:42:10 UTC                   |  LAT 36.71842° N                    |
|  -8m 30s (510 s)                |  LON 004.41985° W                   |
|  SOG=6.4 kn (GPS)               |  COG=055° (GPS)                     |
+---------------------------------+-------------------------------------+
|  OBJETIVO (toggle -> wayp)      |  VIENTO (toggle -> wind)            |
|  T0 Port                        |  TWS=12.4 kn · TWD=010°             |
|  BRG=012° · DIST=1450 m         |  AWS=15.8 kn · AWA=-31°             |
|  VMC=5.1 kn · TTG=04m 44s       |  VMG=4.8 kn · TWA=-42°              |
+---------------------------------+-------------------------------------+
|  CONTROL: ÁNGULOS / GIROSCÓPIO  |  MEDIO: CORREDERA / SONDA / CURR.   |
|  HDG=052° (+0.8°/s)             |  STW=6.8 kn                         |
|  HEEL=+18.5° (+1.2°/s)          |  DEPTH=14.6 m                       |
|  TRIM=+2.1° (-0.2°/s)           |  CURR=0.7 kn · 215°                 |
+---------------------------------+-------------------------------------+

```

> **Convención de ángulos en el ejemplo:**
>
> * **Ángulos geográficos / de referencia (`0°–359°`, sin signo):** `TWD`, `COG`, `HDG`, `BRG` y dirección de corriente.
>
> * **Ángulos respecto a la proa (con signo `+` / `-`):** `TWA` y `AWA` (y ángulos de escora/asiento como `HEEL` y `TRIM` con su tasa angular del giroscopio en `°/s`).

## Variables del panel: significado y origen / cálculo

### 1. Tiempo / Salida (`#panel_time`)

* **Hora actual (`18:42:10 UTC`):** Marca de tiempo de referencia de la sesión o de la regata.

  * *Origen / cálculo:* Reloj sincronizado por GPS/NTP/dispositivo o marca temporal recibida en telemetría BLE (`MsgTelemetry`).

* **Cuenta atrás / Tiempo a salida (`-8m 30s` / `510 s`):** Tiempo restante (o transcurrido) respecto al procedimiento o bocinazo de salida, usando el mismo formato escalonado que `TTG` (`MMm SSs` < 60 min, `HHh MMm` ≥ 60 min y `Xd Yh` ≥ 24 h, con signo negativo antes de la salida y positivo tras la salida).

  * *Origen / cálculo:* Diferencia entre la hora actual y el instante de salida configurado en `#panel_time` (`t_actual - t_salida`), formateada con la misma regla de duración escalonada que `TTG`.

* **SOG (*Speed Over Ground*):** Velocidad real del barco sobre el fondo marino en nudos (`kn`).

  * *Origen / cálculo:* Receptor GPS (se muestra en este bloque por depender directamente del fix GPS; en el ejemplo `6.4 kn` es ligeramente menor que `STW = 6.8 kn` por tener una ligera corriente en contra/cruzada).

### 2. Posición (`#panel_map`)

* **Latitud (`LAT`) y Longitud (`LON`):** Coordenadas geográficas actuales de la embarcación.

  * *Origen / cálculo:* Posición GPS recibida en telemetría (`MsgTelemetry`) o geolocalización del dispositivo como respaldo.

* **COG (*Course Over Ground*):** Dirección real del desplazamiento del barco sobre el fondo en grados (`0°–359°`).

  * *Origen / cálculo:* Receptor GPS a partir del vector de desplazamiento entre posiciones sucesivas (en el ejemplo `055°`, ligeramente desplazado respecto a `HDG = 052°` por deriva/corriente).

### 3. Objetivo (`#panel_wayp`)

* **Identificador y nombre (`T0 Port`):** Marca o waypoint activo seleccionado como objetivo de navegación.

  * *Origen / cálculo:* Selección activa en el gestor de waypoints (`wayp.js`) / estado de interfaz (`MsgUI`).

* **BRG (*Bearing*):** Marcación o rumbo directo desde la posición actual del barco hasta el waypoint objetivo en grados (`0°–359°`).

  * *Origen / cálculo:* Geometría esférica / cálculo de marcación directa (`navmath.js`) entre `(LAT, LON)` actuales y las coordenadas del objetivo.

* **DIST (*Distance*):** Distancia en línea recta hasta el objetivo (en metros `m` o millas `NM`).

  * *Origen / cálculo:* Distancia geodésica (`navmath.js`) entre la posición actual y el waypoint activo.

* **VMC (*Velocity Made Good on Course*):** Velocidad efectiva de acercamiento directo hacia el waypoint objetivo en nudos (`kn`).

  * *Origen / cálculo:* Proyección de la velocidad sobre el fondo hacia la marcación del objetivo:
    

    $$
    \text{VMC} = \text{SOG} \cdot \cos(\text{COG} - \text{BRG})
    $$

    
    *(En el ejemplo:* $6.4 \cdot \cos(55^\circ - 12^\circ) \approx 4.7\text{–}5.1\text{ kn}$ *según redondeo/filtrados; al estar ciñendo a `055°` hacia un objetivo en `012°`, aún no apuntas directo a la baliza, por lo que `VMC` es menor que `SOG`).*

* **TTG (*Time To Go*):** Tiempo estimado restante para llegar al objetivo manteniendo el ritmo actual de acercamiento (`VMC`).

  * *Origen / cálculo:*
    

    $$
    \text{TTG} = \frac{\text{DIST}}{\text{VMC}} \quad (\text{cuando } \text{VMC} > 0)
    $$

  * *Formato escalonado:*

    * Menos de 60 minutos: `MMm SSs` (ejemplo: `04m 44s`).

    * Desde 60 minutos hasta menos de 24 horas: `HHh MMm` (ejemplo: `13h 53m`).

    * Desde 24 horas en adelante: días y horas (ejemplo: `36d 02h`, usando días completos y horas restantes).

### 4. Viento (`#panel_wind`)

* **TWS (*True Wind Speed*):** Velocidad real del viento en nudos (`kn`), sin la componente debida al movimiento del barco.

  * *Origen / cálculo:* Triángulo de velocidades a partir del viento aparente (`AWS`, `AWA`) y el movimiento del barco (`STW`/`SOG` y `HDG`/`COG`), o estimación manual si no se dispone de sensor en el mástil.

* **TWD (*True Wind Direction*):** Dirección geográfica de procedencia del viento real en grados (`0°–359°`).

  * *Origen / cálculo:* Combinación de `TWA` con la referencia de proa/rumbo (`HDG` o `COG`) normalizada en `0°–359°` (en el ejemplo, `010°` = terral).

* **AWS (*Apparent Wind Speed*):** Velocidad del viento aparente medido a bordo en movimiento, en nudos (`kn`).

  * *Origen / cálculo:* Anemómetro/veleta en el mástil vía telemetría (`MsgTelemetry`), o estimación visual cuando no hay lectura de sensor.

* **AWA (*Apparent Wind Angle*):** Ángulo del viento aparente respecto a la proa del barco, expresado con signo `+` o `-`.

  * *Origen / cálculo:* Sensor de viento en el mástil (`MsgTelemetry`), o calculado a partir de la marcación del viento medida con alidada y el rumbo/proa de referencia, normalizado con signo respecto a proa.

* **VMG (*Velocity Made Good*):** Componente útil de avance hacia el eje del viento (ceñida o empopada) en nudos (`kn`).

  * *Origen / cálculo:* Proyección de la velocidad del barco sobre el eje del viento real:
    

    $$
    \text{VMG} = \text{SOG} \cdot \cos(\text{TWA})
    $$

    
    *(En el ejemplo, en ceñida con `TWA = -42°` y velocidad de referencia `~6.5–6.8 kn`,* $\cos(42^\circ) \approx 0.743$*, dando alrededor de `4.8 kn`).*

* **TWA (*True Wind Angle*):** Ángulo del viento real respecto a la proa del barco, con signo `+` o `-`.

  * *Origen / cálculo:* Resuelto mediante el triángulo de velocidades a partir de `AWS`, `AWA` y la velocidad/rumbo del barco, normalizado con signo respecto a proa para comparar ceñidas y empopadas en distintas jornadas y direcciones de viento.

### 5. Control: Ángulos y Giroscopio

* **HDG (*Heading*):** Rumbo o proa magnética/compás del barco en grados (`0°–359°`), acompañado de su velocidad angular instantánea (`°/s`).

  * *Origen / cálculo:* Compás/IMU de a bordo (`MsgTelemetry`) para `HDG`, y lectura del eje vertical/guiñada del giroscopio (`°/s`) entre paréntesis.

* **HEEL (*Escora*):** Ángulo de inclinación lateral del barco en grados (`°`), con su tasa de cambio (`°/s`).

  * *Origen / cálculo:* Sensor inercial (`MsgTelemetry`, `roll`) y velocidad angular del giroscopio en el eje longitudinal (`°/s`).

* **TRIM (*Cabeceo / Asiento*):** Ángulo longitudinal de cabeceo (proa/popa) en grados (`°`), con su tasa de cambio (`°/s`).

  * *Origen / cálculo:* Sensor inercial (`MsgTelemetry`, `pitch`) y velocidad angular del giroscopio en el eje transversal (`°/s`).

### 6. Medio: Corredera, Sonda y Corriente

* **STW (*Speed Through Water*):** Velocidad del barco respecto a la masa de agua en nudos (`kn`).

  * *Origen / cálculo:* Sensor de corredera de a bordo vía telemetría (o pendiente de incorporar al protocolo/cálculo si aún no está presente en la trama).

* **DEPTH (*Sonda / Profundidad*):** Profundidad del agua bajo la referencia del transductor/quilla en metros (`m`).

  * *Origen / cálculo:* Ecosonda vía telemetría (o pendiente de añadir a la trama si aún no está mapeada).

* **CURR (*Corriente*):** Intensidad de la corriente en nudos (`kn`) y dirección hacia donde tira en grados (`0°–359°`).

  * *Origen / cálculo:* Diferencia vectorial entre el movimiento sobre el fondo (`SOG`, `COG`) y el movimiento respecto al agua (`STW`, `HDG`), o lectura directa de instrumentación.