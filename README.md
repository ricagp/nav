
# nav


## Entorno

.venv\Scripts\activate.bat
pip install Jinja2    
cd pc
python telemetria.py telemetria_17.bin


# Hardware

* ESP32: NodeMCU Development Board de 30 pines (basada en el módulo ESP-WROOM-32 y serigrafiada como HW-394). PlatformIO: Espressif ESP32 Dev Module (ID técnico: esp32dev)
* Display: Display OLED de 0.96 pulgadas con interfaz I2C y una resolución de 128x64 píxeles. El controlador estándar que suelen llevar estos módulos, funciona perfectamente con el chip SSD1306
* Compas: GY-51 LSM303
* Tarjeta SD: Micro SD Card Module
* https://billorfpv.com/producto/speedybee-bzgnss-bz-181-gps

Tiendas
* https://eckstein-shop.de: 
    * Adafruit BNO085 (33.50 + 7 envío)
    * Sparkfun BNO086 (49,55 + envío)
    * Adafruit PowerBoost 1000 Charger 1A (24,14 + envío)
    * Pololu S7V8F5 con SHDN apagado (11,84)
* https://Berrybase.de
    * Adafruit BNO085 37,50 + 10 envío
    * Sparkfun BNO086 (41,90 + envío)
* banggood.com: no fiable
* flyingmachines.de
    * Beitian BE-182 GPS (19,90, sin stock)
* https://billorfpv.com
    * Speedybee BZ-181 (21,99 + 4.95 envío, sin flash, a 3V6)


# Conexiones

- GND: ESP32, 

## 26oct26

1. Prueba de salida por puerto serie


## 5Nov26

1. Paso desde Ubuntu a Windows10

# Pruebas y datos

* telemetria_17.bin: Isha, salida del domingo 15
* telemetria_20.bin: prueba duración batería: 18:39 a 04:29 (9h 50m), con pantalla y wifi activas


# 15Nov


## 

## SensorTypes.h (Definiciones y Estructuras de Datos)

Define el modelo de datos y las estructuras empaquetadas binarias del sistema (garantizando alineación de 1 byte mediante directivas de empaquetamiento) para estandarizar el almacenamiento en tarjeta SD y la transmisión de los paquetes de telemetría de la IMU, el magnetómetro y el GPS.

* enum PacketType : uint8_t: Enumeración que agrupa los identificadores o etiquetas de tipo de paquete (TYPE_CALIBRATION_ACCEL, TYPE_CALIBRATION_MAG, TYPE_IMU_RAW, TYPE_GPS_RMC) para la deserialización y control de flujo binario.
* struct Lsm303AccelCalibration: Estructura empaquetada que almacena la metainformación y los acumuladores de las muestras estáticas para la calibración del acelerómetro.
* struct Lsm303MagCalibration: Estructura empaquetada para la calibración por extremos (Hard Iron Min/Max) de los tres ejes del magnetómetro.
* struct Lsm303RawData: Estructura empaquetada que registra la marca de tiempo junto con los valores axiales crudos en tiempo real de la IMU (acelerómetro y magnetómetro).
* struct GpsRmcPacket: Estructura empaquetada que consolida los datos de navegación extraídos de las tramas NMEA del GPS (coordenadas escaladas por $10^7$, hora UTC, fecha, velocidad, rumbo y estado de validez del fix).
* struct Lsm303FloatData: Estructura auxiliar no empaquetada utilizada exclusivamente en la memoria RAM para albergar vectores en coma flotante y los ángulos de orientación espacial calculados (roll, pitch, heading).


## IUpdatable.h (Clase IUpdatable)

Define una interfaz base abstracta que estandariza el ciclo de vida de los componentes del sistema, obligando a las clases derivadas a implementar rutinas de inicialización y actualización continua bajo un diseño polimorfo seguro.

* virtual ~IUpdatable() = default;: Destructor virtual que garantiza la correcta liberación de memoria en objetos derivados destruidos mediante punteros a la interfaz.
* virtual void begin() = 0;: Método virtual puro encargado de la inicialización y configuración inicial del componente.
* virtual void update() = 0;: Método virtual puro que ejecuta la lógica o el refresco periódico del componente en cada ciclo del programa.

## GpsManager.h (Clase GpsManager)

Gestiona la comunicación serie con el módulo GPS, configurándolo para optimizar las tramas NMEA y procesando en tiempo real las sentencias RMC ($GPRMC o $GNRMC) para extraer y empaquetar de forma precisa las coordenadas geográficas, la hora UTC, la velocidad y el rumbo de navegación.

* GpsManager(): Constructor por defecto que inicializa los pines de comunicación serial (RX/TX), la velocidad en baudios y limpia el búfer interno de lectura.
* void begin(int rxPin = 16, int txPin = 17, unsigned long baudRate = 9600);: Inicializa el puerto Serie 2 del microcontrolador y envía el comando de configuración NMEA (PMTK314) para aislar exclusivamente las tramas de navegación RMC.
* bool update(GpsRmcPacket &packet);: Lee de forma continua los caracteres disponibles en el puerto serie, ensambla la línea NMEA, la valida y, si es correcta, deserializa la información actualizando el paquete de datos del GPS.
* int32_t convertCoordToFixed(double coord, char dir);: Convierte el formato de coordenadas nativo NMEA (grados y minutos) a un valor entero escalado por un factor de $10^7$ aplicando la polaridad cardinal correspondiente.
* bool parseRMC(char* line, GpsRmcPacket &packet);: Analiza mediante des टोकens una línea RMC completa, verifica el estado de cobertura del fix y calcula los parámetros temporales, cinemáticos y de posición para rellenar la estructura binaria.


## Lsm303Manager.h (Clase Lsm303Manager)

Administra la comunicación I2C con el sensor LSM303 (acelerómetro y magnetómetro), ejecutando rutinas automáticas de calibración estática y cálculo vectorial en coma flotante para estimar la orientación espacial, el ángulo de inclinación y el rumbo magnético compensado.

* bool readAccelRaw(int16_t &ax, int16_t &ay, int16_t &az);: Lee directamente los registros de aceleración crudos del bus I2C y aplica el desplazamiento de bits necesario según la resolución del dispositivo.
* bool readMagRaw(int16_t &mx, int16_t &my, int16_t &mz);: Obtiene los valores sin procesar del campo magnético triaxial desde las direcciones de memoria del magnetómetro.
* float calculateHeading(float x, float y) const;: Calcula el ángulo de rumbo en grados (0 a 360) a partir de los ejes magnéticos normalizados mediante la función arcotangente.
* void begin() override;: Inicializa los registros de configuración del acelerómetro y magnetómetro por I2C, realiza el muestreo estático inicial y calcula los factores de calibración de sesgo.
* void update() override;: Actualiza la marca de tiempo y refresca de forma continua los datos crudos de aceleración y campo magnético en cada ciclo.
* const Lsm303RawData& getRawData() const;: Retorna una referencia constante a la estructura con los últimos datos binarios crudos capturados por la IMU.
* const Lsm303AccelCalibration& getCalibrationInt() const;: Devuelve la estructura interna de calibración entera con los acumuladores y metadatos de las muestras.
* const Lsm303FloatData& getCalibrationFloat() const;: Proporciona los valores promediados de compensación expresados en formato de coma flotante.
* Lsm303FloatData getRawDataFloat() const;: Transforma los datos brutos a unidades flotantes y calcula de manera preliminar los ángulos de balanceo, cabeceo y rumbo.
* Lsm303FloatData getCalibratedDataFloat() const;: Aplica los factores de corrección de calibración sobre los vectores flotantes y recalcula la orientación geométrica básica.
* Lsm303FloatData getCompensatedDataFloat() const;: Realiza la compensación de inclinación completa utilizando los ángulos de alabeo y cabeceo para corregir el rumbo magnético ante superficies no niveladas.

## Ssd1306Manager.h (Clase Ssd1306Manager)

Controla la visualización de información en pantallas OLED basadas en el controlador SSD1306 mediante I2C, implementando un búfer de texto por líneas con actualización inteligente condicional para evitar el parpadeo visual en pantalla.

