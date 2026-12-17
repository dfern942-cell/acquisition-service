// =====================================================================
// server.js -> PUNTO DE ARRANQUE del acquisition-service
//   1) lee la configuración (.env)
//   2) conecta con MongoDB
//   3) arranca el servidor HTTP
// =====================================================================
require('dotenv').config();

const mongoose = require('mongoose');
const app = require('./src/app');

const PORT = process.env.PORT || 3001;

async function iniciar() {
    // Establecer la conexión con MongoDB (aquí se guardan las muestras)
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Conectado a MongoDB');

    // Arrancar el servidor HTTP
    app.listen(PORT, () => {
        console.log(`acquisition-service escuchando en http://localhost:${PORT}`);
    });
}

iniciar().catch(error => {
    console.error('Error al iniciar el servidor:', error);
    process.exit(1);
});
