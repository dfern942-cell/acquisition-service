// =====================================================================
// CONTROLLER -> habla HTTP: llama a los servicios y construye la respuesta
// según el contrato (201 Created con dataId, features, featureCount, createdAt).
// =====================================================================
const kunnaService = require('../services/kunna.service');
const sampleService = require('../services/sample.service');

// GET /health
function health(req, res) {
    res.status(200).json({
        status: 'ok',
        service: 'acquisition-service'
    });
}

// POST /samples
async function createSample(req, res) {
    try {
        // 1. Adquirir y preparar la muestra (KUNNA -> medidas -> 7 features)
        const sampleData = await kunnaService.acquireSample();

        // 2. Almacenar la muestra en MongoDB
        const sample = await sampleService.saveSample(sampleData);

        // 3. Responder según el contrato
        res.status(201).json({
            dataId: sample._id,
            features: sample.features,
            featureCount: sample.featureCount,
            createdAt: sample.createdAt
        });
    } catch (error) {
        console.error(error);
        // 502: KUNNA respondió mal | 504: KUNNA no respondió a tiempo | 500: otro error
        res.status(error.status || 500).json({
            message: error.status ? error.message : 'Internal server error'
        });
    }
}

module.exports = {
    health,
    createSample
};