* Ssd1306Manager(uint8_t addr = 0x3C);: Constructor de la clase que asigna la dirección I2C del dispositivo OLED (por defecto 0x3C).
* void begin() override;: Inicializa la pantalla OLED utilizando la configuración por defecto de Adafruit de 128x64 píxeles, establece la fuente tipográfica y limpia los búferes internos.
* void clear();: Restablece el búfer de texto lógico vaciando todas las líneas de almacenamiento temporal.
* void setLine(uint8_t row, const char* text);: Almacena de forma segura una cadena de texto en la fila especificada (de 0 a 3) utilizando formateo seguro.
* void update() override;: Compara las líneas actuales con las mostradas previamente y actualiza únicamente la pantalla en aquellas filas donde el texto haya cambiado, limpiando los caracteres antiguos con espacios.

## MicroSdManager.h (Clase MicroSdManager)

Gestiona la comunicación SPI y el almacenamiento persistente en tarjetas MicroSD, automatizando la inicialización del hardware, la numeración secuencial de ficheros de registro y la escritura genérica eficiente de bloques binarios.

*  MicroSdManager(uint8_t csPin);: Constructor de la clase que recibe y configura el pin de selección de chip (CS) para la interfaz SPI.
*  bool begin();: Inicializa la conexión con la tarjeta SD a través de la librería estándar, comprobando la presencia física del medio de almacenamiento.
*  bool openNextLog(const char* prefix = "/telemetria");: Busca de forma automática el siguiente nombre de archivo disponible utilizando un índice numérico consecutivo e inicia un nuevo fichero de registro en modo de escritura (FILE_WRITE).
*  bool isReady() const;: Verifica de forma rápida si la tarjeta SD se encuentra inicializada y el archivo de log está abierto y operativo.
*  size_t writePacket(const T& packet);: Método de plantilla genérico que escribe de forma directa cualquier estructura de datos binaria directamente en el fichero de log abierto.
*  void flush();: Fuerza el vaciado físico del búfer de escritura de la tarjeta para asegurar la persistencia inmediata de los datos almacenados.
*  void close();: Cierra de manera segura el archivo de registro activo notificando el estado por el puerto serie.
*  ~MicroSdManager();: Destructor de la clase que invoca automáticamente el cierre del archivo activo para evitar fugas de recursos o corrupción de datos.

## WebServerManager.h / WebServerManager.cpp (Clase WebServerManager)

Gestiona el punto de acceso Wi-Fi del sistema, el sistema de ficheros interno (LittleFS para cargar la configuración desde config.ini y servir la interfaz estática desde index.html), un servidor HTTP integrado en el puerto 80 y un servidor de WebSockets en el puerto 81 para la transmisión de telemetría en tiempo real a los clientes conectados.

* WebServerManager(): Constructor por defecto que inicializa el servidor web en el puerto 80, el servicio de WebSockets en el puerto 81, la potencia de transmisión de radio por defecto ($78$) y establece los valores iniciales por defecto para el SSID (ISHA_Boat_AP) y la contraseña.
* bool begin() override;: Monta el sistema de ficheros LittleFS, carga la configuración de red y credenciales desde el archivo /config.ini, configura el microcontrolador en modo de Punto de Acceso (AP) aplicando los parámetros de red e inicia de forma simultánea el servidor HTTP y el de WebSockets.
* void update() override;: Atiende de forma periódica las peticiones de los clientes HTTP entrantes (server.handleClient()) y mantiene operativo el bucle de eventos de los WebSockets (webSocket.loop()).
* void stop();: Detiene el servidor web, apaga la interfaz Wi-Fi para ahorro de energía y desmonta el sistema de ficheros LittleFS de manera segura.
* void broadcast(const char* payload);: Transmite de forma masiva (broadcast) una cadena de texto o paquete de datos a todos los clientes conectados a través del canal de WebSockets.bool 
* loadConfiguration();: Analiza e interpreta el archivo de configuración estructurado en formato INI ubicado en la memoria flash (/config.ini), extrayendo parámetros de red como el SSID, la contraseña, la potencia de transmisión (tx_power), la dirección IP local, la puerta de enlace (gateway) y la máscara de subred (subnet).
* void setupWebServer();: Configura las rutas del servidor HTTP (como la ruta raíz /), encargándose de buscar y transmitir de manera eficiente el archivo index.html alojado en LittleFS o emitir un error 404 en caso de ausencia.
* static void webSocketEvent(uint8_t num, WStype_t type, uint8_t * payload, size_t length);: Gestiona los eventos de conexión, desconexión y recepción de tramas de los clientes a través del canal bidireccional de WebSockets.
* void trim(char* str);: Función auxiliar de limpieza encargada de eliminar espacios en blanco, tabulaciones y saltos de carro sobrantes en el procesamiento e interpretación de líneas de texto del archivo de configuración.


## telemetria.py (Analizador y Exportador de Telemetría Marina)

Script de procesamiento en Python estructurado bajo una arquitectura modular y de plantillas (mediante Jinja2), diseñado para deserializar los paquetes binarios de almacenamiento persistente (.bin), corregir trayectorias, calcular variables cinemáticas y náuticas avanzadas, y generar de forma automatizada informes de consola, archivos de intercambio (.csv, .kml) y mapas web interactivos autocontenidos.

* haversine_distance(lat1, lon1, lat2, lon2): Calcula la distancia en línea recta sobre la superficie terrestre entre dos puntos geográficos asumiendo un modelo esférico (radio medio de $6371\text{ m}$).
* process_bearings(bearings): Resuelve los saltos angulares en los cruces del norte magnético ($0^\circ/360^\circ$) aplicando un algoritmo de desenvolutura (unwrapping) y una media circular basada en trigonometría vectorial (senos y cosenos) para obtener rumbos mínimos, máximos y medios estables.
* generate_interactive_html(html_filename, base_filename, blocks_data): Carga la plantilla de diseño externa map_template.html mediante Jinja2 para generar de forma automatizada un mapa web interactivo en la subcarpeta ghp/ basado en Leaflet.js, integrando capas base de Esri, balizamiento náutico de OpenSeaMap, rutas codificadas por color según rangos de velocidad y marcadores de posición interactivos con rumbos orientados.
* analyze_and_export_telemetry(base_filename): Función principal de orquestación que gestiona la creación automática de subcarpetas del proyecto (telemetria/, resultados/, ghp/, templates/), lee y deserializa byte a byte el flujo binario según las etiquetas de paquete (0x01, 0x02, 0x03, 0x04), filtra datos anómalos y procesa bloques de navegación.
* templates/map_template.html: Plantilla HTML/JS para la representación visual interactiva de la ruta y los metadatos de los tramos de navegación.
* templates/kml_template.xml: Plantilla XML para la exportación de puntos de interés y metadatos estructurados compatibles con Google Earth en la carpeta de resultados.
* templates/report_template.txt: Plantilla de texto plano con formato de tipo printf para la emisión estructurada del resumen ejecutivo de la sesión por la consola de comandos.

# UI

chrome://flags/#unsafely-treat-insecure-origin-as-secure
http://192.168.4.1
Habilitar y reiniciar

+--------------------------+-------------------------------------------------------------+
| [ MENÚ TÁCTICO ]         | [ PANTALLA ACTIVA: Navegación Libre ]                       |
|                          |                                                             |
| > 1. Navegación libre    | +-----------------------------+-----------------------------+
|   2. Salida (Pre-Start)  | | 2) SOG                      | 2) VMG                      |
|   3. VMG & Rendimiento   | |    6.4 nudos                |    5.2 nudos                |
|   4. Waypoints / Balizas | +-----------------------------+-----------------------------+
|   5. Mapa y Laylines     | | 3) Lat                      | 3) Long                     |
|                          | |    36° 43.245' N            |    004° 24.112' W           |
|                          | +-----------------------------+-----------------------------+
|                          | | 4) COG                      | 4) Compass                  |
|                          | |    215°                     |    212° (MAG)               |
|                          | +-----------------------------+-----------------------------+
|                          | | 5) Marcación                | 5) Delta                    |
|                          | |    045°                     |    -2° / min                |
|                          | +-----------------------------+-----------------------------+
|                          | | 6) Roll                     | 6) Pitch                    |
|                          | |    +14.2° (Babor)           |    -1.5°                    |
|                          | +-----------------------------+-----------------------------+
+--------------------------+-------------------------------------------------------------+

