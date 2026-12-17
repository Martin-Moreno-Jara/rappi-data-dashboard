# Diseño: Dashboard de disponibilidad de tiendas (Rappi Makers 2026)

Estado: **completo, pendiente de aprobación**. Cubre los datos, el dashboard, el chatbot, el stack y el despliegue.

## Intención

Prueba técnica de Rappi Makers (intern), 2.5 h, presentada a un equipo de tech. Entregables: web desplegada (Vercel/Netlify/Railway), repo de GitHub y presentación sobre qué herramientas de AI se usaron, cómo y por qué. Ellos evalúan el razonamiento ("queremos ver cómo piensan"), así que cada decisión queda justificada en el README.

La app tiene dos partes:
1. un dashboard del histórico de disponibilidad de tiendas;
2. un chatbot que responde preguntas sobre esos mismos datos.

## Los datos (verificado)

- Hay 201 CSV en `context/store_availability_data/Archivo/`. Cada archivo tiene una sola fila en formato ancho: las columnas `Plot name`, `metric (sf_metric)`, `Value Prefix` y `Value Suffix`, seguidas de ~363 columnas de timestamp (una hora cada 10 s).
- Hay una única métrica: `synthetic_monitoring_visible_stores`, el número total de tiendas visibles en la plataforma según un monitor sintético. No hay datos por tienda, ciudad ni vertical.
- Tras deduplicar quedan 67,141 puntos, del 2026-02-01 06:11:20 al 2026-02-11 15:00:00 (hora Colombia, GMT-5). Los solapamientos entre archivos no tienen valores en conflicto, y no hay celdas vacías.
- **Patrón diario:** ~0 a las 06:00, pico de ~5–6.2M en la tarde y bajada en la noche.
- **Huecos:**
  - casi todas las noches no hay datos entre ~00:06 y ~06:11;
  - el 8 feb falta casi toda la hora 19:00–19:59;
  - hay huecos menores de 2–9 min (2 feb 23:00, 3 feb 07:00, 6 feb 08:00, 9 feb 08:00 y 19:00);
  - el 11 feb termina a las 15:00 (día incompleto).
- **Cierres nocturnos en escalón:** todos los días hay caídas a las ~23:00, ~23:30 y ~23:57. En la última, la serie pasa de ~1M a ~0 en minutos y después se corta. Son un patrón recurrente (cierres programados), no incidentes.
- **Caídas reales:** son 3. Ver la tabla en "Lista de incidentes".
- No sabemos de qué país o países es el conteo, ni qué cuenta exactamente como "tienda" (los valores llegan a millones). El README lo dice explícitamente.

## Objetivos

- **Objetivos:**
  - comparar días entre sí;
  - bajar al detalle hasta la lectura de 10 s;
  - encontrar rápido las caídas anómalas;
  - que todo número mostrado sea exacto y explicable.
- **No objetivos:**
  - análisis por tienda, ciudad o vertical (los datos no lo permiten);
  - fin de semana vs. entre semana (solo 3 días de fin de semana: 1, 7 y 8 feb, una muestra muy pequeña);
  - exportar CSV.
- **Anti-objetivos:**
  - mostrar los huecos como cero tiendas;
  - comparar días incompletos como si fueran completos sin advertirlo;
  - un gráfico ilegible por exceso de barras.

## Decisiones del dashboard

### Gráfico principal de barras (decidido por el usuario, con propuestas aceptadas)

- **Filtros:**
  - **Rango de días:** todos o un intervalo.
  - **Rango de horas:** por ejemplo 12:00–18:00. Se aplica a todas las vistas, también al mapa de calor y a los incidentes.
  - **Granularidad:** 10 s, 1 min, 10 min, 1 hora o 1 día. Se descartó "10 horas" porque no divide bien el día.
  - **Parámetro:** cada barra puede representar
    - *Pico*: máximo del intervalo;
    - *Promedio*;
    - *Mínimo*;
    - *Cambio neto*: último valor − primero, es decir, tiendas que se encendieron menos las que se apagaron;
    - *Mayor caída*: la baja más fuerte entre dos lecturas consecutivas dentro del intervalo.
- **Valores por defecto:** granularidad *1 día* y parámetro *Pico*.
- **Número encima de cada barra**, en formato abreviado (5.2M).
- **Zoom automático y desplazamiento:** se ven ~30–40 barras a la vez. Si hay más, el gráfico se arrastra horizontalmente, y abajo hay una franja miniatura de todo el rango que indica la ventana visible.
- **Desglose con clic:** día → horas → bloques de 10 min → lecturas de 10 s. Arriba hay una ruta de navegación para volver ("Todos › 5 feb › 17:00"). Las lecturas de 10 s son el nivel final.
- **Tooltip:** al pasar el mouse por una barra se ven los demás parámetros del intervalo (pico, promedio, hora del pico y número de lecturas).
- **Huecos:** un intervalo sin datos se dibuja como espacio vacío con la etiqueta "sin datos", nunca como 0.
- **Días o intervalos incompletos:** se marcan visualmente (trama o asterisco), con el porcentaje de cobertura en el tooltip. Ejemplos: el 11 feb y la hora 19:00 del 8 feb.

