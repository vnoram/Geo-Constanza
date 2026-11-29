/**
 * Crea los usuarios de demostración en una base REAL sin borrar ni modificar nada.
 *
 * - Por defecto es un ensayo: solo muestra qué crearía.
 * - Con --confirmar crea lo que falte (empresa, instalación, usuarios).
 * - Si ya existe una empresa/instalación por nombre, o un usuario por RUT o email, lo omite.
 * - Nunca hace deleteMany/update. No usa prisma/seed.js (ese borra toda la base).
 *
 * Uso (desde backend/, con DATABASE_URL apuntando a la base destino):
 *   node prisma/sembrar-usuarios-demo-produccion.js              # ensayo
 *   node prisma/sembrar-usuarios-demo-produccion.js --confirmar  # crea
 *   --con-plataforma  también crea el super admin
 *   --solo-plataforma crea ÚNICAMENTE el super admin (no toca empresas ni demás usuarios)
 *   --email=correo@gmail.com  email del super admin (por defecto plataforma@geoconstanza.cl)
 *   --nombre="Nombre Apellido" nombre del super admin
 * La contraseña sale de DEMO_PASSWORD (por defecto geo2026 para el demo).
 * Para el super admin DEMO_PASSWORD es OBLIGATORIA y no puede ser geo2026.
 */
require('dotenv').config();

const { Pool } = require('pg');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { ROLES } = require('../src/constants/roles');
const { calcularDv } = require('../src/utils/rut');

const rutDe = (n) => `${n}-${calcularDv(String(n))}`;

const EMPRESAS = [
  {
    nombre: 'Seguridad Alfa Ltda.', rut: rutDe(76111111), plan: 'premium',
    instalacion: {
      nombre: 'CENTRO OPERATIVO PUENTE ALTO', direccion: 'Bajos de Mena', latitud: -33.631159950640374,
      longitud: -70.61026949159188, radio_geofence_m: 150, tipo_recinto: 'Residencial', nivel_criticidad: 'Media',
    },
    usuarios: [
      { rut: '12812223-0', nombre: 'Administrador de Gestión', email: 'gestion@geoconstanza.cl', rol: ROLES.ADMINISTRADOR },
      { rut: '11111111-1', nombre: 'Operador Central', email: 'admin@geoconstanza.cl', rol: ROLES.OPERADOR_CENTRAL },
      { rut: '15678901-2', nombre: 'Andrés Martínez', email: 'supervisor@geoconstanza.cl', rol: ROLES.SUPERVISOR, enInstalacion: true, supervisa: true },
      { rut: '20570418-3', nombre: 'Víctor Norambuena', email: 'pauta@geoconstanza.cl', rol: ROLES.GGSS, enInstalacion: true, dispositivo: 'tablet_empresa' },
      { rut: '19234567-8', nombre: 'Leftraru N. Aucapan', email: 'libre@geoconstanza.cl', rol: ROLES.GGSS, enInstalacion: true, dispositivo: 'mobil_personal' },
    ],
  },
  {
    nombre: 'Vigilancia Beta S.A.', rut: rutDe(77222222), plan: 'estandar',
    instalacion: {
      nombre: 'BODEGA BETA CENTRO', direccion: 'Alameda 1234, Santiago', latitud: -33.4489,
      longitud: -70.6693, radio_geofence_m: 120, tipo_recinto: 'Industrial', nivel_criticidad: 'Alta',
    },
    usuarios: [
      { rut: rutDe(21000001), nombre: 'Admin Beta', email: 'gestion@beta.cl', rol: ROLES.ADMINISTRADOR },
      { rut: rutDe(21000002), nombre: 'Carolina Ruiz', email: 'supervisor@beta.cl', rol: ROLES.SUPERVISOR, enInstalacion: true, supervisa: true },
      { rut: rutDe(21000003), nombre: 'Rodrigo Vera', email: 'pauta@beta.cl', rol: ROLES.GGSS, enInstalacion: true, dispositivo: 'mobil_empresa' },
    ],
  },
];

