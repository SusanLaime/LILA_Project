import sql from 'mssql';

export async function conectarAzure() {
  const faltantes = ['DB_SERVER', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']
    .filter(nombre => !process.env[nombre]);
  if (faltantes.length > 0) {
    throw new Error(`Faltan variables en .env: ${faltantes.join(', ')}`);
  }

  const configuracion = {
    server: process.env.DB_SERVER,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    connectionTimeout: 60000,
    options: { encrypt: true, trustServerCertificate: false }
  };

  // La base gratuita se pausa si no se usa, por eso se reintenta.
  for (let intento = 1; ; intento++) {
    try {
      const pool = await new sql.ConnectionPool(configuracion).connect();
      console.log('Conectado a Azure SQL.');
      return { pool, sql };
    } catch (error) {
      if (intento === 3) throw error;
      console.log('Azure SQL aún no responde, reintentando en 15 segundos...');
      await new Promise(resolve => setTimeout(resolve, 15000));
    }
  }
}