### Mapa de calor día × hora

- Una fila por día (11) y una columna por hora (24). El color representa el promedio de tiendas visibles de esa hora, y las celdas sin datos se ven grises y rayadas.
- Clic en una celda → el gráfico principal abre esa hora (granularidad 10 min).
- Respeta el filtro de días y horas.

### Lista de incidentes (caídas bruscas)

- **Regla (aprobada, revisada tras analizar los datos):** se marca un incidente en la lectura `t` cuando se cumplen todas estas condiciones:
  1. el valor en `t` es ≥ 500,000;
  2. la caída a 5 min, `(mínimo de las 30 lecturas siguientes − valor en t) / valor en t`, es ≤ −20 %;
  3. esa caída es al menos 20 puntos porcentuales peor que la **mediana** de la caída a 5 min en esa misma hora del día (misma lectura de 10 s) en los **otros** días. Se necesitan al menos 3 días con datos en esa hora; si no, no se marca.
- **Por qué la regla 3:** sin ella, la regla detectaba 31 caídas, y 28 eran los **cierres nocturnos programados**. Cada noche hay caídas en escalón hacia las 23:00 (−20/−24 %), las 23:30 (−21/−27 %) y las 23:57 (−72/−75 %). La comparación con la mediana los excluye sola, sin horarios escritos a mano. El patrón de cierres se documenta aparte y el chatbot lo puede explicar.
- **Fin del incidente:** el incidente sigue abierto hasta que se recupera, es decir, hasta la primera lectura posterior al mínimo con un valor ≥ 95 % de la **mediana del valor en esa misma hora del día en los otros días** (el nivel típico, no el previo, porque la serie baja sola en la noche). También termina si aparece un hueco de datos ("sin datos para confirmar recuperación") o si se acaba la serie.
- **Recaídas:** una caída que empieza antes de que el incidente anterior se recupere pertenece a ese mismo incidente. El mínimo se busca en todo el intervalo del incidente.
- **Resultado esperado con los datos reales** (exactamente 3 incidentes):

  | Inicio | Antes | Mínimo (hora) | Caída | Recuperación |
  |---|---|---|---|---|
  | 2026-02-05 21:04:30 | 4,609,523 | 2,980,349 (21:12:30) | −35.3 % | 21:14:40 (~10 min) |
  | 2026-02-08 18:27:00 | 4,268,066 | 2,277,694 (18:36:20) | −46.6 % | sin datos (hueco de las 19:00) |
  | 2026-02-10 15:20:40 | 5,753,576 | 1,600,223 (16:17:50) | −72.2 % | 16:42:10 (~81.5 min) |

- **Columnas de la tabla:** inicio, valor antes, valor mínimo y su hora, % de caída, y tiempo hasta la recuperación (o "sin datos").
- Clic en una fila → el gráfico principal salta a ese momento en granularidad 10 s.
- Se calcula una sola vez y la comparten el dashboard y el chatbot.

### Indicadores resumen y layout (decisión de Claude, a confirmar)

- **Tarjetas arriba del gráfico**, que respetan los filtros:
  - pico máximo del rango (valor + fecha/hora);
  - promedio de los picos diarios;
  - número de incidentes;
  - cobertura de datos (% de lecturas esperadas que existen en la franja 06:00–24:00).
- **Layout de escritorio:** filtros arriba, luego las tarjetas, el gráfico principal a todo el ancho, y debajo el mapa de calor y la lista de incidentes lado a lado. El chat va en un panel lateral derecho que se abre y se cierra y siempre está accesible.
- **Móvil:** todo apilado, con el chat a pantalla completa.

## Chatbot

### Para quién y qué responde

Para alguien de operaciones. Debe cubrir:
- **Caídas:** cuándo, tamaño y recuperación.
- **Comparaciones entre días o franjas horarias.**
- **Patrones:** a qué hora sube y baja la disponibilidad, hora típica del pico.
- **Cálculos y valores puntuales.**
- **Rankings:** mejor o peor día u hora.
- **Calidad de datos:** huecos y días incompletos.
- **Resumen de un día.**

**El "por qué" de las caídas:** el bot dice explícitamente que los datos no traen la causa. Sí aporta evidencia, separada de los hechos y etiquetada como hipótesis:
- si la caída fue instantánea (1–2 lecturas) o gradual;
- si se recuperó o la siguen datos faltantes;
- si ocurre algo similar a la misma hora en otros días.

