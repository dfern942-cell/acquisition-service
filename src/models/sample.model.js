// =====================================================================
// sample.model.js -> esquema de una muestra (persistencia.pdf)
// Colección: prepared_samples
// =====================================================================
const mongoose = require('mongoose');

// Subdocumento: una medida obtenida de KUNNA
const measurementSchema = new mongoose.Schema({
    timestamp: { type: Date, required: true },
    consumption: { type: Number, required: true }
}, {
    _id: false     // las medidas no necesitan id propio: forman parte de la muestra
});

// Muestra completa preparada para la predicción
const sampleSchema = new mongoose.Schema({
    // Origen de los datos
    source: { type: String, default: 'KUNNA', required: true },
    deviceId: { type: String, required: true },
    magnitude: { type: String, required: true },
    metric: { type: String, required: true },

    // Intervalo pedido a KUNNA y fecha a predecir
    timeStart: { type: Date, required: true },
    timeEnd: { type: Date, required: true },
    predictionDate: { type: Date, required: true },

    // Las 3 medidas usadas (trazabilidad: permite comprobar qué días se usaron)
    measurements: {
        type: [measurementSchema],
        required: true,
        validate: {
            validator: values => values.length === 3,
            message: 'Expected three measurements'
        }
    },

    // Vector de 7 features SIN normalizar
    features: {
        type: [Number],
        required: true,
        validate: {
            validator: values => values.length === 7 && values.every(Number.isFinite),
            message: 'Expected seven finite numeric features'
        }
    },
    featureCount: { type: Number, required: true, enum: [7] }
}, {
    timestamps: true,               // createdAt y updatedAt automáticos
    collection: 'prepared_samples'
});

module.exports = mongoose.model('Sample', sampleSchema);