async function main() {
  const args = process.argv.slice(2);
  const confirmar = args.includes('--confirmar');
  const soloPlataforma = args.includes('--solo-plataforma');
  const conPlataforma = soloPlataforma || args.includes('--con-plataforma');
  const val = (k) => { const a = args.find((x) => x.startsWith(`${k}=`)); return a ? a.slice(k.length + 1).trim() : null; };
  const emailPlat = (val('--email') || 'plataforma@geoconstanza.cl').toLowerCase();
  const nombrePlat = val('--nombre') || 'Plataforma Geo Constanza';
  if (conPlataforma) {
    const clave = process.env.DEMO_PASSWORD || '';
    if (clave.length < 12 || clave === 'geo2026') throw new Error('Para el super admin define DEMO_PASSWORD (mínimo 12 caracteres y distinta de geo2026).');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailPlat)) throw new Error('El email del super admin no es válido.');
  }
  if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL.');

  const host = new URL(process.env.DATABASE_URL).hostname;
  console.log(`Base destino: ${host}`);
  console.log(confirmar ? 'MODO: CREAR (solo agrega, no borra)' : 'MODO: ENSAYO (no escribe nada; usa --confirmar para crear)');

  // Azure exige SSL (igual que la app en producción); en una base local no se usa.
  const esLocal = ['localhost', '127.0.0.1', 'db'].includes(host);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: esLocal || process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false } });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  const hash = await bcrypt.hash(process.env.DEMO_PASSWORD || 'geo2026', 12);
  const log = (accion, txt) => console.log(`  ${accion.padEnd(8)} ${txt}`);

  try {
    console.log(`Hoy en la base: ${await prisma.empresa.count()} empresas, ${await prisma.usuario.count()} usuarios.`);

    if (conPlataforma) {
      const existe = await prisma.usuario.findFirst({ where: { OR: [{ rut: rutDe(10000001) }, { email: { equals: emailPlat, mode: 'insensitive' } }] } });
      if (existe) log('OMITE', `${emailPlat} (RUT o email ya existe)`);
      else {
        log(confirmar ? 'CREA' : 'CREARÍA', `${emailPlat} (super admin, RUT ${rutDe(10000001)})`);
        if (confirmar) await prisma.usuario.create({ data: { rut: rutDe(10000001), nombre: nombrePlat, email: emailPlat, password_hash: hash, rol: ROLES.SUPER_ADMIN, estado: 'activo' } });
      }
    }

    for (const def of soloPlataforma ? [] : EMPRESAS) {
      console.log(`\n${def.nombre}`);
      let empresa = await prisma.empresa.findFirst({ where: { nombre: def.nombre } });
      if (empresa) log('OMITE', 'empresa (ya existe)');
      else {
        log(confirmar ? 'CREA' : 'CREARÍA', 'empresa');
        if (confirmar) empresa = await prisma.empresa.create({ data: { nombre: def.nombre, rut: def.rut, plan: def.plan, estado: 'activa' } });
      }

      let inst = empresa ? await prisma.instalacion.findFirst({ where: { empresa_id: empresa.id, nombre: def.instalacion.nombre } }) : null;
      if (inst) log('OMITE', `instalación ${def.instalacion.nombre} (ya existe)`);
      else {
        log(confirmar ? 'CREA' : 'CREARÍA', `instalación ${def.instalacion.nombre}`);
        if (confirmar) inst = await prisma.instalacion.create({ data: { empresa_id: empresa.id, ...def.instalacion, estado: 'activo' } });
      }

      for (const u of def.usuarios) {
        const existe = await prisma.usuario.findFirst({ where: { OR: [{ rut: u.rut }, { email: u.email }] } });
        if (existe) { log('OMITE', `${u.email} (RUT o email ya existe)`); continue; }
        log(confirmar ? 'CREA' : 'CREARÍA', `${u.email} · ${u.rol}`);
        if (!confirmar) continue;
        const nuevo = await prisma.usuario.create({
          data: {
            empresa_id: empresa.id, rut: u.rut, nombre: u.nombre, email: u.email, password_hash: hash, rol: u.rol, estado: 'activo',
            ...(u.enInstalacion ? { instalacion_asignada_id: inst.id } : {}),
            ...(u.dispositivo ? { dispositivo_principal: u.dispositivo } : {}),
          },
        });
        if (u.supervisa) await prisma.supervisor_Instalacion.create({ data: { empresa_id: empresa.id, supervisor_id: nuevo.id, instalacion_id: inst.id } });
      }
    }
    console.log(confirmar ? '\nListo.' : '\nEnsayo terminado: no se escribió nada.');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((e) => { console.error('Error:', e.message); process.exit(1); });