Preguntas ajenas a los datos se rechazan con amabilidad. Responde en el idioma de la pregunta.

### Enfoque elegido: LLM con herramientas de consulta (opción A)

- **Enfoques considerados:**
  - **(A) LLM + herramientas deterministas: elegido.** Números exactos, trazabilidad natural, y reutiliza la lógica del dashboard.
  - **(B) LLM que genera SQL:** flexible, pero puede producir SQL incorrecto que parece convincente, y cada consulta tendría que manejar bien los huecos.
  - **(C) Resumen en el prompt:** el LLM haría la aritmética y no llegaría al detalle de 10 s.
- **RAG con embeddings descartado:** la búsqueda por similitud de texto no calcula. "¿Qué día tuvo el pico más alto?" necesita un cálculo. La parte "semántica" la hace el LLM al interpretar la pregunta y elegir la herramienta. Esto se explica en el README.
- **Herramientas:** son las mismas funciones que usa el dashboard.
  - `getSeries(desde, hasta, horaDesde, horaHasta, granularidad, parámetro)`: buckets con valor y cobertura;
  - `getIncidents(desde, hasta)`;
  - `getCoverage(desde, hasta)`: huecos y días incompletos;
  - `getDaySummary(día)`;
  - `getHourlyPattern(desde, hasta, parámetro)`: perfil por hora del día, agregado entre días, para preguntas de patrones.

### Obligatorios

- **Detalle del cálculo:** cada respuesta tiene una sección plegable "Cómo lo calculé" con las herramientas llamadas, sus parámetros, un resumen de lo que devolvieron y el modelo que respondió ("Respondido por Gemini · 2 consultas").
- **Preguntas sugeridas:** botones al abrir el chat (4–5) que cubren caídas, comparación, patrón, resumen de un día y calidad de datos.

### Extra si hay tiempo

- **Botón "Ver en el gráfico"** en cada respuesta. Aplica al dashboard los filtros de la consulta: rango, horas, granularidad y parámetro.

### Cadena de proveedores (decidida por el usuario)

- **Orden:** Anthropic (Claude) → Gemini → OpenAI → Ollama.
- **Claves:** cada proveedor se activa solo si su clave o URL está en variables de entorno; si no, se salta.
- **Cuándo se pasa al siguiente:** si el proveedor actual falla (error, rate limit o timeout de ~15 s) antes de empezar a responder.
- **Modelos configurables por variable de entorno.** Defaults: `gemini-3.5-flash-lite` (`gemini-2.5-flash` ya no está disponible para cuentas nuevas), `claude-haiku-5-5`, un modelo pequeño de OpenAI, y un modelo de Ollama con soporte de herramientas (p. ej. `qwen2.5:7b`). *Los defaults concretos son decisión de Claude.*
- **Ollama solo funciona en local:** el servidor desplegado no puede alcanzar la máquina del usuario. Sirve para desarrollar sin gastar cuota y como respaldo local. Se documenta en el README.

## Stack y despliegue

- **Enfoques considerados:**
  1. **Next.js (TypeScript) + Vercel AI SDK + ECharts, en Vercel: elegido.** El AI SDK unifica los cuatro proveedores y sus herramientas, así que la cadena de respaldo es un bucle simple. ECharts trae `dataZoom` (franja miniatura + arrastre), mapa de calor y eventos de clic. La lógica de cálculo se escribe una sola vez en TS y la comparten el dashboard y el bot.
  2. **FastAPI (pandas + LiteLLM) + React, en Railway.** Dos lenguajes y dos proyectos, con lógica duplicada o un front dependiente de la API.
  3. **Streamlit + LiteLLM.** El desglose con clic, el arrastre y el control del gráfico desde el chat son incómodos, y el resultado se ve genérico.
- **Despliegue como monolito:** una sola app Next.js en un solo proyecto de Vercel. El dashboard son páginas y componentes React, y el chatbot es la ruta `/api/chat` en la misma app. Los "dos componentes" del enunciado son dos componentes funcionales con una sola URL, no dos servicios.
- **Datos:** un script convierte una vez los 201 CSV en un JSON compacto (timestamp inicial + arreglo de valores cada 10 s, con `null` en los huecos). El navegador y el servidor importan ese mismo JSON. No hay base de datos.
- **Zona horaria:** todas las horas se interpretan y muestran en America/Bogota (GMT-5) explícitamente, porque el servidor de Vercel corre en UTC.
- **Repo:** se versionan los CSV. El PDF del enunciado (contiene una clave) y el `.zip` duplicado se excluyen con `.gitignore`. *Decisión de Claude, a confirmar.*

## Lo que queda al implementador

Estilos visuales, textos exactos de la interfaz, los colores del mapa de calor, el texto del system prompt, y la estructura de archivos dentro de Next.js.