+--------------------------+-------------------------------------------------------------+
| [ MENÚ TÁCTICO ]         | [ PANTALLA ACTIVA: Navegación Libre ]                       |
|                          |                                                             |
| > 1. Navegación libre    | +-----------------------------+-----------------------------+
|   2. Salida (Pre-Start)  | | 2) SOG                      | 2) VMG                      |
|   3. VMG & Rendimiento   | |    6.4 nudos                |    5.2 nudos                |
|   4. Waypoints / Balizas | +-----------------------------+-----------------------------+
|   5. Mapa y Laylines     | | 3) Lat                      | 3) Long                     |
|                          | |    36° 43.245' N            |    004° 24.112' W           |
|                          | +-----------------------------+-----------------------------+
|                          | | 4) Cog     Brg (Marcación Fijada)   | 4) Delta (COG vs Brg)       |
|                          | |    ---° (Absoluta)          |    ----                     |
|                          | +-----------------------------+-----------------------------+
|                          | | 5) Compass (Móvil)          | 5) Acción                   |
|                          | |    ---° MAG                 |    [ Fija Marcación ]       |
|                          | +-----------------------------+-----------------------------+
|                          | | 6) Roll                     | 6) Pitch                    |
|                          | |    +14.2° (Babor)           |    -1.5°                    |
|                          | +-----------------------------+-----------------------------+
+--------------------------+-------------------------------------------------------------+

+--------------------------+-------------------------------------------------------------+
| [ TACTICAL MENU ]        | [ ACTIVE SCREEN: Free Navigation ]                          |
|                          |                                                             |
| > 1. Free Navigation     | +-----------------------------+-----------------------------+
|   2. Pre-Start Line      | | 2) SOG (Speed)              | 2) VMG (Effective)          |
|   3. VMG & Performance   | |    6.4 knots                |    5.2 knots                |
|   4. Waypoints / Marks   | +-----------------------------+-----------------------------+
|   5. Map & Laylines      | | 3) GPS Latitude             | 3) GPS Longitude            |
|                          | |    36° 43.245' N            |    004° 24.112' W           |
|  [ ☀️ Day Mode ]         | +-----------------------------+-----------------------------+
|  [ 🌙 Night Mode ]       | | 4) COG (GPS Course)         | 4) Brg (Locked & Delta)     |
|  [ 💻 Dark Mode ]        | |    215.0° Abs               |    045° (-3°)               |
|                          | +-----------------------------+-----------------------------+
|                          | | 5) Mobile Compass (Alidade) | 5) Action                   |
|                          | |    212° MAG                 |    [ Lock Bearing ]         |
|                          | +-----------------------------+-----------------------------+
|                          | | 6) Roll (Heel)              | 6) Pitch (Trim)             |
|                          | |    -5.4° (Stbd) [Fondo 🟩]  |    -1.5° (Bow Down)         |
|                          | +-----------------------------+-----------------------------+
+--------------------------+-------------------------------------------------------------+

# UI

## Dash

