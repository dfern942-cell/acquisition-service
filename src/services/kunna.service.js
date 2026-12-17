// =====================================================================
// kunna.service.js -> todo lo relacionado con la fuente de datos externa
//   getTimeRange()        qué días hay que pedir
//   fetchKunna()          llamada HTTP a la API de KUNNA
//   processMeasurements() quedarnos con fecha + consumo de los 3 últimos días
//   buildFeatures()       construir el vector de 7 features (orden del contrato)
//   acquireSample()       junta todo y devuelve la muestra completa
// Si mañana cambia la fuente de datos, SOLO se cambia este fichero.
// =====================================================================

const KUNNA_TIMEOUT_MS = 10000;

// ---------------------------------------------------------------------
// Rango temporal (targetDate.pdf + persistencia.pdf)
// - Si son las 23:00 o más, predecimos MAÑANA; si no, predecimos HOY.
// - predictionDate = día objetivo a las 00:00
// - timeEnd = predictionDate (final EXCLUSIVO: no se incluye ese día)
// - timeStart = timeEnd - 3 días  -> pedimos los 3 días anteriores
// ---------------------------------------------------------------------
function getTimeRange(now = new Date()) {
    const predictionDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    if (now.getHours() >= 23) {
        predictionDate.setUTCDate(predictionDate.getUTCDate() + 1);
    }

    const end = new Date(predictionDate);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 3);

    return { start, end, predictionDate };
}

// ---------------------------------------------------------------------
// TODO 1: Obtener los datos desde KUNNA
// fetch por debajo: DNS (nombre -> IP), conexión TCP al puerto 443,
// handshake TLS (HTTPS) y envío de la petición HTTP POST.
// ---------------------------------------------------------------------
async function fetchKunna(timeRange) {
    const body = {
        time_range: {
            start: timeRange.start.toISOString(),
            end: timeRange.end.toISOString(),
            timezone: 'Europe/Madrid'
        },
        filters: [
            { field: 'magnitude', values: ['electricityfacility'] },
            { field: 'device_id', values: [process.env.KUNNA_ALIAS] }
        ],
        // Endpoint /aggregation: un valor por día (1440 min) = consumo total del día
        aggregation: {
            operations: 'sum',
            interval_minutes: 1440,
            group_by: 'device_id'
        },
        options: { limit: 4000 }
    };

    let response;
    try {
        response = await fetch(process.env.KUNNA_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-token-open-api': process.env.TOKEN
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(KUNNA_TIMEOUT_MS)
        });
    } catch (err) {
        // Sin respuesta: timeout -> 504; error de red/TLS -> 502
        const error = new Error(err.name === 'TimeoutError'
            ? 'KUNNA no responde (timeout)'
            : `No se pudo conectar con KUNNA: ${err.cause?.code || err.message}`);
        error.status = err.name === 'TimeoutError' ? 504 : 502;
        throw error;
    }

    if (!response.ok) {
        const error = new Error(`KUNNA_BAD_STATUS:${response.status}`);
        error.status = 502;
        throw error;
    }

    return response.json();
}

// Fecha 'YYYY-MM-DD' de un instante, en la zona horaria de Madrid
function diaMadrid(fecha) {
    return fecha.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
}

// ---------------------------------------------------------------------
// TODO 2: Procesar los datos recibidos
// De la respuesta solo nos interesan fecha y consumo, ordenados del más
// reciente al más antiguo. Necesitamos exactamente 3 días.
// ---------------------------------------------------------------------
function processMeasurements(data, timeRange) {
    // 1. Extraer los registros de la respuesta
    const records = data?.data?.records;
    if (!Array.isArray(records)) {
        const error = new Error('KUNNA_INVALID_RESULT');
        error.status = 502;
        throw error;
    }

    // 2. Transformar: { timestamp, consumption }
    const measurements = records
        .map(r => ({ timestamp: new Date(r.timestamp), consumption: Number(r.value) }))
        // descartar valores no válidos y el día a predecir (o posteriores), que estaría incompleto.
        // Se compara el DÍA EN HORA DE MADRID: KUNNA agrupa por días de Madrid y, por ejemplo,
        // 2026-11-25T23:00Z ya es el día 26 en España.
        .filter(m => !isNaN(m.timestamp) && Number.isFinite(m.consumption) &&
                     diaMadrid(m.timestamp) < timeRange.predictionDate.toISOString().slice(0, 10))
        // 3. Ordenar del más reciente al más antiguo
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 3);

    // 4. Validar que tenemos los tres días necesarios
    if (measurements.length < 3) {
        const error = new Error(`KUNNA devolvió ${measurements.length} medidas válidas; se necesitan 3`);
        error.status = 502;
        throw error;
    }

    // 5. Devolver las medidas procesadas
    return measurements;
}

// ---------------------------------------------------------------------
// TODO 3: Construir el vector de 7 features (orden fijado en el contrato)
// [consumo_t, consumo_t-1, consumo_t-2, hora, dia_semana, mes, dia_mes]
// OJO: JavaScript y Python numeran distinto:
//   getDay():   domingo=0   | Python dayofweek: lunes=0  -> (getDay() + 6) % 7
//   getMonth(): 0-11        | Python month:     1-12     -> getMonth() + 1
// ---------------------------------------------------------------------
function buildFeatures(measurements, predictionDate) {
    return [
        measurements[0].consumption,                  // consumo_t   (día más reciente)
        measurements[1].consumption,                  // consumo_t-1
        measurements[2].consumption,                  // consumo_t-2
        predictionDate.getUTCHours(),                 // hora
        (predictionDate.getUTCDay() + 6) % 7,         // dia_semana (lunes = 0, como en Python)
        predictionDate.getUTCMonth() + 1,             // mes (1-12)
        predictionDate.getUTCDate()                   // dia_mes
    ];
}

// ---------------------------------------------------------------------
// TODO 4: Junta todo y devuelve la muestra completa para guardarla en MongoDB
// ---------------------------------------------------------------------
async function acquireSample() {
    const timeRange = getTimeRange();
    const data = await fetchKunna(timeRange);
    console.log('Registros recibidos de KUNNA:', JSON.stringify(data?.data?.records));

    const measurements = processMeasurements(data, timeRange);
    const features = buildFeatures(measurements, timeRange.predictionDate);
    console.log('Features generadas:', features);

    return {
        source: 'KUNNA',
        deviceId: process.env.KUNNA_ALIAS,
        magnitude: 'electricityfacility',
        metric: 'kWh',
        timeStart: timeRange.start,
        timeEnd: timeRange.end,
        predictionDate: timeRange.predictionDate,
        measurements,
        features,
        featureCount: features.length
    };
}

module.exports = {
    acquireSample,
    // exportadas también para poder probarlas por separado
    getTimeRange,
    processMeasurements,
    buildFeatures
};
