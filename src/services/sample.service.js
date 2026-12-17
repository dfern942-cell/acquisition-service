// =====================================================================
// sample.service.js -> persistencia de las muestras en MongoDB
// =====================================================================
const Sample = require('../models/sample.model');

async function saveSample(sampleData) {
    // 1. Almacenar la muestra en MongoDB (Mongoose valida el esquema)
    const sample = await Sample.create(sampleData);

    // 2. Devolver el documento almacenado (incluye _id y createdAt)
    return sample;
}

module.exports = {
    saveSample
};