CAMPOS RECIBIDOS DEL ESP32
UTC (#dashUtc, span): Hora UTC recibida del GPS o telemetría del ESP32
Lat (#dashLat, span): Latitud del barco recibida del GPS
Long (#dashLon, span): Longitud del barco recibida del GPS
COG (#dashCog, span): Rumbo sobre el fondo recibido del GPS
Wind (#dashWindSpd, span): Intensidad del viento en nudos recibida de telemetría
Dir (#dashWindDir, span): Dirección del viento en grados recibida de telemetría
SOG (#dashSog, span): Velocidad sobre el fondo en nudos recibida del GPS
startSeconds (state.startSeconds): Tiempo de referencia de salida en segundos para calcular Start
wpLat / wpLon (state.waypoints): Latitud y longitud de los waypoints 0 a 5 para calcular demora, distancia y VMG al target
heading / yaw (state.heading / state.yaw): Rumbo de respaldo si COG no está disponible para calcular VMG
roll / pitch (state.roll / state.pitch): Ángulos de balanceo y cabeceo de la IMU para calcular Heel y Trim
ax / ay / az (state.ax / state.ay / state.az): Aceleraciones en los tres ejes de la IMU para calcular Heel y Trim si no hay roll o pitch   CAMPOS DEFINIDOS EN EL UI
Target selector (#dashTargetSelect, select): Selector donde el usuario elige el waypoint objetivo de 0 a 5   

CALCULOS
Start (#dashStart, span): Diferencia de tiempo respecto a la hora de salida, admite negativos
Target metrics (#dashTargetMetrics, span): Demora y distancia en NM y m calculadas entre la posición del barco y el target elegido
VMG (#dashVmg, span): Velocidad efectiva hacia el target calculada a partir de SOG, rumbo y demora
Heel (#dashHeel, span): Escora obtenida de la IMU mediante roll o acelerómetros
Trim (#dashTrim, span): Cabeceo o trim obtenido de la IMU mediante pitch o acelerómetros   

TABLA
Campo | Tipo | Posición | Formato inicial / Opciones
UTC | Entrada | Fila 1, Columna 1 | --:--:--
Start | Cálculo | Fila 1, Columna 2 | --:--:--
Lat | Entrada | Fila 2, Columna 1 | --°--.-'N
Long | Entrada | Fila 2, Columna 2 | ---°--.-'W
COG | Entrada | Fila 3, Columna 1 | ---°
Target selector | Salida | Fila 3, Columna 2 | Target 0 - Target 5
Target metrics | Cálculo | Fila 3, Columna 2 | ---°, --- NM (--- m)
Wind | Entrada | Fila 4, Columna 1 | --.- kn
Dir | Entrada | Fila 4, Columna 2 | ---°
SOG | Entrada | Fila 5, Columna 1 | --.-- kn
VMG | Cálculo | Fila 5, Columna 2 | --.-- kn
Heel | Cálculo | Fila 6, Columna 1 | --°
Trim | Cálculo | Fila 6, Columna 2 | --° 


## Time

CAMPOS RECIBIDOS DEL ESP32
UTC (#timeUtc, span): Hora UTC recibida del GPS o telemetría del ESP32.
Lat (#timeLat, span): Latitud del barco recibida del GPS.
Long (#timeLon, span): Longitud del barco recibida del GPS.
COG: Rumbo sobre el fondo recibido del GPS para calcular VMG hacia línea, Pin y Comité.
SOG (#timeSog, span): Velocidad sobre el fondo en nudos recibida del GPS.
wpLat / wpLon: Latitud y longitud de los waypoints (Cometee, Pin y baliza de barlovento) para calcular punto más cercano de la línea, distancias, marcaciones, VMG y detección de lado o pasado.
windwardIndex: Índice del waypoint configurado como baliza de barlovento para detectar si se ha cruzado la línea hacia el lado del recorrido.
heading / yaw / windSpd / windDir: Datos auxiliares de rumbo o viento recibidos de telemetría.   CAMPOS DEFINIDOS EN EL UI
Reset -10' (.time-reset-btn[data-reset-sec="-600"], button): Botón que fija el cronómetro a -10 minutos (-600 s).
Reset -5' (.time-reset-btn[data-reset-sec="-300"], button): Botón que fija el cronómetro a -5 minutos (-300 s).
Reset -1' (.time-reset-btn[data-reset-sec="-60"], button): Botón que fija el cronómetro a -1 minuto (-60 s).
Reset 0 (.time-reset-btn[data-reset-sec="0"], button): Botón que fija el cronómetro en 0 segundos.   

CALCULOS
TIMER (#timeTimer, span): Cronómetro de cuenta atrás o transcurrido en segundos, admite valores negativos y avanza con UTC.
TTG Line (#timeTtgLine, span): Tiempo estimado de llegada en minutos y segundos hacia el punto más cercano de la línea (perpendicular o extremo) usando la VMG hacia la línea filtrada.
Time to Burn Line (#timeBurnLine, span): Margen de tiempo entre paréntesis calculado como tiempo disponible hasta cero menos TTG Line.
Line ref (#timeLineRef, span): Distancia en metros y marcación en grados al punto más cercano de la línea, con aviso OCS si está del lado de barlovento.
TTG Pin (#timeTtgPin, span): Tiempo estimado de llegada en minutos y segundos hacia el waypoint Pin usando la velocidad proyectada hacia Pin.
Time to Burn Pin (#timeBurnPin, span): Margen de tiempo entre paréntesis calculado como tiempo disponible hasta cero menos TTG Pin.
Pin ref (#timePinRef, span): Distancia en metros y marcación en grados hacia el waypoint Pin.
TTG Com (#timeTtgCom, span): Tiempo estimado de llegada en minutos y segundos hacia el waypoint Cometee usando la velocidad proyectada hacia Cometee.
Time to Burn Com (#timeBurnCom, span): Margen de tiempo entre paréntesis calculado como tiempo disponible hasta cero menos TTG Com.
Com ref (#timeComRef, span): Distancia en metros y marcación en grados hacia el waypoint Cometee.
VMG línea (#timeVmgLine, span): Componente de velocidad hacia el punto más cercano de la línea suavizada con filtro exponencial.   

TABLA
Campo | Tipo | Posición | Formato inicial / Opciones
Reset -10' | Salida | Controles superiores, Botón 1 | -10'
Reset -5' | Salida | Controles superiores, Botón 2 | -5'
Reset -1' | Salida | Controles superiores, Botón 3 | -1'
Reset 0 | Salida | Controles superiores, Botón 4 | 0
TIMER | Cálculo | Fila 1, Columna 1 | --:--
UTC | Entrada | Fila 1, Columna 2 | --:--:--
TTG Line | Cálculo | Fila 2, Columna 1 | --:--
Time to Burn Line | Cálculo | Fila 2, Columna 1 | (--:--)
Line ref | Cálculo | Fila 2, Columna 2 | ---m ---°
TTG Pin | Cálculo | Fila 3, Columna 1 | --:--
Time to Burn Pin | Cálculo | Fila 3, Columna 1 | (--:--)
Pin ref | Cálculo | Fila 3, Columna 2 | ---m ---°
TTG Com | Cálculo | Fila 4, Columna 1 | --:--
Time to Burn Com | Cálculo | Fila 4, Columna 1 | (--:--)
Com ref | Cálculo | Fila 4, Columna 2 | ---m ---°
SOG | Entrada | Fila 5, Columna 1 | --.-- kn
VMG línea | Cálculo | Fila 5, Columna 2 | --.-- kn
Lat | Entrada | Fila 6, Columna 1 | --°--.-'N
Long | Entrada | Fila 6, Columna 2 | ---°--.-'W  



## Wind

CAMPOS RECIBIDOS DEL ESP32
ESP32 GPS (#wind-esp-pos, div): Posición de latitud y longitud del ESP32 mostrada junto a la entrada de velocidad del viento.
Lat (ESP32) y Lon (ESP32) (Local Wind Log, tbody #wind-log-tbody): Coordenadas de latitud y longitud del ESP32 registradas en cada muestra del historial.
txId y UTC (Local Wind Log y estado de sincronización, #wind-sync-status y #wind-log-tbody): Identificador de transmisión y hora UTC asociados a las muestras o sincronización con el ESP32.
Course Marks (Wind & Course Marks Map, canvas #wind-map-canvas): Balizas o marcas del recorrido representadas en el mapa junto al viento y las muestras.
WS state (#test-ws-state, span): Estado de la conexión WebSocket mostrado en el pie de la vista de prueba.   CAMPOS DEFINIDOS EN EL UI
Theme Day / Night / Dark (header .test-controls, buttons): Botones de prueba para cambiar la clase de tema del cuerpo entre day-mode, night-mode y dark-mode y disparar resize.
Wind Speed input (#wind-spd-input, input): Campo numérico para introducir la velocidad del viento de -1 a 120, donde -1 indica sin anemómetro o no disponible.
No anemometer button (#wind-btn-no-anem, button): Botón que fija o marca -1 como velocidad del viento cuando no hay anemómetro.
Fix Wind Sample button (#wind-btn-fix, button): Botón de acción para fijar o registrar una muestra de viento usando la dirección de la brújula del teléfono y la velocidad indicada.
Zoom in button (#wind-zoom-in, button): Botón + para aumentar el zoom del mapa.
Zoom out button (#wind-zoom-out, button): Botón - para reducir el zoom del mapa.
Zoom reset button (#wind-zoom-reset, button): Botón Reset para restablecer la escala del mapa.   

CALCULOS
Phone Compass Dir (#wind-compass-dir, div): Dirección en grados obtenida o calculada desde la brújula del teléfono al apuntar hacia la veleta o viento.
Sync status (#wind-sync-status, div): Resumen del último txId y el número de muestras locales almacenadas.
Map scale (#wind-map-scale, span): Escala actual de zoom del mapa en formato 1.0x.
Wind & Course Marks Map (#wind-map-canvas, canvas): Representación gráfica del viento, marcas del recorrido y muestras en el lienzo.
Local Wind Log (#wind-log-tbody, tbody): Tabla dinámica con las muestras locales registradas (#, txId, Lat ESP32, Lon ESP32, Dir, Spd y UTC).
Local samples count (#wind-local-count, span): Contador de muestras locales en formato 0 samples.   

TABLA
Campo | Tipo | Posición | Formato inicial / Opciones
Theme Day / Night / Dark | Salida | Cabecera de prueba, Controles de tema | Day, Night, Dark
Wind Speed input | Salida | Tarjeta 1, Fila de entrada | -1 (rango -1 a 120)
No anemometer button | Salida | Tarjeta 1, Fila de entrada | -1
ESP32 GPS | Entrada | Tarjeta 1, Pie de tarjeta | ESP32 GPS: --.----, --.----
Phone Compass Dir | Cálculo | Tarjeta 2, Valor principal | ---°
Fix Wind Sample button | Salida | Tarjeta 3, Ancho completo | Fix Wind Sample
Sync status | Cálculo | Tarjeta 3, Ancho completo | Last txId: 0 | Local samples: 0
Map scale | Cálculo | Tarjeta 4, Barra de mapa | 1.0x
Zoom in button | Salida | Tarjeta 4, Barra de mapa | +
Zoom out button | Salida | Tarjeta 4, Barra de mapa | -
Zoom reset button | Salida | Tarjeta 4, Barra de mapa | Reset
Wind & Course Marks Map | Cálculo | Tarjeta 4, Lienzo de mapa | Canvas (1.0x)
Local samples count | Cálculo | Tarjeta 5, Cabecera de log | 0 samples
Local Wind Log | Cálculo | Tarjeta 5, Tabla de muestras | #, txId, Lat (ESP32), Lon (ESP32), Dir (°), Spd, UTC
WS state | Entrada | Pie de prueba, Derecha | WS: --

## Wayp

CAMPOS RECIBIDOS DEL ESP32
Posición actual (#wayp-current-pos, span): Coordenadas de latitud y longitud actuales del barco recibidas por telemetría o GPS.
Orientación en vivo / Dir (#wayp-live-dir, strong): Rumbo o dirección en grados en vivo recibida o calculada a partir de telemetría.
Coordenadas de waypoints y estado de observaciones (resumen #wayp-summary-pos, #wayp-obs1-text, #wayp-obs2-text): Latitud y longitud almacenadas para los waypoints 0 a 5 y datos de las observaciones de triangulación.   CAMPOS DEFINIDOS EN EL UI
Selector de waypoint (.wayp-num-btn[data-wp-id], buttons): Botones numéricos del 0 al 5 para elegir el waypoint activo (2 por defecto).
Botón Current (#wayp-btn-current, button): Acción para fijar el waypoint seleccionado en la posición actual del barco.
Latitud manual (#wayp-input-lat, input): Campo de texto para introducir la latitud manual del waypoint.
Longitud manual (#wayp-input-lon, input): Campo de texto para introducir la longitud manual del waypoint.
Botón Set (#wayp-btn-set, button): Acción para guardar las coordenadas manuales en el waypoint seleccionado.
Distancia estimada (#wayp-input-dist, input): Valor numérico de distancia para estimar la posición del waypoint.
Unidad de distancia (#wayp-select-unit, select): Selector de unidad de distancia con opciones NM, km y m.
Botón Estimate (#wayp-btn-estimate, button): Acción para calcular y asignar el waypoint a partir de la posición actual, la distancia y la dirección en vivo.
Botón Obs 1 (#wayp-btn-obs1, button): Botón Unlock/Lock para fijar o liberar la primera observación de triangulación.
Botón Obs 2 (#wayp-btn-obs2, button): Botón Unlock/Lock para fijar o liberar la segunda observación de triangulación.
Botón Triangle (#wayp-btn-triangle, button): Acción para calcular la posición del waypoint por triangulación a partir de Obs 1 y Obs 2.   

CALCULOS
Título del waypoint seleccionado (#wayp-summary-title, span): Identificador y nombre del waypoint seleccionado.
Posición del waypoint seleccionado (#wayp-summary-pos, span): Latitud y longitud del waypoint seleccionado.
Demora al waypoint (#wayp-summary-brg, span): Demora calculada desde la posición actual hasta el waypoint seleccionado.
Distancia al waypoint (#wayp-summary-dist, span): Distancia calculada desde la posición actual hasta el waypoint seleccionado en NM.
Texto Obs 1 (#wayp-obs1-text, span): Estado y valores registrados o calculados de la primera observación.
Texto Obs 2 (#wayp-obs2-text, span): Estado y valores registrados o calculados de la segunda observación.
Cálculo de triangulación (#wayp-tri-calc-text, span): Resultado o coordenadas calculadas por el método Triangle.
Mensaje de estado (#wayp-status, div): Retroalimentación o confirmación de las acciones realizadas sobre el waypoint.   

TABLA
Campo | Tipo | Posición | Formato inicial / Opciones
Selector de waypoint | Salida | Navegación superior, Botones 0 a 5 | 0, 1, 2 (activo), 3, 4, 5
Título del waypoint seleccionado | Cálculo | Cabecera de resumen, Izquierda | 2: Pin
Posición del waypoint seleccionado | Cálculo | Cabecera de resumen, Métricas | —, —
Demora al waypoint | Cálculo | Cabecera de resumen, Métricas | BRG —
Distancia al waypoint | Cálculo | Cabecera de resumen, Métricas | — NM
Posición actual | Entrada | Fila 1, Columna izquierda | —, —
Botón Current | Salida | Fila 1, Columna derecha | Current
Latitud manual | Salida | Fila 2, Columna izquierda | 36°42.7'N
Longitud manual | Salida | Fila 2, Columna izquierda | 004°25.0'W
Botón Set | Salida | Fila 2, Columna derecha | Set
Distancia estimada | Salida | Fila 3, Columna izquierda | 0.15
Unidad de distancia | Salida | Fila 3, Columna izquierda | NM, km, m
Orientación en vivo | Entrada | Fila 3, Columna izquierda | Dir: 214°
Botón Estimate | Salida | Fila 3, Columna derecha | Estimate
Texto Obs 1 | Cálculo | Fila 4, Columna izquierda, Subfila 1 | Obs 1: Sin fijar
Botón Obs 1 | Salida | Fila 4, Columna izquierda, Subfila 1 | Unlock
Texto Obs 2 | Cálculo | Fila 4, Columna izquierda, Subfila 2 | Obs 2: Sin fijar
Botón Obs 2 | Salida | Fila 4, Columna izquierda, Subfila 2 | Unlock
Cálculo de triangulación | Cálculo | Fila 4, Columna izquierda, Subfila 3 | Calc: —
Botón Triangle | Salida | Fila 4, Columna derecha | Triangle
Mensaje de estado | Cálculo | Pie de vista, Estado | Vacío


## Map

CAMPOS RECIBIDOS DEL ESP32
Muestras (capa #map-toggle-samples y lienzo #map-canvas): Muestras de viento o telemetría recibidas desde el ESP32 para representar en el campo de regata.
Waypoints (capa #map-toggle-waypoints y lienzo #map-canvas): Coordenadas de los waypoints o balizas recibidas o sincronizadas con el ESP32 para dibujar en el mapa.
Barco (capa #map-toggle-boat y lienzo #map-canvas): Posición y datos del barco recibidos de telemetría o GPS para representarlo en el mapa.   CAMPOS DEFINIDOS EN EL UI
Botón Muestras (#map-toggle-samples, button): Botón de alternancia para mostrar u ocultar la capa de muestras en el mapa.
Botón Waypoints (#map-toggle-waypoints, button): Botón de alternancia para mostrar u ocultar la capa de waypoints en el mapa.
Botón Barco (#map-toggle-boat, button): Botón de alternancia para mostrar u ocultar la capa del barco en el mapa.
Botón alejar zoom (#map-zoom-out, button): Botón - para reducir el nivel de zoom del mapa.
Botón acercar zoom (#map-zoom-in, button): Botón + para aumentar el nivel de zoom del mapa.
Botón Centrar (#map-zoom-reset, button): Botón para restablecer el zoom y centrar la vista del mapa.   

CALCULOS
Etiqueta de zoom (#map-zoom-label, span): Nivel de zoom actual del mapa calculado y mostrado en formato 1.0x.
Vista del campo de regata (#map-canvas, canvas): Representación gráfica calculada y dibujada del campo de regata con las capas activas, escala y centrado.   

TABLA
Campo | Tipo | Posición | Formato inicial / Opciones
Botón Muestras | Salida | Barra superior, Grupo capas | Muestras (activo)
Botón Waypoints | Salida | Barra superior, Grupo capas | Waypoints (activo)
Botón Barco | Salida | Barra superior, Grupo capas | Barco (activo)
Botón alejar zoom | Salida | Barra superior, Grupo zoom y centrado | -
Etiqueta de zoom | Cálculo | Barra superior, Grupo zoom y centrado | 1.0x
Botón acercar zoom | Salida | Barra superior, Grupo zoom y centrado | +
Botón Centrar | Salida | Barra superior, Grupo zoom y centrado | Centrar
Vista del campo de regata | Cálculo | Área principal, Lienzo de mapa | Canvas (1.0x)   


## Css

Dash
· .dash-view
· .dash-grid
· .dash-row
· .dash-cell
· .dash-label
· .dash-value
· .dash-value--accent
· .dash-value--negative
· .dash-value--ok
· .dash-target-group
· .dash-target-select
· .dash-target-metrics

Time
· .time-view
· .time-controls
· .time-reset-btn
· .time-reset-btn--zero
· .time-grid
· .time-row
· .time-row--ocs
· .time-cell
· .time-label
· .time-value
· .time-ttg-main
· .time-ttg-val
· .time-burn
· .time-burn--ok
· .time-burn--tight
· .time-burn--late
· .time-ref-val
· .time-value--negative
· .time-value--ocs

Wind
.test-header
· .test-controls
· .screen-view
· .active
· .wind-grid
· .wind-card
· .wind-label
· .wind-input-row
· .wind-input
· .wind-btn
· .wind-secondary
· .wind-unit
· .wind-value-lg
· .wind-full-width
· .wind-map-toolbar
· .wind-map-btn
· .wind-map-wrapper
· .wind-table-scroll
· .wind-table
· .test-footer

Wayp
· .wayp-view
· .wayp-selector
· .wayp-num-btn
· .wayp-num-btn.is-active
· .wayp-summary
· .wayp-summary-title
· .wayp-summary-metrics
· .wayp-rows
· .wayp-row
· .wayp-row-col-left
· .wayp-row-col-right
· .wayp-inline-group
· .wayp-label
· .wayp-value
· .wayp-input
· .wayp-select
· .wayp-input-coord
· .wayp-input-dist
· .wayp-select-unit
· .wayp-action-btn
· .wayp-action-btn.is-unlocked
· .wayp-action-btn.is-lockedc
· .wayp-tri-subrowc
· .wayp-obs-btn
· .wayp-status

Map
· .map-view
· .map-toolbar
· .map-group
· .map-zoom-label
· .map-btn
· .map-btn.is-active
· .map-btn:not(.is-active)
· .map-canvas-wrapper
· #map-canvas
· #map-canvas.is-dragging


## JS 

Core externas
· navCore.on: Registra un oyente (callback) para un evento del núcleo (wsStatus, telemetry, windUpdate, ackUpdate).
· navCore.emit: Dispara de forma segura todos los oyentes registrados para un evento dado pasando su payload.
· navCore.setGlobalTxId: Actualiza state.lastGlobalTxId si el txId recibido es un número válido mayor que el actual.
· navCore.getNextTxId: Calcula el siguiente identificador de transacción tomando el máximo entre lastGlobalTxId y lastEspAckTxId más uno.
· navCore.sendInt32Packet: Empaqueta un array de valores en un ArrayBuffer de enteros de 32 bits (Int32 little-endian) y lo envía por WebSocket si está abierto.
· navCore.startSyncWithRetry: Inicia el envío de un paquete con reintentos periódicos cada segundo hasta recibir confirmación del ESP32 o detenerse.
· navCore.stopRetryLoop: Detiene y limpia el temporizador de reintentos (retryTimer) si está activo.
· navCore.checkEspAck: Actualiza lastEspAckTxId y lastGlobalTxId, emite ackUpdate y ejecuta onConfirmed si coincide con la sincronización activa.
· navCore.sendWindConfig: Normaliza dirección y velocidad de viento y envía el mensaje MSG_WIND_CONFIG (txId) con reintentos mediante startSyncWithRetry.
· navCore.connectWebSocket: Abre y gestiona la conexión WebSocket (por defecto al puerto 81 del host actual), emitiendo cambios de estado y delegando mensajes binarios a handleBinaryMessage

Core internas
· handleBinaryMessage: Decodifica tramas binarias ArrayBuffer (en particular MSG_TELEMETRY), actualiza GPS y viento en state y emite telemetry, ackUpdate y windUpdate

Core refactorización
*  navCore.getDefaultWaypoints: Devuelve una copia nueva del array base DEFAULT_WcAYPOINTS con los 6 waypoints de regata (Port, Cometee, Pin, Windward, Gate, Aux). Sustituye a los literales/copias locales de DEFAULT_WAYPOINTS en dash.js y time.js y a la inicialización de DEFAULT_WAYPOINTS en wayp.js.   
*  navCore.isFiniteNum: Comprueba si un valor es de tipo number y finito (Number.isFinite). Sustituye a isFiniteNum en wayp.js y map.js.   
*  navCore.clamp: Limita un valor numérico al intervalo cerrado [min, max]. Sustituye a windClampZoom en wind.js y a los recortes inline de zoom (Math.max(state.minZoom, Math.min(state.maxZoom, ...))) en map.js.   
*  navCore.normalizeDeg: Normaliza un ángulo en grados al rango [0, 360) o devuelve fallback (por defecto null) si no es finito. Sustituye a normalizeDeg en dash.js y time.js.   
*  navCore.normalizeAngle: Normaliza un ángulo en grados al rango [0, 360) devolviendo 0 si no es finito. Sustituye a normalizeAngle en wayp.js y map.js.   
*  navCore.signedAngleDiffDeg: Calcula la diferencia angular con signo entre un rumbo objetivo y el rumbo actual dentro de [-180, 180], o null si alguno no es finito. Sustituye a signedAngleDiffDeg en dash.js y time.js.   
*  navCore.pad2: Formatea el valor absoluto de un número a dos dígitos con cero a la izquierda. Sustituye a pad2 en dash.js y time.js.   
*  navCore.formatUtcHms: Convierte segundos del día o una instancia Date válida a formato HH:MM:SS UTC (o --:--:-- si no es válido). Sustituye a formatUtcHms en dash.js y time.js y a windFormatUtcTime en wind.js.   
*  navCore.formatSignedHms: Convierte una diferencia en segundos con signo a formato [±]HH:MM:SS (o el fallback indicado). Sustituye a formatSignedHms en dash.js.   
*  navCore.formatTimer: Formatea un cronómetro en segundos con signo a MM:SS, o a [±]HH:MM:SS si su magnitud alcanza una hora. Sustituye a formatTimer en time.js.   
*  navCore.formatDurationMmSs: Convierte una duración no negativa en segundos a formato MM:SS (o --:-- si es negativa o no finita). Sustituye a formatDurationMmSs en time.js.   
*  navCore.formatDeg3: Formatea un ángulo en grados a tres dígitos rellenados con cero seguidos de ° (o fallback, por defecto ---°). Sustituye a formatDeg3 en dash.js y time.js y a formatAngle3 en wayp.js.   
*  navCore.formatSignedDeg: Formatea un valor angular con signo en grados enteros (+X°, -X°, 0° o fallback, por defecto --°). Sustituye a formatSignedDeg en dash.js.   
*  navCore.formatKnots: Formatea una velocidad en nudos con el número de decimales indicado (por defecto 2, con fallbacks --.-- kn o --.- kn). Sustituye a formatKnots en dash.js y a los formateos de nudos en time.js y map.js.   
*  navCore.formatCoordDmm (y alias navCore.formatCoord): Formatea una coordenada decimal en grados, minutos y décimas de minuto (DD°MM.m'N/S o DDD°MM.m'E/W), con fallback personalizable. Sustituye a formatCoord en dash.js y time.js y a formatDmm en wayp.js y map.js.   
*  navCore.formatLatLonDmm: Formatea un par (lat, lon) en formato DD°MM.m' N/S, DDD°MM.m' E/W (o fallback, por defecto —, —). Sustituye a formatLatLonDmm en wayp.js y map.js.   
*  navCore.parseCoordinateInput: Parsea una cadena de coordenada en formato decimal o grados/minutos (DD°MM.m' N/S/E/W) validando límites de latitud (±90) o longitud (±180). Sustituye a parseCoordinateInput en wayp.js.   
*  navCore.toMeters: Convierte una distancia positiva según su unidad (km, m o NM por defecto) a metros. Sustituye a toMeters en wayp.js.   
*  navCore.toLocalMeters: Convierte coordenadas geográficas (lat, lon) a desplazamientos locales (x, y) en metros respecto a un origen (refLat, refLon). Sustituye a toLocalMeters en time.js, latLonToMeters en map.js y a las conversiones locales en wind.js y wayp.js.   
*  navCore.toLatLon: Convierte coordenadas locales en metros (x, y) a latitud y longitud respecto a un punto de referencia (refLat, refLon). Sustituye a toLatLon en time.js.   
*  navCore.computeBearingAndDistance: Calcula marcación verdadera en grados y distancia entre dos puntos geográficos mediante Haversine, devolviendo bearing, bearingDeg, distanceM, distanceNm y distanceKm. Sustituye a computeDistanceAndBearing en dash.js, bearingAndDistanceM en time.js y computeBearingAndDistance en wayp.js y map.js.   
*  navCore.destinationPoint: Calcula las coordenadas (lat, lon) de un punto destino a partir de un origen, marcación verdadera en grados y distancia en metros. Sustituye a destinationPoint en wayp.js. 


Dash
· window.onDashTelemetryUpdate: Callback global asignado en init que recibe un objeto de telemetría, actualiza state y refresca la vista.
· window.dashSetStartSeconds: Función global asignada en init que fija state.startSeconds y vuelve a renderizar la pantalla.
· cacheDom: Obtiene y guarda en els las referencias a los elementos del DOM de la vista dash.
· normalizeDeg: Normaliza un valor angular en grados al rango [0, 360) o devuelve null si no es válido.
· signedAngleDiffDeg: Calcula la diferencia angular con signo entre dos ángulos en el rango [-180, 180].
· pad2: Formatea el valor absoluto de un número a dos dígitos con cero inicial.
· formatUtcHms: Convierte segundos del día a formato HH:MM:SS.
· formatSignedHms: Convierte una diferencia de segundos con signo a formato [±]HH:MM:SS.
· formatCoord: Formatea latitud o longitud decimal a grados y minutos decimales con hemisferio (N/S/E/W).
· formatDeg3: Formatea un ángulo en grados a tres dígitos seguidos de °.
· formatKnots: Formatea un valor numérico en nudos (--.-- kn).
· formatSignedDeg: Formatea un ángulo con signo en grados enteros (--° o [±]X°).
· computeDistanceAndBearing: Calcula marcación en grados, distancia en metros y distancia en millas náuticas entre dos coordenadas usando Haversine.
· computeHeelAndTrim: Obtiene o calcula escora (heel) y asiento (trim) a partir de roll/pitch o de los ejes del acelerómetro (ax, ay, az).
· render: Calcula métricas derivadas (rumbo/distancia al waypoint objetivo, VMG, diferencia respecto a la salida, escora y asiento) y actualiza el DOM.
· applyTelemetry: Actualiza el estado interno (state) con los campos de telemetría y coordenadas de waypoints recibidos, y ejecuta render.
· initTargetSelector: Puebla el selector #dashTargetSelect con los 6 waypoints y registra su evento change.
· init: Inicializa el DOM, carga datos de prueba (window.testDashWaypoints, window.testDashStartSeconds, window.testDashTelemetry), registra los callbacks globales y realiza el render inicial.

Time
· window.onTimeTelemetryUpdate: Callback global asignado en init que recibe un objeto de telemetría, actualiza state y refresca la vista.
· window.timeSetTimerSeconds: Función global asignada en init que fija state.timerSeconds y vuelve a renderizar la pantalla.
· cacheDom: Guarda en els las referencias a los botones de reset y a los elementos del DOM de time.
· normalizeDeg: Normaliza un ángulo en grados al rango [0, 360) o devuelve null si no es un número válido.
· signedAngleDiffDeg: Calcula la diferencia angular con signo entre el rumbo objetivo y el rumbo actual en [-180, 180].
· pad2: Formatea el valor absoluto de un número a dos dígitos rellenando con cero a la izquierda.
· formatUtcHms: Convierte segundos del día a formato HH:MM:SS UTC.
· formatTimer: Formatea el cronómetro en segundos con signo a MM:SS o HH:MM:SS si supera una hora.
· formatDurationMmSs: Convierte una duración en segundos no negativa a formato MM:SS.
· formatSignedBurn: Formatea el margen de tiempo (burn) con signo (+ o -) entre paréntesis en formato (±MM:SS).
· formatCoord: Formatea latitud o longitud decimal a grados y minutos decimales con hemisferio (N/S/E/W).
· formatDeg3: Formatea un ángulo en grados a tres dígitos seguidos de °.
· toLocalMeters: Convierte coordenadas (lat, lon) a metros locales (x, y) respecto a una posición de referencia.
· toLatLon: Convierte coordenadas locales (x, y) en metros de vuelta a latitud y longitud.
· bearingAndDistanceM: Calcula marcación en grados y distancia en metros entre dos coordenadas geográficas usando Haversine.
· computeLineClosestPointAndSide: Calcula el punto más cercano de la línea (Cometee - Pin, o extremos) y detecta si el barco está del lado de barlovento (isOverLine) usando windwardIndex.
· computeTtgAndBurn: Calcula el tiempo de llegada (ttgSec) a partir de la distancia y la VMG (con umbral mínimo de 0.05 kn) y el margen (burnSec) respecto a la cuenta atrás.
· applyBurnStyle: Aplica las clases CSS time-burn--ok, time-burn--tight (<= 15 s) o time-burn--late (< 0 s) según el margen.
· renderTargetRow: Actualiza TTG, burn, estilo y referencia (---m ---° y etiqueta OCS) de una fila objetivo.
· render: Recalcula VMG filtrada, TTG/burn de línea, Pin y Comité, estado OCS y actualiza todos los textos y clases visuales de la vista.
· setTimerSeconds: Asigna un nuevo valor en segundos al cronómetro y vuelve a renderizar.
· applyTelemetry: Actualiza el estado con datos entrantes, hace avanzar el cronómetro según el delta de utcSeconds y renderiza.
· initControls: Asocia el evento click a los botones .time-reset-btn[data-reset-sec] para fijar el cronómetro.
· init: Inicializa DOM, datos de prueba (window.testTime*), controles, callbacks globales y el primer renderizado.


Wind
· windFormatUtcTime: Devuelve la hora UTC actual en formato HH:MM:SS a partir de un objeto Date.
· windSetButtonPendingRed: Aplica estilo visual rojo de envío/reintento y el texto indicado al botón #wind-btn-fix.
· windSetButtonConfirmedGreen: Restaura el estilo verde de confirmación y el texto indicado en el botón #wind-btn-fix.
· windGetSamplesNewestFirst: Devuelve una copia ordenada de las muestras locales priorizando UTC descendente, txId descendente y secuencia _seq descendente.
· windRefreshCompassDisplay: Actualiza el marcador visual #wind-compass-dir con la dirección actual (windCurrentHeading) en grados.
· windClampZoom: Limita un nivel de zoom al rango permitido ([WIND_MIN_ZOOM, WIND_MAX_ZOOM], entre 0.4 y 12).
· windSetZoomAt: Ajusta el zoom del mapa manteniendo anclado el punto indicado (clientX, clientY o centro del canvas) y redibuja el mapa.
· windResetMapView: Restablece desplazamiento (windPanX, windPanY) y zoom (1) del mapa y redibuja.
· windUpdateEspPosition: Actualiza las coordenadas GPS del ESP32 (windEspLat, windEspLon) y refresca #wind-esp-pos.
· windResolveFallbackCoords: Obtiene coordenadas de respaldo a partir de la posición ESP32, la última muestra local o la primera baliza del recorrido.
· windAddOrUpdateSample: Añade una nueva muestra o actualiza una existente por txId, aplicando coordenadas de respaldo si faltan, y redibuja tabla y mapa.
· windRenderTable: Reconstruye la tabla #wind-log-tbody con las muestras ordenadas y actualiza contador, estado de sincronización y scroll.
· windDrawMap: Ajusta resolución DPR y dibuja en #wind-map-canvas la cuadrícula, balizas del recorrido, trayecto y vectores/flechas de viento de cada muestra.
· windReleasePointer: Gestiona la liberación de punteros en gestos táctiles/ratón (pan y pinch-zoom) sobre el canvas.
· windHandleConfirmed: Marca como confirmada una muestra pendiente cuando el ACK/confirmación alcanza windPendingTxId y restaura el botón.
· windFixAndSend: Normaliza la velocidad del viento, envía la configuración mediante core.sendWindConfig con callbacks onRetry y onConfirmed, y registra la muestra como pendiente o confirmada.
· windHandleOrientation: Lee el rumbo de la brújula del dispositivo (webkitCompassHeading o alpha), normaliza a [0, 360) y actualiza la pantalla.

Wayp
· isFiniteNum: Comprueba si un valor es de tipo number y finito (Number.isFinite).
· normalizeAngle: Normaliza un ángulo en grados al rango [0, 360) o devuelve 0 si no es un número finito.
· formatAngle3: Formatea un ángulo en grados a tres dígitos rellenados con cero seguidos de ° (o — si no es válido).
· formatDmm: Convierte una coordenada decimal en formato grados, minutos y décimas de minuto (DD°MM.m' N/S/E/W).
· formatLatLonDmm: Formatea un par (lat, lon) en formato DD°MM.m' N/S, DDD°MM.m' E/W.
· parseCoordinateInput: Interpreta coordenadas introducidas como número decimal o en grados y minutos (DD°MM.m' N/S/E/W) dentro de los límites válidos.
· toMeters: Convierte una distancia positiva según su unidad (km, m o NM por defecto) a metros.
· computeBearingAndDistance: Calcula la marcación verdadera en grados y la distancia (en NM y km) entre dos coordenadas usando la fórmula de Haversine.
· destinationPoint: Calcula las coordenadas (lat, lon) de un punto destino a partir de un origen, marcación verdadera y distancia en metros.
· triangulatePoints: Calcula la intersección en plano local de dos observaciones (obs1 y obs2) con posición y marcación, devolviendo { lat, lon } o null si faltan datos o son casi paralelas.
· getSelectedWaypoint: Devuelve el objeto del waypoint correspondiente a state.selectedId (o el primero si no se encuentra).
· setStatus: Actualiza state.statusMessage y muestra el texto en el elemento #wayp-status.
· syncInputsFromSelectedWaypoint: Rellena los campos de latitud y longitud del formulario con las coordenadas formateadas del waypoint seleccionado.
· applyWaypointCoords: Actualiza lat y lon del waypoint seleccionado, sincroniza los inputs, actualiza el mensaje de estado y vuelve a renderizar.
· formatObsSummary: Genera el texto descriptivo de una observación de triangulación (Apuntando..., coordenadas y ángulo fijados o Sin fijar).
· updateObsButton: Actualiza el texto (Lock/Unlock) y las clases CSS (is-unlocked, is-locked) de un botón de observación.
· handleToggleObs: Alterna entre desbloquear (Unlock) para apuntar y fijar (Lock) una observación de triangulación, recalculando la intersección al fijar.
· render: Refresca en el DOM el selector activo, resumen del waypoint (posición, BRG y distancia), posición del barco, rumbo en vivo, observaciones 1 y 2 y el resultado de triangulación.
· loadTestDataIfPresent: Carga datos iniciales de prueba desde window (testWaypBoat, testWaypOrientation, testWaypoints, testWaypTriangleSeed) o usa DEFAULT_WAYPOINTS.
· bindEvents: Registra los listeners de botones (selección 0..5, Current, Set, Estimate, Obs 1, Obs 2, Triangle) y de orientación del dispositivo (deviceorientationabsolute y deviceorientation).


Map
· isFiniteNum: Comprueba si un valor es de tipo number y finito (Number.isFinite).
· normalizeAngle: Normaliza un ángulo en grados al rango [0, 360) o devuelve 0 si no es finito.
· formatDmm: Formatea una coordenada decimal en grados, minutos y décimas de minuto (DD°MM.m' N/S/E/W).
· formatLatLonDmm: Formatea un par (lat, lon) en formato DD°MM.m' N/S, DDD°MM.m' E/W.
· computeBearingAndDistance: Calcula la marcación verdadera en grados y la distancia (en NM y km) entre dos puntos mediante Haversine.
· latLonToMeters: Convierte coordenadas (lat, lon) a desplazamientos locales (x, y) en metros respecto a un origen (lat0, lon0).
· getReferenceOrigin: Determina el punto de referencia del mapa priorizando la posición del barco, el primer waypoint válido, la primera muestra válida o unas coordenadas por defecto.
· computeBaseScale: Calcula la escala base en píxeles por metro para mostrar 1 NM de radio alrededor del barco al 1.0x.
· worldToScreen: Transforma coordenadas locales en metros (wx, wy) a coordenadas de pantalla (x, y) aplicando pan y escala.
· screenToWorld: Transforma coordenadas de pantalla (sx, sy) a coordenadas locales en metros (wx, wy).
· resizeCanvas: Ajusta la resolución del canvas según devicePixelRatio y dispara render.
· setZoom: Actualiza el nivel de zoom dentro de [minZoom, maxZoom] manteniendo anclado el punto indicado, refresca la etiqueta y redibuja.
· resetView: Restablece zoom (1.0), desplazamiento (panX, panY) y posición del cursor, actualizando etiqueta y vista.
· updateZoomLabel: Actualiza el texto de zoom en #map-zoom-label.
· updateLayerButtons: Sincroniza la clase is-active y el atributo aria-pressed de los botones de capas (samples, waypoints, boat).
· toggleLayer: Activa o desactiva una capa del mapa (samples, waypoints, boat), actualiza los botones y redibuja.
· getWindColor: Devuelve un color hexadecimal según la velocidad del viento en nudos (o gris si no hay anemómetro).
· getWaypointColor: Devuelve el color asignado a un waypoint según su id.
· drawWaypointSymbol: Dibuja en el canvas el símbolo gráfico de un waypoint (square, boat, flag, ring, cross o circle).
· pickStepForPx: Comprueba si un intervalo en metros ocupa al menos targetPx píxeles en pantalla.
· drawGeographicGrid: Dibuja la cuadrícula de latitud y longitud en minutos y décimas de minuto con sus etiquetas.
· drawBoatRangeRings: Dibuja círculos concéntricos equidistantes en millas náuticas (NM) centrados en la posición del barco.
· drawNorthIndicator: Dibuja el indicador de norte (N ↑) en la esquina superior derecha del canvas.
· findHoveredTarget: Busca el waypoint o muestra de viento visible más cercano al cursor dentro de HIT_RADIUS_PX.
· drawWaypoints: Dibuja los waypoints activos con su símbolo y etiqueta (id: name) y registra sus coordenadas de pantalla.
· drawWindSamples: Dibuja las muestras de viento con su vector de dirección, color por intensidad y triángulo orientado según cog.
· drawBoat: Dibuja la embarcación y su línea de rumbo (heading) en el canvas.
· drawTooltip: Dibuja una tarjeta flotante con información detallada del waypoint o muestra bajo el cursor.
· render: Limpia el canvas y orquesta el dibujado de cuadrícula, anillos, norte, capas y tooltip.
· loadTestDataIfPresent: Carga datos de prueba desde window (testMapBoat, testMapWind, testMapWaypoints, testMapWindSamples) si existen.
· updatePointerCoords: Actualiza state.hoverX y state.hoverY relativos al canvas a partir de un evento de puntero.
· bindEvents: Registra los listeners de redimensión, botones de zoom y capas, rueda del ratón y gestos de puntero (arrastre y hover).
· endDrag: Finaliza el arrastre del mapa, libera la captura del puntero, quita la clase is-dragging y redibuja.

# Refactorización

Hay bastante duplicación y solapamiento entre los módulos de la telemetría. Centralizar estas utilidades en un módulo compartido (como core.js) reduciría el mantenimiento y evitaría discrepancias de formato o cálculo.   1. Normalización y aritmética angularNormalización de grados ([0, 360)): normalizeDeg en Dash y Time coinciden en rango y retorno null si el valor no es válido. En Wayp y Map, normalizeAngle hace lo mismo pero devuelve 0 ante valores no finitos. Conviene unificarlas en una función común con valor por defecto configurable.   Diferencia angular con signo ([-180, 180]): signedAngleDiffDeg aparece tanto en Dash como en Time con la misma lógica para calcular la componente proyectada (VMG).   2. Formateo de ángulos, coordenadas y tiempoÁngulos de 3 dígitos (000°): formatDeg3 en Dash y Time y formatAngle3 en Wayp formatean grados enteros rellenados a 3 dígitos con °. Solo difieren en el texto de fallback (---° frente a —).   Coordenadas geográficas:formatCoord en Dash y Time convierte latitud/longitud a grados y minutos decimales (DD°MM.m'N/S y DDD°MM.m'E/W) con fallbacks específicos (--°--.-'N / ---°--.-'W).   formatDmm y formatLatLonDmm en Wayp y Map realizan una conversión equivalente a DD°MM.m' N/S/E/W con fallback —.   Tiempo UTC (HH:MM:SS):formatUtcHms en Dash y Time calcula HH:MM:SS a partir de segundos del día.   windFormatUtcTime en Wind obtiene la hora UTC actual a partir de un objeto Date.   3. Geometría náutica y conversión de coordenadasMarcación y distancia (Haversine):computeDistanceAndBearing en Dash, bearingAndDistanceM en Time y computeBearingAndDistance en Wayp y Map calculan marcación verdadera y distancia geodésica entre dos puntos (lat, lon). Cada una devuelve distintas unidades (m, NM, km), por lo que pueden consolidarse en un cálculo base en metros/radianes y derivar las unidades necesarias.   Conversión entre lat/lon y metros locales:toLocalMeters y toLatLon en Time, latLonToMeters en Map y la proyección local dentro de triangulatePoints en Wayp y windDrawMap en Wind convierten coordenadas geográficas a un plano local en metros. Unificar la proyección local evitaría repetir fórmulas de radio terrestre y coseno de latitud.   4. Interacción con mapa, zoom y vistasControl de zoom y paneo:Wind (windClampZoom, windSetZoomAt, windResetMapView) y Map (setZoom, resetView, updateZoomLabel) implementan zoom acotado, zoom anclado al puntero/centro y reseteo de vista.   Ciclo de vida, eventos y renderizado:cacheDom, render, applyTelemetry e init / bindEvents siguen un patrón muy similar entre Dash, Time, Wayp y Map, aunque adaptados a los datos propios de cada pantalla.   Propuesta de refactorización rápidaExtraer a core.js las funciones puras de geometría (Haversine, rumbo/distancia, conversión lat/lon ↔ metros locales), ángulos (normalizeAngle, signedAngleDiffDeg) y formateo (tiempo, grados y coordenadas DMM).   Mantener en cada módulo únicamente su state, el acceso a su DOM específico y las reglas de negocio propias de la vista (por ejemplo, computeLineClosestPointAndSide y computeTtgAndBurn en Time, o triangulatePoints en Wayp).   